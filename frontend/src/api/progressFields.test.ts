import { afterEach, describe, expect, test, vi } from "vitest";
import { fetchCanopyOverview } from "./branch";
import {
	normalizeForestQuizSession,
	normalizeSubmitDonePayload,
	normalizeWeaknesses,
} from "./forest";
import { normalizeChapterProgress } from "./leaf";

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

const SESSION_BASE = {
	course: { course_node_id: "c1" },
	chapter: { section_id: "1" },
	progress: { chapter_id: "1", state: "passed" },
	quiz: null,
	latest_attempt: null,
};

describe("章节进度字段", () => {
	test("读出最近一次分数、通过线和薄弱小节", () => {
		expect(
			normalizeChapterProgress({
				chapter_id: "1",
				state: "available",
				best_score: 60,
				latest_attempt_id: "a1",
				latest_score: 54,
				latest_passed: false,
				passing_score: 70,
				weak_section_ids: ["1.1", "1.3"],
			}),
		).toEqual({
			chapter_id: "1",
			state: "available",
			best_score: 60,
			latest_attempt_id: "a1",
			latest_score: 54,
			latest_passed: false,
			passing_score: 70,
			weak_section_ids: ["1.1", "1.3"],
		});
	});

	test("旧接口缺字段时给安全默认", () => {
		expect(
			normalizeChapterProgress({ chapter_id: "2", state: "weird" }),
		).toEqual({
			chapter_id: "2",
			state: "locked",
			best_score: 0,
			latest_attempt_id: null,
			latest_score: null,
			latest_passed: null,
			passing_score: 70,
			weak_section_ids: [],
		});
		expect(() => normalizeChapterProgress({ state: "passed" })).toThrow();
	});
});

describe("成林测验页字段", () => {
	test("读出通过线、下一章和带小节的失分知识点", () => {
		const session = normalizeForestQuizSession({
			...SESSION_BASE,
			passing_score: 70,
			next_unlocked_chapter_id: "2",
			next_course_id: null,
			next_chapter: { section_id: "2", title: "第二章", section_count: 8 },
			weaknesses: [
				{
					knowledge_point_id: "kp",
					knowledge_point_name: "对数",
					severity: 2,
					section_id: "1.2",
					section_title: "1.2 指数与对数",
				},
			],
		});
		expect(session.next_chapter).toEqual({
			section_id: "2",
			title: "第二章",
			section_count: 8,
		});
		expect(session.weaknesses[0]?.section_id).toBe("1.2");
		expect(session.passing_score).toBe(70);
	});

	test("旧会话缺字段时给安全默认", () => {
		const session = normalizeForestQuizSession(SESSION_BASE);
		expect(session.passing_score).toBe(70);
		expect(session.next_unlocked_chapter_id).toBeNull();
		expect(session.next_course_id).toBeNull();
		expect(session.next_chapter).toBeNull();
		expect(session.weaknesses).toEqual([]);
	});

	test("旧提交快照的失分知识点没有小节字段", () => {
		expect(
			normalizeWeaknesses([
				{ knowledge_point_id: "kp", knowledge_point_name: "名", severity: 1 },
			]),
		).toEqual([
			{
				knowledge_point_id: "kp",
				knowledge_point_name: "名",
				severity: 1,
				section_id: null,
				section_title: null,
			},
		]);
		const done = normalizeSubmitDonePayload({
			attempt: {},
			weaknesses: [],
			canopy_overview: {},
			next_unlocked_chapter_id: "2",
		});
		expect(done.passing_score).toBe(70);
		expect(done.next_chapter).toBeNull();
		expect(done.next_unlocked_chapter_id).toBe("2");
	});
});

describe("成森焦点课程", () => {
	function stubCanopy(extra: Record<string, unknown>) {
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue({
				ok: true,
				json: async () => ({
					courses: [
						{
							id: "c1",
							title: "课",
							grade: "year_1",
							status: "completed",
							score: 83,
							description: "d",
							prerequisite_ids: [],
						},
					],
					growth_stage: 2,
					completed_count: 1,
					active_rate: 20,
					avg_score: 83,
					quiz_attempts: 2,
					milestones: [],
					...extra,
				}),
			}),
		);
	}

	test("读出 focus_course_id 和课程平均分", async () => {
		stubCanopy({ focus_course_id: "c1" });
		const overview = await fetchCanopyOverview("t");
		expect(overview.focusCourseId).toBe("c1");
		expect(overview.courses[0]?.score).toBe(83);
	});

	test("旧接口没有 focus_course_id 时为 null", async () => {
		stubCanopy({});
		expect((await fetchCanopyOverview("t")).focusCourseId).toBeNull();
	});
});
