import { describe, expect, it } from "vitest";
import type { ForestAttempt } from "../../types/forest";
import { getResultHeadline } from "./ForestQuizPanels";

const attempt = (score: number, passed: boolean) =>
	({
		score,
		passed,
		grading_result: {
			score,
			passed,
			question_results: [],
			summary: "**长篇批改**",
		},
	}) as unknown as ForestAttempt;

describe("getResultHeadline", () => {
	it("提交后只给一行结论，长篇批改不进这一行", () => {
		expect(getResultHeadline(attempt(81, true))).toBe("本次 81 分 · 已通过");
		expect(getResultHeadline(attempt(40, false))).toBe("本次 40 分 · 还差一点");
	});
	it("提交前说明提交后会发生什么", () => {
		expect(getResultHeadline(null)).toContain("提交后");
	});
});
