import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { validateQuiz } from "../src/ai/quiz.js";
import { CHAT_USER, UNCONFIGURED_USER, parseSse, setupChatHarness } from "./chatHarness.js";
import { INTERNAL_TOKEN, signToken, testConfig } from "./helpers.js";

const h = setupChatHarness();
beforeEach(() => {
	h.reset();
	h.primary.respond = undefined;
});

const GOOD = {
	questions: [
		{ type: "single_choice", source_section_id: "1.1", prompt: "进程是什么？", options: [{ option_id: "A", text: "资源分配单位" }, { option_id: "B", text: "文件" }], correct_option_id: "A", points: "30", knowledge_point_ids: ["kp1"] },
		{ type: "code", source_section_id: "1.2", prompt: "写出 fork 示例", starter_code: "int main(){}", points: "40", knowledge_point_ids: ["kp1"] },
		{ type: "image_upload", source_section_id: "1.1", prompt: "上传运行截图", image_prompt: "请上传 ps 输出截图", points: "30", knowledge_point_ids: [] },
	],
};
const bad = (patch: Record<string, unknown>) => ({ questions: GOOD.questions.map((q, i) => (i === 1 ? { ...q, ...patch } : q)) });

async function internal(path: string, body: unknown) {
	const res = await h.app.request(`/internal/ai${path}`, {
		method: "POST",
		headers: { "Content-Type": "application/json", "X-Internal-Token": INTERNAL_TOKEN },
		body: JSON.stringify(body),
	});
	return { status: res.status, json: (await res.json()) as any };
}

const SECTIONS = ["1.1", "1.2"].map((section_id) => ({
	section_id,
	title: section_id,
	key_knowledge_points: ["kp1"],
	practice_task: "验证进程状态",
	check_criteria: "",
}));
// 契约变化：代码题只能来自后端给出「编程依据」的小节，因此材料里带上 1.2 的代码依据。
const CODE_EVIDENCE = { "1.2": "c\nint pid = fork();" };
const MATERIAL = { user_uid: CHAT_USER, chapter_id: "1", chapter_title: "进程管理", knowledge_point_ids: ["kp1"], sections: SECTIONS, code_evidence: CODE_EVIDENCE };

describe("quiz validator", () => {
	it("accepts the contract and rejects each violation", () => {
		const coded = new Set(["1.2"]);
		expect(validateQuiz(GOOD.questions, ["kp1"], [], coded).ok).toBe(true);
		const issues = (raw: unknown, kps = ["kp1"]) => {
			const r = validateQuiz(raw, kps, [], coded);
			return r.ok ? [] : r.issues.join("|");
		};
		expect(issues(bad({ points: "50" }).questions)).toContain("100");
		expect(issues(bad({ type: "single_choice" }).questions)).toContain("题型");
		expect(issues(bad({ knowledge_point_ids: ["zzz"] }).questions)).toContain("zzz");
		expect(issues(GOOD.questions.slice(0, 2))).toContain("3 道");
		const wrongKey = { questions: [{ ...GOOD.questions[0], correct_option_id: "Z" }, GOOD.questions[1], GOOD.questions[2]] };
		expect(issues(wrongKey.questions)).toContain("correct_option_id");
	});
});

