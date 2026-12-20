import { describe, expect, it } from "vitest";
import type { LeafCourseResponse } from "../../types/leaf";
import { summarizeCourseProgress } from "./courseProgress";

const section = (id: string, title: string, order: number) => ({
	section_id: id,
	parent_section_id: id.includes(".") ? id.split(".")[0] : null,
	depth: id.includes(".") ? 2 : 1,
	title,
	order_index: order,
	description: "",
	key_knowledge_points: [],
});

const done = {
	markdown: "completed",
	video: "completed",
	animation: "completed",
	compose: "completed",
} as const;

function leaf(
	ready: string[],
	chapterProgress: LeafCourseResponse["chapter_progress"],
): LeafCourseResponse {
	return {
		chapter_progress: chapterProgress,
		access_state: "available",
		course: {} as LeafCourseResponse["course"],
		outline: {
			sections: [
				section("1", "第一章：复杂度入门", 1),
				section("1.1", "大 O", 2),
				section("1.2", "大 Θ", 3),
				section("2", "第二章：递归", 4),
				section("2.1", "递推式", 5),
			],
		},
		sections: [],
		section_composed_markdowns: {},
		section_resource_errors: {},
		section_progress: Object.fromEntries(ready.map((id) => [id, done])),
		generation_status: null,
		can_generate: true,
		first_generatable_chapter_id: null,
		locked_reason: null,
	};
}

const available = (id: string) => ({
	chapter_id: id,
	state: "available" as const,
	best_score: 0,
	latest_attempt_id: null,
});

describe("summarizeCourseProgress", () => {
	it('按章统计：只数小节、不把章算进"节点"；没有进度记录的章是未解锁', () => {
		const progress = summarizeCourseProgress(leaf(["1.1"], [available("1")]));
		expect(progress?.chapters).toEqual([
			expect.objectContaining({
				label: "第一章",
				title: "复杂度入门",
				sectionsTotal: 2,
				sectionsReady: 1,
				state: "available",
			}),
			expect.objectContaining({ label: "第二章", state: "locked" }),
		]);
		expect(progress?.next).toEqual({
			kind: "generate",
			chapter: progress?.chapters[0],
		});
	});

	it("当前章内容生成完了，下一步是测验；都通过了就是 done", () => {
		expect(
			summarizeCourseProgress(leaf(["1.1", "1.2"], [available("1")]))?.next
				.kind,
		).toBe("quiz");
		const passed = (id: string) => ({
			...available(id),
			state: "passed" as const,
			best_score: 90,
		});
		expect(
			summarizeCourseProgress(
				leaf(["1.1", "1.2", "2.1"], [passed("1"), passed("2")]),
			)?.next.kind,
		).toBe("done");
	});

	it("每章带上子节列表、第一个没生成的小节、测验提交记录和生成状态", () => {
		const course = leaf(
			["1.1"],
			[{ ...available("1"), best_score: 54, latest_attempt_id: "a1" }],
		);
		course.generation_status = {
			course_node_id: "c1",
			chapter_section_id: "1",
			status: "running",
			message: "",
		};
		const [first, second] = summarizeCourseProgress(course)?.chapters ?? [];
		expect(first).toMatchObject({
			attempted: true,
			latestAttemptId: "a1",
			bestScore: 54,
			generation: "running",
			firstUngeneratedSectionId: "1.2",
			sections: [
				{ id: "1.1", label: "1.1", title: "大 O", ready: true },
				{ id: "1.2", label: "1.2", title: "大 Θ", ready: false },
			],
		});
		expect(second).toMatchObject({
			attempted: false,
			latestAttemptId: null,
			generation: "idle",
			firstUngeneratedSectionId: "2.1",
		});
	});

	it("全部生成好了，第一个没生成的小节为 null", () => {
		const [first] =
			summarizeCourseProgress(leaf(["1.1", "1.2"], [available("1")]))
				?.chapters ?? [];
		expect(first.firstUngeneratedSectionId).toBeNull();
		expect(first.generation).toBe("idle");
	});
});
