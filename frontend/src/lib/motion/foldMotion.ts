/**
 * 展开收起（docs/ui-design/12 §7.6），全站只有这一套：原生 <details> 由 installFold 接管，
 * 条件渲染的内容用 <Fold>。
 *
 * 点下去布局立刻变到最终的样子，周围被挤开的元素从原来的位置平滑滑过去（FLIP，只动
 * translate）；内容自己淡入或淡出。收起时内容先脱离占位再淡掉，所以下面的内容不会先等它
 * 淡完再跳。展开途中内容的宽度从头到尾不变。中途再点，从此刻的位置接着走。
 */
import { motionTokens } from "../../styles/motion-tokens";
import { getMotionTier } from "./environment";
import { suspendInteraction } from "./exitInteraction";

/** 折叠的内容：能标记“不占高度”，能播不透明度。 */
export interface FoldTarget {
	/** 内容所在的容器（标记写在它上面）。 */
	box: HTMLElement;
	/** 从谁开始往外找被挤开的邻居：通常是整个折叠块。 */
	anchor: HTMLElement;
	/** 内容写在伪元素里（<details> 的 ::details-content）。 */
	pseudoElement?: string;
}

/** 一次最多带动这么多个元素：再多的在视口外或看不过来，直接到位。 */
const MAX_NEIGHBOURS = 12;
const OPEN = motionTokens.routeStudent;
const CLOSE = motionTokens.fast;
/** 内容比邻居先走完：收起时先淡掉、展开时等邻居让开，两边的字不叠在一起。 */
const FADE_OUT_MS = 70;
const FADE_IN_WAIT = 0.25;
const FADE_IN_SHARE = 0.45;
const DROP_PX = 8;

const easing = (t: { ease: readonly number[] }) =>
	`cubic-bezier(${t.ease.join(",")})`;
const ms = (t: { duration: number }) => t.duration * 1000;

/** 每个折叠块正在进行的动画：再点一次时先停掉。 */
const running = new WeakMap<HTMLElement, () => void>();
/** 每个元素正在进行的让位：连着点不同的折叠块时接着走。 */
const sliding = new WeakMap<Element, Animation>();

/** 旧浏览器不认识 ::details-content：占位标记不起作用，播动画还会抛错，直接开合。 */
const canFold = ({ pseudoElement }: FoldTarget) =>
	typeof Element.prototype.animate === "function" &&
	getMotionTier() !== "minimal" &&
	(!pseudoElement ||
		(typeof CSS !== "undefined" && CSS.supports(`selector(${pseudoElement})`)));

/** 播一段动画；浏览器不接受时返回 null，由调用方直接到位，开合不能停在半路。 */
function play(
	el: Element,
	frames: Keyframe[],
	timing: KeyframeAnimationOptions,
): Animation | null {
	try {
		return el.animate(frames, timing);
	} catch {
		return null;
	}
}

/** 折叠块外面、同一页里可能被挤开的元素。 */
function neighboursOf(anchor: HTMLElement): HTMLElement[] {
	const found: HTMLElement[] = [];
	for (
		let node: HTMLElement | null = anchor;
		node && node !== document.body && !node.matches("main, [role='dialog']");
		node = node.parentElement
	)
		for (const sibling of node.parentElement?.children ?? [])
			if (sibling !== node && sibling instanceof HTMLElement)
				found.push(sibling);
	return found;
}

const near = (r: DOMRect) =>
	r.width > 0 && r.bottom > -r.height && r.top < window.innerHeight + r.height;

/** 改布局，邻居从原来的位置滑到新位置；返回让位的有几个。 */
function yieldSpace(
	anchor: HTMLElement,
	timing: { duration: number; ease: readonly number[] },
	change: () => void,
): number {
	const before = neighboursOf(anchor).map(
		(el) => [el, el.getBoundingClientRect()] as const,
	);
	for (const [el] of before) sliding.get(el)?.cancel();
	change();
	const moved = before
		.map(([el, was]) => ({ el, was, now: el.getBoundingClientRect() }))
		.filter(
			({ was, now }) =>
				Math.hypot(was.x - now.x, was.y - now.y) > 0.5 &&
				(near(was) || near(now)),
		)
		.slice(0, MAX_NEIGHBOURS);
	for (const { el, was, now } of moved) {
		const slide = play(
			el,
			[
				{ translate: `${was.x - now.x}px ${was.y - now.y}px` },
				{ translate: "0 0" },
			],
			{ duration: ms(timing), easing: easing(timing) },
		);
		if (slide) sliding.set(el, slide);
	}
	return moved.length;
}

const opacityOf = ({ box, pseudoElement }: FoldTarget) =>
	Number(getComputedStyle(box, pseudoElement).opacity) || 0;

function vanish(target: FoldTarget) {
	return play(target.box, [{ opacity: opacityOf(target) }, { opacity: 0 }], {
		duration: FADE_OUT_MS,
		fill: "forwards",
		pseudoElement: target.pseudoElement,
	});
}

