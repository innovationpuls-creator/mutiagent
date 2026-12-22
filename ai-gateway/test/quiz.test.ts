import { beforeEach, expect, it, vi } from "vitest";
import { gradeQuiz, validateQuiz } from "../src/ai/quiz.js";
import { runAgent } from "../src/chat/agentRunner.js";
import type { AgentStreamHandle, ModelRuntime } from "../src/models/runtime.js";

vi.mock("../src/chat/agentRunner.js", async (importOriginal) => ({
	...(await importOriginal<typeof import("../src/chat/agentRunner.js")>()),
	runAgent: vi.fn(),
}));

const choice = {
	type: "single_choice",
	prompt: "选择正确的概念",
	options: [{ option_id: "A", text: "甲" }, { option_id: "B", text: "乙" }],
	correct_option_id: "A",
	points: 30,
};
const short = { type: "short_answer", prompt: "说明论据", points: 35 };
const quiz = [choice, short, short];
const agentStream = vi.fn<ModelRuntime["agentStream"]>();
const runtime = { agentStream } as unknown as ModelRuntime;

beforeEach(() => {
	vi.clearAllMocks();
	agentStream.mockResolvedValue({ model: { input: ["text"] } } as AgentStreamHandle);
});

it("accepts repeated short answers and rejects an unknown type or missing starter code", () => {
	expect(validateQuiz(quiz, []).ok).toBe(true);
	expect(validateQuiz([choice, short, { ...short, type: "essay" }], []).ok).toBe(false);
	expect(validateQuiz([choice, short, { ...short, type: "code" }], []).ok).toBe(false);
});

it("grades only the non-empty short answer using the text model", async () => {
	const verdict = validateQuiz(quiz, []);
	if (!verdict.ok) throw new Error(verdict.issues.join("，"));
	vi.mocked(runAgent).mockImplementation(async ({ tools }) => {
		await tools[0]!.execute("grade", { score: "25", feedback: "补充证据。" });
		return { text: "" };
	});
	const result = await gradeQuiz(runtime, {
		user_uid: "student",
		questions: verdict.questions,
		answers: { q1: "A", q2: "先列证据。\n再说明推论。", q3: "  " },
	});
	expect(result.question_results.map(({ score }) => score)).toEqual([30, 25, 0]);
	expect(agentStream).toHaveBeenCalledTimes(1);
	expect(agentStream).toHaveBeenCalledWith("student", "course_resources");
	expect(runAgent).toHaveBeenCalledTimes(1);
	expect(runAgent).toHaveBeenCalledWith(expect.objectContaining({
		systemPrompt: expect.stringContaining("先列证据。\n再说明推论。"),
		imageDataUrl: undefined,
	}));
});