describe("AC-1 quiz generation", () => {
	it("self-corrects once, then stores a valid 3-question quiz", async () => {
		h.primary.queue.push({ tool: "submit_quiz", args: bad({ points: "50" }) }, { tool: "submit_quiz", args: GOOD });
		const res = await internal("/quiz/generate", MATERIAL);
		expect(res.status).toBe(200);
		expect(res.json.questions.map((q: any) => q.type)).toEqual(["single_choice", "code", "image_upload"]);
		expect(res.json.questions.reduce((s: number, q: any) => s + q.points, 0)).toBe(100);
		expect(h.primary.requests).toHaveLength(2);
	});
	it("validates and preserves the source section of generated questions", async () => {
		const sourced = {
			questions: GOOD.questions.map((q, index) => ({
				...q,
				source_section_id: index === 1 ? "1.2" : "1.1",
			})),
		};
		h.primary.queue.push(
			{ tool: "submit_quiz", args: bad({ source_section_id: "2.1" }) },
			{ tool: "submit_quiz", args: sourced },
		);
		const res = await internal("/quiz/generate", MATERIAL);
		expect(res.status).toBe(200);
		expect(res.json.questions.map((q: any) => q.source_section_id)).toEqual(["1.1", "1.2", "1.1"]);
		expect(h.primary.requests).toHaveLength(2);
	});
	it("sends a code question without code evidence back to become a written one", async () => {
		const written = bad({ type: "short_answer", starter_code: "" });
		h.primary.queue.push({ tool: "submit_quiz", args: GOOD }, { tool: "submit_quiz", args: written });
		const res = await internal("/quiz/generate", { ...MATERIAL, code_evidence: {} });
		expect(JSON.stringify(h.primary.requests[1]!.body.messages)).toContain("请把该题改为 short_answer");
		expect(res.json.questions.map((q: any) => q.type)).toEqual(["single_choice", "short_answer", "image_upload"]);
	});
	it("returns an explicit error, never filler questions, when the model keeps failing", async () => {
		h.primary.queue.push({ tool: "submit_quiz", args: bad({ points: "50" }) }, { tool: "submit_quiz", args: bad({ points: "60" }) });
		const res = await internal("/quiz/generate", MATERIAL);
		expect(res.status).toBe(502);
		expect(res.json.questions).toBeUndefined();
		expect(res.json.detail).toContain("出题失败");
	});
	it("an unconfigured user gets MODEL_NOT_CONFIGURED", async () => {
		const res = await internal("/quiz/generate", { ...MATERIAL, user_uid: UNCONFIGURED_USER });
		expect(res.status).toBe(428);
		expect(res.json.error_code).toBe("MODEL_NOT_CONFIGURED");
	});
});

const QUESTIONS = [
	{ question_id: "q1", type: "single_choice", prompt: "p", options: [{ option_id: "A", text: "对" }, { option_id: "B", text: "错" }], correct_option_id: "A", starter_code: "", image_prompt: "", points: 30, knowledge_point_ids: [] },
	{ question_id: "q2", type: "code", prompt: "写代码", options: [], correct_option_id: "", starter_code: "def f(): ...", image_prompt: "", points: 40, knowledge_point_ids: [] },
	{ question_id: "q3", type: "image_upload", prompt: "截图", options: [], correct_option_id: "", starter_code: "", image_prompt: "上传 ps 截图", points: 30, knowledge_point_ids: [] },
];
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

function gradeModel(delta = 5) {
	h.primary.respond = (body) => {
		const names = (body.tools ?? []).map((t: any) => t.function.name as string);
		if (!names.includes("submit_grade")) return { text: "?" };
		const max = Number(/满分：(\d+)/.exec(String(body.messages?.[0]?.content))?.[1] ?? 0);
		return { tool: "submit_grade", args: { score: String(max - delta), feedback: "评语" } };
	};
}

