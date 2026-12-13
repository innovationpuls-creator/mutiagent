/**
 * 旧版本由页面按钮发给 AI 的消息里带有机器可读的参数块（如 [LEAF_RESOURCE_GENERATION]）。
 * 叶茂生成已改走专用接口，但历史会话里仍有这些消息，显示时继续隐藏参数块。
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
