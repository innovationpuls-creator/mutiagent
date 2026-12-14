/**
 * 起点登记（设计稿 §7.3）：表面和跨路由的页面从触发它的控件出发。
 *
 * 点击时记下起点矩形；目标挂载时取走（只用一次），超过有效期作废，
 * 这样直接打开链接或刷新页面时不会从一个陈旧的位置飞出来。
 */
export interface OriginRect {
	x: number;
	y: number;
	width: number;
	height: number;
}

interface Captured {
	rect: OriginRect;
	at: number;
}

export const ORIGIN_TTL_MS = 1500;

const captured = new Map<string, Captured>();

export function rectOf(el: Element): OriginRect {
	const r = el.getBoundingClientRect();
	return { x: r.left, y: r.top, width: r.width, height: r.height };
}

/** 记下起点（通常在点击时调用）。 */
export function captureOrigin(
	id: string,
	el: Element,
	now: number = performance.now(),
) {
	captured.set(id, { rect: rectOf(el), at: now });
}

/** 取走起点：有效期内返回矩形并清除，否则返回 null。 */
export function takeOrigin(
	id: string,
	now: number = performance.now(),
): OriginRect | null {
	const hit = captured.get(id);
	captured.delete(id);
	if (!hit || now - hit.at > ORIGIN_TTL_MS) return null;
	return hit.rect;
}

/** 页面上当前的起点控件（关闭后焦点回到它）。 */
export function peekOriginElement(id: string): HTMLElement | null {
	if (typeof document === "undefined") return null;
	return document.querySelector<HTMLElement>(`[data-motion-origin="${id}"]`);
}

/** 只看不取：表面关闭时要飞回起点控件当前的位置。 */
export function peekElementRect(id: string): OriginRect | null {
	const el = peekOriginElement(id);
	return el ? rectOf(el) : null;
}

/**
 * 表面、整页从小控件升起时的最小缩放。再小，起步几帧的相对尺寸变化会超过 8%/帧（MQ-2；
 * M5 实测从 0.2 起步时相邻两帧宽度变了 29%）。“从控件出来”由中心对准起点和飞行路线表达。
 */
export const RISE_MIN_SCALE = 0.7;

/**
 * 从起点到目标的 FLIP 初始姿态：平移让两者中心重合，缩放按宽度比（限制在 [min, 1]）。
 * 只产生 transform，不改布局。
 */
export function flipFrom(
	origin: OriginRect,
	target: OriginRect,
	minScale = RISE_MIN_SCALE,
): { x: number; y: number; scale: number } {
	const ox = origin.x + origin.width / 2;
	const oy = origin.y + origin.height / 2;
	const tx = target.x + target.width / 2;
	const ty = target.y + target.height / 2;
	const raw = target.width > 0 ? origin.width / target.width : 1;
	return {
		x: ox - tx,
		y: oy - ty,
		scale: Math.min(1, Math.max(minScale, raw)),
	};
}

/** 起点控件的属性：`{...originProps("forest-submit")}`，点击时自动记下矩形。 */
export function originProps(id: string) {
	return {
		"data-motion-origin": id,
		onClickCapture: (event: { currentTarget: Element }) =>
			captureOrigin(id, event.currentTarget),
	};
}

export function resetOriginsForTest() {
	captured.clear();
}
