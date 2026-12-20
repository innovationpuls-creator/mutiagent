import { useSyncExternalStore } from "react";

/**
 * 每屏一个 AI 角色（文档 16「混合稿系统规则」）：页面里放了作为 AI 入口的角色时，
 * 它在视口里的那段时间，右下角的全局 AI 小部件把自己的角色藏起来，点页面角色打开同一个对话。
 *
 * 这里只记“现在有没有一个看得见的页面角色、是哪一个”。可见性用 IntersectionObserver 量，
 * 不在滚动时读布局。没有 IntersectionObserver 的环境（测试）一律当作看得见。
 */
interface Entry {
	el: HTMLElement;
	visible: boolean;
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

/** 登记时先量一次，避免第一帧右下角的角色闪一下再藏起来（或反过来）。 */
function initiallyVisible(el: HTMLElement): boolean {
	if (typeof IntersectionObserver === "undefined") return true;
	const box = el.getBoundingClientRect();
	return (
		box.width > 0 &&
		box.bottom > 0 &&
		box.top < window.innerHeight &&
		box.right > 0 &&
		box.left < window.innerWidth
	);
}

/** 登记一个页面角色；返回注销函数（组件卸载时调用）。 */
export function registerPageMascot(el: HTMLElement): () => void {
	const entry: Entry = { el, visible: initiallyVisible(el) };
	entries.add(entry);
	const observer =
		typeof IntersectionObserver === "undefined"
			? null
			: new IntersectionObserver((records) => {
					const last = records.at(-1);
					if (!last) return;
					entry.visible = last.isIntersecting;
					publish();
				});
	observer?.observe(el);
	publish();
	return () => {
		observer?.disconnect();
		entries.delete(entry);
		publish();
	};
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
