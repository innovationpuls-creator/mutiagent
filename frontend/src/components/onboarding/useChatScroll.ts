import { useEffect, useRef } from "react";

/** 学生的消息停在对话区顶部时，上方留一点空。 */
const TOP_GAP = 12;

/**
 * - turn：跟着最近一轮，直到学生的消息到达顶部为止；
 * - bottom：学生自己滚回了最底部，跟着最新内容；
 * - free：学生在翻看，不动。
 */
type Mode = "turn" | "bottom" | "free";

/** 学生最近一条消息停在顶部时的滚动位置；内容还不够长就是最底部。 */
function turnPosition(el: HTMLElement): number {
	const bottom = el.scrollHeight - el.clientHeight;
	const turns = el.querySelectorAll<HTMLElement>("[data-user-message]");
	const latest = turns[turns.length - 1];
	if (!latest) return bottom;
	// 用布局坐标：对话框打开时有缩放动画，途中量到的屏幕坐标是缩过的。
	return Math.max(0, Math.min(bottom, latest.offsetTop - TOP_GAP));
}

/**
 * 对话的滚动位置。学生发出消息后，过程和回复都看得见，长回复从开头读起；
 * 学生自己滚动后不再跟随。打开已有会话、收起后再展开时停在最近一轮。
 *
 * `el` 是对话区元素本身（不是 ref）：对话收起时它不存在，展开后要重新接上。
 */
export function useChatScroll(
	el: HTMLDivElement | null,
	lastUserMessageId: string | null,
	hasMessages: boolean,
) {
	const mode = useRef<Mode>("turn");

	// 写在观察内容变化之前：新消息渲染出来时，已经切回跟随。
	useEffect(() => {
		if (!lastUserMessageId || !el) return;
		mode.current = "turn";
		el.scrollTop = turnPosition(el);
	}, [el, lastUserMessageId]);

	useEffect(() => {
		if (!el || !hasMessages) return;

		const follow = () => {
			if (mode.current === "turn") el.scrollTop = turnPosition(el);
			if (mode.current === "bottom") el.scrollTop = el.scrollHeight;
		};
		const atBottom = () => el.scrollHeight - el.scrollTop - el.clientHeight < 2;
		// 只认学生自己的操作；内容增长和上面的赋值也会触发 scroll，不能据此判断。
		const leave = () => {
			mode.current = "free";
		};
		const onWheel = (event: WheelEvent) => {
			if (event.deltaY < 0 || !atBottom()) leave();
		};
		const onKey = (event: KeyboardEvent) => {
			if (/^(Page|Arrow|Home|End)/.test(event.key)) leave();
		};
		const onScroll = () => {
			if (mode.current === "free" && atBottom()) mode.current = "bottom";
		};

		const resize =
			typeof ResizeObserver === "undefined" ? null : new ResizeObserver(follow);
		const observeAll = () => {
			for (const child of el.children) resize?.observe(child);
		};
		const mutations = new MutationObserver(() => {
			observeAll();
			follow();
		});
		mutations.observe(el, { childList: true });
		resize?.observe(el);
		observeAll();
		follow();
		el.addEventListener("wheel", onWheel, { passive: true });
		el.addEventListener("touchmove", leave, { passive: true });
		el.addEventListener("pointerdown", leave);
		el.addEventListener("keydown", onKey);
		el.addEventListener("scroll", onScroll, { passive: true });
		return () => {
			resize?.disconnect();
			mutations.disconnect();
			el.removeEventListener("wheel", onWheel);
			el.removeEventListener("touchmove", leave);
			el.removeEventListener("pointerdown", leave);
			el.removeEventListener("keydown", onKey);
			el.removeEventListener("scroll", onScroll);
		};
	}, [el, hasMessages]);
}