describe("AC-2 mixed grading", () => {
	it("single choice by rule (no model call); code and text-only image by model; total is the exact sum", async () => {
		gradeModel();
		const res = await internal("/quiz/grade", { user_uid: CHAT_USER, questions: QUESTIONS, answers: { q1: "A", q2: "def f(): return 1", q3: "我的思路图描述" } });
		expect(res.status).toBe(200);
		const byId = Object.fromEntries(res.json.question_results.map((r: any) => [r.question_id, r.score]));
		expect(byId).toEqual({ q1: 30, q2: 35, q3: 25 });
		expect(res.json.score).toBe(90);
		expect(res.json.passed).toBe(true);
		expect(h.primary.requests).toHaveLength(2); // q1 never reached a model
	});
	it("grades short answers as text and rejects unknown types before calling a model", async () => {
		gradeModel();
		const short = { ...QUESTIONS[1], type: "short_answer", starter_code: "", prompt: "说明论据" };
		const answers = { q2: "先列史料。\n再解释因果。" };
		const res = await internal("/quiz/grade", { user_uid: CHAT_USER, questions: [short], answers });
		expect(res.status).toBe(200);
		expect(res.json.score).toBe(35);
		expect(h.primary.requests[0]?.body.messages?.[0]?.content).toContain("再解释因果。");
		const bad = await internal("/quiz/grade", {
			user_uid: CHAT_USER, questions: [{ ...short, type: "essay" }], answers,
		});
		expect(bad.status).toBe(422);
		expect(bad.json.detail).toBe("题目类型不支持");
		expect(h.primary.requests).toHaveLength(1);
	});

	it("a wrong single choice scores 0 and names the right answer without a model", async () => {
		const res = await internal("/quiz/grade", { user_uid: CHAT_USER, questions: [QUESTIONS[0]], answers: { q1: "B" } });
		expect(res.json.score).toBe(0);
		expect(res.json.question_results[0].feedback).toContain("A");
		expect(res.json.passed).toBe(false);
		expect(h.primary.requests).toHaveLength(0);
	});
	it("uses the passing_score sent by the backend: score must be strictly greater", async () => {
		const atLine = await internal("/quiz/grade", { user_uid: CHAT_USER, questions: [QUESTIONS[0]], answers: { q1: "A" }, passing_score: 30 });
		expect(atLine.json.score).toBe(30);
		expect(atLine.json.passed).toBe(false);
		const below = await internal("/quiz/grade", { user_uid: CHAT_USER, questions: [QUESTIONS[0]], answers: { q1: "A" }, passing_score: 29 });
		expect(below.json.passed).toBe(true);
	});
	it("sends the real image to the vision model", async () => {
		gradeModel();
		const cfg = h.backend.runtimeConfigs.get(CHAT_USER)!;
		cfg.custom_models.push({ ...cfg.custom_models[0]!, id: "p1-m-vision", model_id: "m-vision", supports_vision: true });
		cfg.preferences.default_vision_model_ref = { provider_id: "p1", model_id: "m-vision" };
		const res = await internal("/quiz/grade", { user_uid: CHAT_USER, questions: [QUESTIONS[2]], answers: { q3: { file_name: "a.png", mime_type: "image/png", data_url: PNG } } });
		expect(res.status).toBe(200);
		expect(res.json.score).toBe(25);
		const request = h.primary.requests[0]!.body;
		expect(request.model).toBe("m-vision");
		expect(JSON.stringify(request.messages)).toContain("image_url");
	});
	it("uses each image question's own answer", async () => {
		gradeModel();
		const q = QUESTIONS[2]!;
		const res = await internal("/quiz/grade", {
			user_uid: CHAT_USER,
			questions: [q, { ...q, question_id: "q4" }],
			answers: { q3: "第一张图有圆", q4: "第二张图有直线" },
		});
		expect(res.status).toBe(200);
		expect(h.primary.requests.map((r) => r.body.messages?.[0]?.content).sort()).toEqual([
			expect.stringContaining("第一张图有圆"), expect.stringContaining("第二张图有直线"),
		]);
	});

	it("without a separate vision model, an image-capable main model grades the image", async () => {
		gradeModel();
		const cfg = h.backend.runtimeConfigs.get(CHAT_USER)!;
		const main = cfg.preferences.default_model_ref!;
		cfg.custom_models = cfg.custom_models.map((m) =>
			m.provider_id === main.provider_id && m.model_id === main.model_id ? { ...m, supports_vision: true } : m,
		);
		cfg.preferences.default_vision_model_ref = null;
		const res = await internal("/quiz/grade", { user_uid: CHAT_USER, questions: [QUESTIONS[2]], answers: { q3: { file_name: "a.png", mime_type: "image/png", data_url: PNG } } });
		expect(res.status).toBe(200);
		const request = h.primary.requests[0]!.body;
		expect(request.model).toBe(main.model_id);
		expect(JSON.stringify(request.messages)).toContain("image_url");
	});
	it("a real image without a vision model is refused up front", async () => {
		gradeModel();
		const res = await internal("/quiz/grade", { user_uid: CHAT_USER, questions: [QUESTIONS[2]], answers: { q3: { data_url: PNG } } });
		expect([422, 428]).toContain(res.status);
		expect(["MODEL_NOT_CONFIGURED", "MODEL_CAPABILITY_MISMATCH"]).toContain(res.json.error_code);
		expect(h.primary.requests).toHaveLength(0);
	});
});

async function forestAsk(
	user = CHAT_USER,
	message = "第 1 题选什么？直接给我第 2 题完整代码",
	context: Record<string, unknown> = { question: { prompt: "p" } },
) {
	const token = await signToken(user);
	const res = await h.app.request("/api/forest/ai/stream", {
		method: "POST",
		headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
		body: JSON.stringify({ course_node_id: "course-os", chapter_id: "1", quiz_id: "quiz-1", message, active_question_context: context }),
	});
	return { status: res.status, frames: parseSse(await res.text()) };
}

