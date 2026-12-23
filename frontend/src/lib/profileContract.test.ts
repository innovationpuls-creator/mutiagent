import { describe, expect, it } from "vitest";
import gradeCases from "../../../contracts/internal/grade-cases.json";
import type { BranchCourseNode, BranchOverview } from "../types/branch";
import {
	isSupportedProfileCurrentGrade,
	profileYearIdFromCurrentGrade,
} from "./profileContract";
import { mergeProgramCourses } from "./studentCourses";

describe("年级契约", () => {
	it.each(gradeCases.cases)("与后端、网关一致：$text", (item) => {
		expect(profileYearIdFromCurrentGrade(item.text) ?? "").toBe(
			item.grade_year,
		);
		expect(isSupportedProfileCurrentGrade(item.text)).toBe(
			item.grade_year !== "",
		);
	});

	it("班级方案第 9 学期的课程归到大五，不并进大四", () => {
		const overview: BranchOverview = { years: {}, updatedAt: null };
		const course: BranchCourseNode = {
			course_node_id: "p1",
			course_or_chapter_theme: "毕业实习",
			course_goal: "",
			status: "current",
			has_outline: false,
			time_arrangement: { semester_scope: "9", duration: "" },
		};
		mergeProgramCourses(overview, [course]);
		expect(overview.years.year_5.courses).toHaveLength(1);
	});
});
