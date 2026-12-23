import { COURSE_OUTLINE_MARKER } from "../../onboarding/learningPathFlow";

/**
 * 页面按钮发给 AI 的消息里带有机器可读的参数块，显示时从标记开始隐藏。
 * LEAF_RESOURCE_GENERATION 只存在于历史会话，叶茂生成已改走专用接口。
 */
const INTERNAL_BLOCK_MARKERS = [
	"[LEAF_RESOURCE_GENERATION]",
	COURSE_OUTLINE_MARKER,
] as const;

export function toUserFacingMessage(content: string): string {
	let cut = content.length;
	for (const marker of INTERNAL_BLOCK_MARKERS) {
		const index = content.indexOf(marker);
		if (index !== -1 && index < cut) cut = index;
	}
	return content.slice(0, cut).trim();
}
