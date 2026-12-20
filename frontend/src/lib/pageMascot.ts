import { useSyncExternalStore } from "react";

/**
 * 每屏一个 AI 角色（文档 16「混合稿系统规则」）：页面里放了作为 AI 入口的角色时，
 * 它在视口里的那段时间，右下角的全局 AI 小部件把自己的角色藏起来，点页面角色打开同一个对话。
 *
 * 在 IntersectionObserver 回调中确认页面角色可点击，再让全局入口让位。
 */
interface Entry {
	el: HTMLElement;
	visible?: boolean;
}

const entries = new Set<Entry>();
const listeners = new Set<() => void>();
let current: HTMLElement | null = null;

function publish() {
	let next: HTMLElement | null = null;
	for (const entry of entries)
		if (entry.visible) {
			next = entry.el;
			break;
		}
	if (next === current) return;
	current = next;
	for (const listener of listeners) listener();
}

function isClickable(
	el: HTMLElement,
	record: IntersectionObserverEntry,
): boolean {
	const { x, y, width, height } = record.intersectionRect;
	if (!record.isIntersecting || width <= 0 || height <= 0) return false;
	if (el.matches(":disabled") || el.closest("[inert]")) return false;
	const hit = el.ownerDocument.elementFromPoint?.(
		x + width / 2,
		y + height / 2,
	);
	return Boolean(hit && el.contains(hit));
}

/** 登记一个页面角色；返回注销函数（组件卸载时调用）。 */
export function registerPageMascot(el: HTMLElement): () => void {
	const entry: Entry = { el };
	entries.add(entry);
	const observer =
		typeof IntersectionObserver === "undefined"
			? null
			: new IntersectionObserver(
					(records) => {
						const last = records.at(-1);
						if (!last) return;
						entry.visible = isClickable(el, last);
						publish();
					},
					{ threshold: [0, 0.25, 0.5, 0.75, 1] },
				);
	observer?.observe(el);
	return () => {
		observer?.disconnect();
		entries.delete(entry);
		publish();
	};
}

/** 指定角色最近一次观察结果，尚未收到结果时为 undefined。 */
export function pageMascotVisibility(el: HTMLElement): boolean | undefined {
	for (const entry of entries) {
		if (entry.el === el) return entry.visible;
	}
}

/** 现在看得见的页面角色；没有时为 null。 */
export function visiblePageMascot(): HTMLElement | null {
	return current;
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function useVisiblePageMascot(): HTMLElement | null {
	return useSyncExternalStore(subscribe, visiblePageMascot, () => null);
}
