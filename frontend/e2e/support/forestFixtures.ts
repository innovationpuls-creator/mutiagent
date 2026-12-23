import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import {
	COURSE,
	type Frame,
	installStreamStub,
	type StreamStub,
} from "./leafStream";
import { leafPayload } from "./studentFixtures";

const CONTRACTS = resolve(
	dirname(fileURLToPath(import.meta.url)),
	"../../../contracts/sse",
);

/** 测验批改流：页面里替换 fetch，测试逐帧推（docs/ui-design/12 §11.1）。 */
export const GRADE_STREAM: StreamStub = {
	name: "grade",
	pattern: "/api/forest/quizzes/[^/]+/attempts/stream$",
};

/** 后端真实输出录下的批改帧（backend/tests/test_forest_stream_contract.py）。 */
export function gradeFrames(outcome: "pass" | "error"): Frame[] {
	return readFileSync(
		resolve(CONTRACTS, `forest-grade-${outcome}.jsonl`),
		"utf8",
	)
		.split("\n")
		.filter((line) => line.trim())
		.map((line) => JSON.parse(line) as Frame);
}

export const QUIZ_URL = `/forest/${COURSE}?chapter_id=1`;
export const LEAF_URL = `/leaf/${COURSE}?section_id=1.1`;

const quiz = {
	quiz_id: "quiz-m5",
	quiz_version: "b".repeat(64),
	course_node_id: COURSE,
	chapter_id: "1",
	status: "ready",
	questions: [
		{
			question_id: "q1",
			type: "single_choice",
			prompt: "先做什么？",
			options: [
				{ option_id: "A", text: "分析问题" },
				{ option_id: "B", text: "直接写代码" },
			],
			starter_code: "",
			image_prompt: "",
			points: 100,
		},
	],
	generation_error: "",
	created_at: "2026-10-07T00:00:00Z",
	updated_at: "2026-10-07T00:00:00Z",
};

const canopy = (stage: number) => ({
	courses: [
		{
			id: COURSE,
			title: "AI Agent 开发",
			grade: "year_3",
			status: "current",
			description: "完成 AI Agent 开发",
			prerequisite_ids: [],
		},
	],
	growth_stage: stage,
	completed_count: 1,
	active_rate: 20,
	avg_score: 75,
	quiz_attempts: 1,
	milestones: [],
});

/**
 * 在学生端基础 mock 之上挂成林测验与成森：题目一题，批改走可控流，
 * 结果查询按提交编号回 404（批改失败时页面如实显示“尚未确认”）。
 */
export async function installForest(
	page: Page,
	options: { canopyStage?: number; prompt?: string } = {},
) {
	const { prompt } = options;
	const served = prompt
		? { ...quiz, questions: quiz.questions.map((q) => ({ ...q, prompt })) }
		: quiz;
	await installStreamStub(page, GRADE_STREAM);
	const leaf = leafPayload(COURSE);
	const json = (data: unknown, status = 200) => ({
		status,
		contentType: "application/json",
		body: JSON.stringify(data),
	});
	await page.route("**/api/forest/courses/*/chapters/*/quiz", (route) =>
		route.fulfill(
			json({
				course: leaf.course,
				chapter: leaf.sections[0],
				quiz: served,
				latest_attempt: null,
				progress: {
					course_node_id: COURSE,
					chapter_id: "1",
					state: "available",
					best_score: 0,
					latest_attempt_id: null,
					passed_at: null,
					updated_at: "2026-10-07T00:00:00Z",
				},
				next_unlocked_chapter_id: null,
				next_course_id: null,
			}),
		),
	);
	await page.route("**/api/forest/quizzes/*/submissions/*", (route) =>
		route.fulfill(json({ detail: "尚未确认" }, 404)),
	);
	await page.route("**/api/forest/**/ai/stream", (route) =>
		route.fulfill({
			contentType: "text/event-stream",
			body: 'event: forest_ai_completed\ndata: {"message":"completed"}\n\n',
		}),
	);
	await page.route("**/api/branch/canopy", (route) =>
		route.fulfill(json(canopy(options.canopyStage ?? 2))),
	);
}

/** 选好唯一一题，等草稿存好（提交控件可用）。 */
export async function answerQuiz(page: Page) {
	await page.getByLabel("分析问题").check();
	await page.getByText("已保存到本机").waitFor();
}
