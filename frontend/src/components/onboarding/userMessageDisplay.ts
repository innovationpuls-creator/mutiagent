/**
 * 页面按钮发给 AI 的消息里带有机器可读的参数块（如 [LEAF_RESOURCE_GENERATION]）。
 * 这些内容必须原样发给后端，但学生不应该在聊天气泡里看到。
 */
const INTERNAL_BLOCK_MARKERS = ["[LEAF_RESOURCE_GENERATION]"] as const;

export function toUserFacingMessage(content: string): string {
	let cut = content.length;
	for (const marker of INTERNAL_BLOCK_MARKERS) {
		const index = content.indexOf(marker);
		if (index !== -1 && index < cut) cut = index;
	}
	return content.slice(0, cut).trim();
}
