import type { ChatMessage, LearningPathResult } from "../types/chat";

/** 网关 ai-gateway/src/chat/outlineRequest.ts 解析的标记。 */
export const COURSE_OUTLINE_MARKER = "[COURSE_OUTLINE_GENERATION]";

/** 请 AI 先出课程草案；规划下一学年时写明是哪一年。 */
export function buildLearningPathGenerationDraft(gradeName?: string): string {
	return `帮我生成${gradeName ? `${gradeName}的` : ""}学习路径，先给我一份课程草案`;
}

/**
 * 生成某一门课的大纲。网关认标记里的 course_node_id，直接进入大纲智能体，不靠模型理解课名；
 * 显示时从标记开始隐藏（userMessageDisplay），所以给学生看的文字要写在标记前面。
 */
export function buildCourseOutlineDraft(
	courseName: string,
	courseNodeId: string,
): string {
	return [
		`帮我生成《${courseName}》的课程大纲`,
		"",
		COURSE_OUTLINE_MARKER,
		`course_node_id: ${courseNodeId}`,
		"[/COURSE_OUTLINE_GENERATION]",
	].join("\n");
}

export function hasLearningOutputInMessages(messages: ChatMessage[]): boolean {
	return messages.some((message) =>
		Boolean(message.learningPath || message.courseKnowledge),
	);
}

export function findLatestLearningPath(
	messages: ChatMessage[],
): LearningPathResult | null {
	for (let index = messages.length - 1; index >= 0; index -= 1) {
		const path = messages[index].learningPath;
		if (path) return path;
	}
	return null;
}
