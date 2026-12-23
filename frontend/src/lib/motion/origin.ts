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

/**
 * 页面回到原大小后元素的位置。表面打开时页面层略缩，关闭时两者一起回去，
 * 按缩着的位置算终点会差几像素。
 */
export function settledRectOf(el: HTMLElement): OriginRect {
	const now = rectOf(el);
	const stage = el.closest<HTMLElement>("[data-page-stage]");
	if (!stage?.offsetWidth) return now;
	const s = rectOf(stage);
	const k = s.width / stage.offsetWidth;
	if (!k || k === 1) return now;
	const cx = s.x + s.width / 2;
	const cy = s.y + s.height / 2;
	return {
		x: cx + (now.x - cx) / k,
		y: cy + (now.y - cy) / k,
		width: now.width / k,
		height: now.height / k,
	};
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