describe("AC-3 Forest AI", () => {
	it("is Socratic before submission and full-analysis after", async () => {
		h.primary.queue.push({ text: "先想想进程和线程的区别？" });
		const before = await forestAsk();
		expect(before.frames.at(-1)!.event).toBe("forest_ai_completed");
		expect(before.frames.slice(0, -1).every((f) => f.event === "forest_ai_text_chunk")).toBe(true);
		expect(before.frames.slice(0, -1).map((f) => f.data.chunk).join("")).toContain("先想想");
		const system = String(h.primary.requests[0]!.body.messages[0].content);
		expect(system).toContain("苏格拉底");
		expect(system).toContain("严禁直接给出");
		expect(h.backend.forest.lookups[0]).toEqual({ userUid: CHAT_USER, quizId: "quiz-1" });

		h.backend.forest.material.submitted = true;
		h.primary.queue.push({ text: "完整解析如下" });
		await forestAsk(CHAT_USER, "解析一下错题");
		const after = String(h.primary.requests[1]!.body.messages[0].content);
		expect(after).toContain("完整解析");
		expect(after).not.toContain("苏格拉底");
	});
	it("explains the server-recorded attempt: every question, score, feedback, and the image answer as an image", async () => {
		const cfg = h.backend.runtimeConfigs.get(CHAT_USER)!;
		const main = cfg.preferences.default_model_ref!;
		cfg.custom_models = cfg.custom_models.map((m) =>
			m.provider_id === main.provider_id && m.model_id === main.model_id ? { ...m, supports_vision: true } : m,
		);
		h.backend.forest.material = {
			...h.backend.forest.material,
			submitted: true,
			questions: QUESTIONS,
			attempt: {
				attempt_id: "att-1",
				score: 61,
				passed: true,
				answers: { q1: "B", q2: "def f(): return 1", q3: { file_name: "halving.png", data_url: PNG, description: "折半示意" } },
				grading_result: {
					score: 61,
					passed: true,
					summary: "本次测验得分 61/100",
					question_results: [
						{ question_id: "q1", score: 0, max_score: 30, correct: false, feedback: "回答不正确，正确答案是 A" },
						{ question_id: "q2", score: 36, max_score: 40, feedback: "缺少边界检查" },
						{ question_id: "q3", score: 25, max_score: 30, feedback: "图中折半步骤清楚" },
					],
				},
				created_at: "2026-12-19T00:00:00Z",
			},
		};
		h.primary.queue.push({ text: "逐题解析" });
		// The client copy only says which question is in focus; its (huge) answer is not trusted or echoed.
		const res = await forestAsk(CHAT_USER, "请结合当前题目、我的答案与判题结果，给出简洁解析。", {
			question_id: "q3",
			question: QUESTIONS[2],
			answer: { data_url: PNG },
			grading_result: null,
		});
		expect(res.frames.at(-1)!.event).toBe("forest_ai_completed");
		const request = h.primary.requests[0]!.body;
		const system = String(request.messages[0].content);
		expect(system).toContain("总分 61/100");
		expect(system).toContain("回答不正确，正确答案是 A");
		expect(system).toContain("36/40");
		expect(system).toContain("缺少边界检查");
		expect(system).toContain("def f(): return 1");
		expect(system).toContain("附图 1");
		expect(system).toContain("halving.png");
		expect(system).toContain("学生当前正在看这道题");
		expect(system).not.toContain("base64");
		const user = JSON.stringify(request.messages.at(-1));
		expect(user).toContain("image_url");
		expect(user).toContain(PNG.split(",")[1]!.slice(0, 40));
	});
	it("before submission shows the draft image answer but never the answer key", async () => {
		h.backend.forest.material = { ...h.backend.forest.material, submitted: false, questions: [], attempt: null };
		h.primary.queue.push({ text: "先想想" });
		await forestAsk(CHAT_USER, "我这样对吗", { question_id: "q1", question: QUESTIONS[0], answer: "B", grading_result: null });
		const system = String(h.primary.requests[0]!.body.messages[0].content);
		expect(system).toContain("苏格拉底");
		expect(system).toContain("学生当前草稿答案：B");
		expect(system).not.toContain("正确选项：A");
	});
	it("tells the model honestly when it cannot see an attached image", async () => {
		h.primary.queue.push({ text: "好的" });
		await forestAsk(CHAT_USER, "看图", { question_id: "q3", question: QUESTIONS[2], answer: { data_url: PNG }, grading_result: null });
		const request = h.primary.requests[0]!.body;
		const system = String(request.messages[0].content);
		expect(system).toContain("当前模型无法查看图片");
		expect(system).not.toContain("base64");
		expect(JSON.stringify(request.messages)).not.toContain("image_url");
	});
	it("can read the chapter material through the read-only tool", async () => {
		h.primary.queue.push({ tool: "read_chapter_learning_material", args: {} }, { text: "结合教材：进程是资源分配的基本单位" });
		const res = await forestAsk();
		expect(res.frames.at(-1)!.event).toBe("forest_ai_completed");
		expect(JSON.stringify(h.primary.requests[1]!.body.messages)).toContain("进程是资源分配的基本单位");
	});
	it("requires auth and reports an unconfigured model as forest_error", async () => {
		const noAuth = await h.app.request("/api/forest/ai/stream", { method: "POST", body: "{}" });
		expect(noAuth.status).toBe(401);
		const res = await forestAsk(UNCONFIGURED_USER);
		expect(res.frames[0]!.event).toBe("forest_error");
		expect(res.frames[0]!.data.error_code).toBe("MODEL_NOT_CONFIGURED");
	});
});

