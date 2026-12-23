import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ForestAttempt, ForestQuiz } from "../../types/forest";
import { ForestAiStarter } from "./ForestAiStarter";

const quiz = {
	quiz_id: "q",
	questions: [
		{
			question_id: "a",
			type: "single_choice",
			prompt: "",
			options: [],
			starter_code: "",
			image_prompt: "",
			points: 30,
		},
		{
			question_id: "b",
			type: "code",
			prompt: "",
			options: [],
			starter_code: "",
			image_prompt: "",
			points: 40,
		},
	],
} as unknown as ForestQuiz;

const attempt = (score: number) =>
	({
		attempt_id: "t",
		quiz_id: "q",
		score,
		passed: true,
		answers: {},
		grading_result: { question_results: [{ question_id: "b", score }] },
		created_at: "",
	}) as ForestAttempt;

describe("ForestAiStarter", () => {
	afterEach(cleanup);

	it("while answering names the question and only offers hint-style questions", () => {
		const onAsk = vi.fn();
		render(
			<ForestAiStarter
				quiz={quiz}
				attempt={null}
				question={quiz.questions[1]}
				disabled={false}
				onAsk={onAsk}
			/>,
		);

		expect(screen.getByText("第 2 题")).toBeTruthy();
		expect(screen.getByText("代码题")).toBeTruthy();
		expect(screen.getByText(/不会直接告诉你答案/)).toBeTruthy();
		expect(screen.queryByRole("button", { name: "讲讲这道题" })).toBeNull();

		fireEvent.click(screen.getByRole("button", { name: "我的代码思路对吗？" }));
		expect(onAsk.mock.calls[0][0]).toContain("不要替我写出完整代码");
	});

	it("after grading offers the full explanation, and the mistake only when points were lost", () => {
		const { rerender } = render(
			<ForestAiStarter
				quiz={quiz}
				attempt={attempt(25)}
				question={quiz.questions[1]}
				disabled={false}
				onAsk={vi.fn()}
			/>,
		);
		expect(screen.getByRole("button", { name: "讲讲这道题" })).toBeTruthy();
		expect(screen.getByRole("button", { name: "我错在哪里？" })).toBeTruthy();

		rerender(
			<ForestAiStarter
				quiz={quiz}
				attempt={attempt(40)}
				question={quiz.questions[1]}
				disabled={false}
				onAsk={vi.fn()}
			/>,
		);
		expect(screen.queryByRole("button", { name: "我错在哪里？" })).toBeNull();
	});
});
