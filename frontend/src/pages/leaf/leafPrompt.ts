import type { LeafCourse } from "../../types/leaf";

export function buildCourseOutlineGenerationPrompt(course: LeafCourse): string {
	return `帮我生成《${course.course_or_chapter_theme}》的大纲`;
}