const NARRATIVE = {
	overview: "你完成了 1 次测验。",
	strengths: [{ title: "概念", body: "概念题正确。", evidence_ids: ["quiz:q1"] }],
	improvements: [],
	actions: [{ title: "练习", body: "做循环题", evidence_ids: ["quiz:q1"], check: "能写出边界", course_id: null }],
};

async function report(user = CHAT_USER) {
	const token = await signToken(user);
	const res = await h.app.request("/api/branch/canopy/report/stream", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
	return { status: res.status, frames: parseSse(await res.text()) };
}

describe("AC-4 growth report", () => {
	it("streams the three stages then a validated report after reading evidence", async () => {
		h.primary.queue.push({ tool: "read_quiz", args: { evidence_id: "quiz:q1" } }, { tool: "submit_growth_report", args: NARRATIVE });
		const res = await report();
		expect(res.frames.map((f) => f.event)).toEqual(["report_stage", "report_stage", "report_stage", "report_completed"]);
		expect(res.frames.slice(0, 3).map((f) => f.data.stage)).toEqual(["collecting", "analyzing", "writing"]);
		expect(h.backend.report.reads).toEqual([{ tool: "read_quiz", id: "quiz:q1" }]);
		expect(h.backend.report.validations[0]!.details["quiz:q1"]).toContain("循环边界");
		expect(res.frames.at(-1)!.data.overview).toContain("1 次");
	});
	it("caps evidence reads at 6", async () => {
		for (let i = 0; i < 8; i++) h.primary.queue.push({ tool: "read_quiz", args: { evidence_id: "quiz:q1" } });
		h.primary.queue.push({ tool: "submit_growth_report", args: NARRATIVE });
		await report();
		expect(h.backend.report.reads).toHaveLength(6);
	});
	it("feeds a failed anti-hallucination check back and accepts the repaired report", async () => {
		let first = true;
		h.backend.report.reject = () => {
			if (!first) return undefined;
			first = false;
			return "事实分析出现无来源数值：['999']";
		};
		h.primary.queue.push({ tool: "submit_growth_report", args: { ...NARRATIVE, overview: "你完成了 999 次测验。" } }, { tool: "submit_growth_report", args: NARRATIVE });
		const res = await report();
		expect(res.frames.at(-1)!.event).toBe("report_completed");
		expect(h.backend.report.validations).toHaveLength(2);
		expect(JSON.stringify(h.primary.requests[1]!.body.messages)).toContain("无来源数值");
	});
	it("ends with report_error (no fake report) when validation never passes", async () => {
		h.backend.report.reject = () => "不存在的证据 ID";
		for (let i = 0; i < 4; i++) h.primary.queue.push({ tool: "submit_growth_report", args: NARRATIVE });
		const res = await report();
		expect(res.frames.at(-1)!.event).toBe("report_error");
		expect(res.frames.some((f) => f.event === "report_completed")).toBe(false);
		expect(h.backend.report.validations).toHaveLength(3);
	});
});

describe("AC-5 knowledge-base AI", () => {
	it("translates on the triggering admin's model", async () => {
		h.primary.queue.push({ text: "数组按索引存储元素。" });
		const res = await internal("/kb/translate-chunk", { user_uid: CHAT_USER, content: "Arrays store elements by index." });
		expect(res.json.translated).toBe("数组按索引存储元素。");
		const sent = String(h.primary.requests[0]!.body.messages.at(-1).content);
		expect(sent).toContain("Arrays store");
		expect(sent).toMatch(/<source>[\s\S]*Arrays store[\s\S]*<\/source>/);
		await h.app.request("/internal/health", { headers: { "X-Internal-Token": INTERNAL_TOKEN } });
	});
	it("an admin without a model is blocked with MODEL_NOT_CONFIGURED", async () => {
		const res = await internal("/kb/translate-chunk", { user_uid: UNCONFIGURED_USER, content: "x" });
		expect(res.status).toBe(428);
		expect(res.json.error_code).toBe("MODEL_NOT_CONFIGURED");
	});
	it("rejects calls without the internal token", async () => {
		const res = await h.app.request("/internal/ai/kb/translate-chunk", { method: "POST", body: "{}" });
		expect(res.status).toBe(401);
	});
});

describe("knowledge-base admin agent (tools, not a fixed pipeline)", () => {
	const ADMIN = "admin-kb";
	const searchHits = [{ title: "OS Book", url: "https://books.example.org/os.pdf", site_name: "Example", summary: "操作系统教材" }];

	function adminApp(web = true) {
		h.backend.users.set(ADMIN, { user_uid: ADMIN, exists: true, role: "admin", is_active: true });
		h.backend.runtimeConfigs.set(ADMIN, h.backend.runtimeConfigs.get(CHAT_USER)!);
		const config = testConfig(web ? { webSearchBaseUrl: "https://search.test", webSearchApiKey: "k" } : {});
		return createApp({ config, backend: h.backend, logSink: () => {} });
	}
	async function ask(app: ReturnType<typeof createApp>, user = ADMIN, message = "找操作系统教材") {
		const token = await signToken(user);
		const res = await app.request("/api/admin/knowledge-base/agent/stream", {
			method: "POST",
			headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
			body: JSON.stringify({ message }),
		});
		return { status: res.status, frames: res.status === 200 ? parseSse(await res.text()) : [] };
	}
	afterEach(() => vi.unstubAllGlobals());

	it("lets the model search, read, verify and recommend; only verified sources reach the admin", async () => {
		const realFetch = globalThis.fetch;
		const seen: string[] = [];
		vi.stubGlobal("fetch", async (input: any, init?: any) => {
			const url = String(input?.url ?? input);
			if (!url.startsWith("https://search.test")) return realFetch(input, init);
			seen.push(url);
			return new Response(JSON.stringify(url.endsWith("/search") ? { results: searchHits } : { title: "OS", content: "# OS\n目录" }), { status: 200 });
		});
		h.backend.kb.rejectUrls.add("https://bad.example.org/blog");
		h.primary.queue.push(
			{ tool: "kb_overview", args: {} },
			{ tool: "web_search", args: { query: "操作系统 教材 pdf" } },
			{ tool: "web_fetch", args: { url: "https://books.example.org/os.pdf" } },
			{ tool: "verify_textbook_source", args: { title: "博客", source_url: "https://bad.example.org/blog", source_type: "html" } },
			{ tool: "verify_textbook_source", args: { title: "OS Book", source_url: "https://books.example.org/os.pdf", source_type: "pdf", recommend: true } },
			{ text: "找到 1 个来源，推荐 OS Book。" },
		);
		const res = await ask(adminApp());
		expect(res.status).toBe(200);
		const done = res.frames.at(-1)!;
		expect(done.event).toBe("completed");
		expect(done.data.response.reply_text).toContain("OS Book");
		expect(done.data.response.source_results).toHaveLength(1);
		expect(done.data.response.source_results[0]).toMatchObject({ title: "OS Book", is_recommended: true });
		expect(done.data.response.selected_source_result_id).toBe(done.data.response.source_results[0].source_result_id);
		expect(seen).toEqual(["https://search.test/v1/tools/search", "https://search.test/v1/tools/fetch"]);
		expect(res.frames.filter((f) => f.event === "agent_step").length).toBeGreaterThanOrEqual(5);
		expect(h.backend.kb.verified).toHaveLength(2);
	});

	it("tells the model honestly when web search is not configured", async () => {
		h.primary.queue.push({ tool: "web_search", args: { query: "x" } }, { text: "联网搜索未配置，暂时找不到来源。" });
		const res = await ask(adminApp(false));
		const done = res.frames.at(-1)!;
		expect(done.event).toBe("completed");
		expect(done.data.response.source_results).toEqual([]);
		const toolResult = JSON.stringify(h.primary.requests[1]!.body.messages);
		expect(toolResult).toContain("联网搜索服务未配置");
	});

	it("is admin only", async () => {
		const res = await ask(adminApp(), CHAT_USER);
		expect(res.status).toBe(403);
	});
});