/** 淡入，同时从上方落下一点：内容是从按钮底下出来的。 */
function appear(target: FoldTarget, from: number, wait: number): Animation[] {
	const timing = { duration: ms(OPEN), easing: easing(OPEN) };
	const shown = play(
		target.box,
		[
			{ opacity: from, offset: 0 },
			{ opacity: from, offset: wait },
			{ opacity: 1, offset: wait + FADE_IN_SHARE },
			{ opacity: 1, offset: 1 },
		],
		{ duration: ms(OPEN), pseudoElement: target.pseudoElement },
	);
	const drops = [...target.box.children]
		.filter((el) => el.tagName !== "SUMMARY")
		.slice(0, MAX_NEIGHBOURS)
		.map((el) =>
			play(
				el,
				[{ translate: `0 ${-DROP_PX}px` }, { translate: "0 0" }],
				timing,
			),
		);
	return [shown, ...drops].filter((a) => a !== null);
}

/** 内容刚挂上（或刚取消收起）：让出空间并淡入。 */
export function unfold(target: FoldTarget, show: () => void = () => undefined) {
	const { box, anchor } = target;
	const from = box.dataset.folding === undefined ? 0 : opacityOf(target);
	if (!canFold(target)) {
		running.get(box)?.();
		delete box.dataset.folding;
		show();
		return;
	}
	// 先摆回“没有占位”的样子量一遍邻居，再放开。
	box.dataset.folding = "";
	const moved = yieldSpace(anchor, OPEN, () => {
		running.get(box)?.();
		show();
		delete box.dataset.folding;
	});
	const playing = appear(target, from, moved > 0 ? FADE_IN_WAIT : 0);
	running.set(box, () => {
		for (const animation of playing) animation.cancel();
	});
}

/**
 * 收起：立刻不占位，淡掉以后才真正隐藏（hide）。
 * “不占位”的标记留着不撤：React 过一会儿才把内容移除，先撤会让它占回高度、跳一帧。
 */
export function foldAway(target: FoldTarget, hide: () => void) {
	const { box, anchor } = target;
	if (!canFold(target)) {
		running.get(box)?.();
		hide();
		return;
	}
	yieldSpace(anchor, CLOSE, () => {
		box.dataset.folding = "";
	});
	const leaving = vanish(target);
	running.get(box)?.();
	if (!leaving) {
		hide();
		return;
	}
	let stopped = false;
	running.set(box, () => {
		stopped = true;
		leaving.cancel();
	});
	// 被别处取消也要收完，否则内容一直停用着。
	const finish = () => {
		if (!stopped) hide();
	};
	void leaving.finished.then(finish, finish);
}

const detailsTarget = (details: HTMLDetailsElement): FoldTarget => ({
	box: details,
	anchor: details,
	pseudoElement: "::details-content",
});

/** 正在收起的 <details> 怎样恢复操作：再点开时用。 */
const suspended = new WeakMap<
	HTMLDetailsElement,
	(restoreFocus: boolean) => void
>();

/** 收起一开始键盘就进不去内容；摘要还要能点，所以只停用摘要以外的部分。 */
function suspendDetails(details: HTMLDetailsElement) {
	const summary = details.querySelector<HTMLElement>(":scope > summary");
	const resume = [...details.children]
		.filter((el): el is HTMLElement => el instanceof HTMLElement)
		.filter((el) => el !== summary)
		.map((el) => suspendInteraction(el, summary));
	suspended.set(details, (restoreFocus) => {
		suspended.delete(details);
		for (const undo of resume) undo(restoreFocus);
	});
}

/** 开合一个 <details>；收起途中再点会接着展开。 */
export function toggleDetails(details: HTMLDetailsElement) {
	const target = detailsTarget(details);
	const closing = details.dataset.folding !== undefined;
	if (details.open && !closing) {
		suspendDetails(details);
		foldAway(target, () => {
			details.open = false;
			// 已经收起：焦点留在摘要上，不送回看不见的内容里。
			suspended.get(details)?.(false);
			delete details.dataset.folding;
			running.get(details)?.();
		});
	} else {
		suspended.get(details)?.(true);
		unfold(target, () => {
			details.open = true;
		});
	}
}

/** 接管所有 <details>（只调一次）：新写的 <details> 不用做任何事。 */
export function installFold(): () => void {
	if (typeof document === "undefined") return () => undefined;
	const onClick = (event: MouseEvent) => {
		if (event.defaultPrevented || !(event.target instanceof Element)) return;
		const summary = event.target.closest("summary");
		const details = summary?.parentElement;
		if (!summary || !(details instanceof HTMLDetailsElement)) return;
		// 摘要里另有链接或按钮：点的是它们。
		const inner = event.target.closest("a, button, input, select, textarea");
		if (inner && summary.contains(inner)) return;
		event.preventDefault();
		toggleDetails(details);
	};
	document.addEventListener("click", onClick);
	return () => document.removeEventListener("click", onClick);
}
