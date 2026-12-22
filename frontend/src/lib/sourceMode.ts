/** 课程内容的来源；与后端 source_mode 一致，没有这个字段的旧数据都是教材课。 */
export type CourseSourceMode = "textbook" | "general";

export function parseSourceMode(value: unknown): CourseSourceMode {
	return value === "general" ? "general" : "textbook";
}

/** 没有合适教材的课程统一这样标注，和正文“来源”一节的写法相同。 */
export const GENERAL_SOURCE_LABEL = "AI 编写，未引用教材";
