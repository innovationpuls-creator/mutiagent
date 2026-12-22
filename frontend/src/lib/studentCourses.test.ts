import { expect, it } from "vitest";
import type { BranchCourseNode, BranchOverview } from "../types/branch";
import { mergeProgramCourses } from "./studentCourses";

const course = (id: string, name: string): BranchCourseNode => ({
	course_node_id: id,
	course_or_chapter_theme: name,
	course_goal: "",
	status: "current",
	has_outline: false,
	time_arrangement: { semester_scope: "1", duration: "" },
});

function overview(courses: BranchCourseNode[]): BranchOverview {
	return {
		updatedAt: null,
		years: {
			year_1: {
				grade_id: "year_1",
				grade_name: "大一",
				has_courses: courses.length > 0,
				has_outline_content: false,
				is_clickable: courses.length > 0,
				current_course_id: null,
				courses,
			},
		},
	};
}

it("只在培养方案里的课标记为未排进路径，不算可学", () => {
	const data = overview([]);
	mergeProgramCourses(data, [course("p", "会计学")]);
	expect(data.years.year_1.courses[0]).toMatchObject({
		program_only: true,
		status: "locked",
	});
});

it("同名课程已经排进路径时不重复列出", () => {
	const data = overview([course("a", "会计学")]);
	mergeProgramCourses(data, [course("p", " 会计学 ")]);
	expect(data.years.year_1.courses).toHaveLength(1);
});
