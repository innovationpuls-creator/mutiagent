/**
 * 大纲按钮的结构化动作，与 [LEAF_RESOURCE_GENERATION] 同类：标记后紧跟一行 course_node_id，
 * 结束标记可省略。只认这个写法，不从自然语言里猜课程。
 */
const BLOCK = /\[COURSE_OUTLINE_GENERATION\][ \t]*\r?\n[ \t]*course_node_id:[ \t]*(\S+)[ \t]*(?:\r?\n\s*\[\/COURSE_OUTLINE_GENERATION\])?/;

export function parseOutlineRequest(query: string): string | null {
	return BLOCK.exec(query)?.[1] ?? null;
}

/** 给模型看的学生输入：不带协议标记。 */
export function withoutOutlineMarker(query: string): string {
	return query.replace(BLOCK, "").trim() || "请生成这门课的大纲";
}
