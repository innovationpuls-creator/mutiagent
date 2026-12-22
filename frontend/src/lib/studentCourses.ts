import type { BranchCourseNode, BranchOverview } from "../types/branch";
import type { GradeId } from "../types/chat";

export function normalizeProgramCourses(
	rawCourses: unknown,
): BranchCourseNode[] {
	if (!Array.isArray(rawCourses)) return [];
	return rawCourses
		.filter((course): course is BranchCourseNode => {
			if (!course || typeof course !== "object" || Array.isArray(course))
				return false;
			const node = course as Partial<BranchCourseNode>;
			return (
				typeof node.course_node_id === "string" &&
				typeof node.course_or_chapter_theme === "string" &&
				typeof node.course_goal === "string" &&
				typeof node.status === "string" &&
				typeof node.has_outline === "boolean"
			);
		})
		.map((course) => ({
			...course,
			is_custom: true,
		}));
}

export function mergeProgramCourses(
	overview: BranchOverview,
	presetCourses: BranchCourseNode[],
) {
	// 已经按同一个课名排进路径的，不再当作“未排进路径”重复列一次。
	const planned = new Set(
		Object.values(overview.years).flatMap((year) =>
			year.courses.map((course) => course.course_or_chapter_theme.trim()),
		),
	);
	presetCourses.forEach((preset) => {
		const sem = parseInt(preset.time_arrangement?.semester_scope || "1", 10);
		let yearId: GradeId = "year_1";
		if (sem >= 9) yearId = "year_5";
		else if (sem >= 7) yearId = "year_4";
		else if (sem >= 5) yearId = "year_3";
		else if (sem >= 3) yearId = "year_2";

		// 后端只在有规划课程时才给出大五；班级方案排到第 9 学期时在这里补上。
		if (yearId === "year_5" && !overview.years.year_5) {
			overview.years.year_5 = {
				grade_id: "year_5",
				grade_name: "大五",
				has_courses: false,
				has_outline_content: false,
				is_clickable: false,
				current_course_id: null,
				courses: [],
			};
		}
		const year = overview.years[yearId];
		if (year) {
			const existIdx = year.courses.findIndex(
				(course) => course.course_node_id === preset.course_node_id,
			);
			if (existIdx >= 0) {
				const existingCourse = year.courses[existIdx];
				year.courses[existIdx] = {
					...preset,
					...existingCourse,
					status: existingCourse.status,
					key_points: preset.key_points,
					difficult_points: preset.difficult_points,
					acceptance_criteria: preset.acceptance_criteria,
					is_custom: true,
				};
			} else if (!planned.has(preset.course_or_chapter_theme.trim())) {
				// 只在班级培养方案里：没有大纲来源，不当作可以学习的课。
				year.courses.push({
					...preset,
					status: preset.status === "completed" ? "completed" : "locked",
					program_only: true,
				});
			}
			if (year.courses.length > 0) {
				year.has_courses = true;
				year.is_clickable = true;
			}
		}
	});
}
