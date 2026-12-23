/** 组件用 `data-ai-anchor="leaf-section-1.2"` 声明自己可以被看、被送达。 */
export const ANCHOR_ATTRIBUTE = "data-ai-anchor";

export function anchorProps(id: string): { [ANCHOR_ATTRIBUTE]: string } {
	return { [ANCHOR_ATTRIBUTE]: id };
}

/** 按需测量锚点位置；不存在或不可见时返回 null。 */
export function measureAnchor(
	id: string,
	root: ParentNode = document,
): DOMRect | null {
	const escaped =
		typeof CSS !== "undefined" && CSS.escape ? CSS.escape(id) : id;
	const element = root.querySelector(`[${ANCHOR_ATTRIBUTE}="${escaped}"]`);
	if (!element) return null;
	const rect = element.getBoundingClientRect();
	return rect.width === 0 && rect.height === 0 ? null : rect;
}

/** 视线偏移：从角色中心指向锚点中心，长度不超过 `radius`。 */
export function gazeOffset(
	from: Pick<DOMRect, "left" | "top" | "width" | "height">,
	to: Pick<DOMRect, "left" | "top" | "width" | "height"> | null,
	radius: number,
): { x: number; y: number } {
	if (!to) return { x: 0, y: 0 };
	const dx = to.left + to.width / 2 - (from.left + from.width / 2);
	const dy = to.top + to.height / 2 - (from.top + from.height / 2);
	const length = Math.hypot(dx, dy);
	if (length < 1) return { x: 0, y: 0 };
	const scale = Math.min(radius, length) / length;
	return {
		x: Math.round(dx * scale * 10) / 10,
		y: Math.round(dy * scale * 10) / 10,
	};
}
