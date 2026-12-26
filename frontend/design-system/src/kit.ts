/**
 * 动词之外还缺的几件事：整页翻过去、列表增删换位、同一处换字、滚动到才出现、幻灯片换页、成组退场。
 * 时长和曲线都取自弹簧令牌；只动 transform 和 opacity；减少动效时直接到位或只淡入淡出。
 */
import { getMotionTier, motionBudget } from "../../src/lib/motion";
import { withEnterDelay } from "../../src/lib/motion/stage";
import { play } from "./play";

const token = (name: string) =>
	getComputedStyle(document.documentElement).getPropertyValue(name).trim();
/** 弹簧和它的时长成对取。 */
const spring = (name: string): KeyframeAnimationOptions => ({
	duration: Number.parseFloat(token(`--spring-${name}-duration`)) || 200,
	easing: token(`--spring-${name}`) || "ease-out",
});
const still = () => getMotionTier() === "minimal";
const FADE = { duration: 120, easing: "linear" } as const;
const ended = (a: Animation) =>
	a.finished.then(
		() => true,
		() => false,
	);

/** 有限的动画直接到终点；占位呼吸这类循环的不动。 */
const settle = (root: Element) => {
	for (const a of root.getAnimations({ subtree: true }))
		if (a.effect?.getComputedTiming().endTime !== Infinity) a.finish();
};

/** 一张不能操作的照片，钉在原来的位置上。 */
function photo(el: HTMLElement, r = el.getBoundingClientRect()) {
	const copy = el.cloneNode(true) as HTMLElement;
	for (const n of [copy, ...copy.querySelectorAll("[id],[name]")]) {
		// 渐变、箭头、裁剪靠 id 引用：图里的 id 留着，否则原页一卸下就没了颜色。
		if (!n.closest("svg")) n.removeAttribute("id");
		n.removeAttribute("name");
	}
	copy.inert = true;
	copy.setAttribute("aria-hidden", "true");
	Object.assign(copy.style, {
		position: "fixed",
		insetBlockStart: `${r.top}px`,
		insetInlineStart: `${r.left}px`,
		inlineSize: `${r.width}px`,
		blockSize: `${r.height}px`,
		margin: "0",
		animation: "none",
		transition: "none",
		pointerEvents: "none",
		minInlineSize: "0",
		maxInlineSize: "none",
		minBlockSize: "0",
		maxBlockSize: "none",
	});
	return copy;
}

/** 克隆不带滚动位置和画布内容：照片接进页面后补上。 */
function keepState(from: HTMLElement, copy: HTMLElement) {
	const to = copy.querySelectorAll("*");
	from.querySelectorAll("*").forEach((el, i) => {
		const twin = to[i];
		if (el.scrollTop || el.scrollLeft)
			twin.scrollTo({
				top: el.scrollTop,
				left: el.scrollLeft,
				behavior: "instant",
			});
		if (el instanceof HTMLCanvasElement && el.width && el.height)
			(twin as HTMLCanvasElement).getContext("2d")?.drawImage(el, 0, 0);
	});
}

/**
 * 照片放在原来的父元素里：字号、颜色、边线、缩放、层级都和原处一样。
 * 先放在左上角量一次，再挪到 `r`；父元素有缩放时按比例换算。
 */
function ghostIn(host: Element, el: HTMLElement, r: DOMRect, inline = false) {
	const ghost = photo(el, r);
	ghost.dataset.ghost = "";
	Object.assign(ghost.style, {
		position: "absolute",
		insetBlockStart: "0",
		insetInlineStart: "0",
		transform: "none",
		translate: "none",
		opacity: "1",
	});
	// 换字时夹在两个兄弟之间：不顶掉别人的 :first-child 和 :last-child。
	if (el.parentElement !== host) host.append(ghost);
	else if (el.nextElementSibling) el.after(ghost);
	else el.before(ghost);
	settle(ghost);
	const at = ghost.getBoundingClientRect();
	const k = at.width / r.width || 1;
	Object.assign(ghost.style, {
		insetBlockStart: `${(r.top - at.top) / k}px`,
		insetInlineStart: `${(r.left - at.left) / k}px`,
		inlineSize: `${r.width / k}px`,
		blockSize: `${r.height / k}px`,
	});
	// 行内文字变成块以后，行高要正好等于它自己的高，字才不会上下跳。
	if (inline)
		Object.assign(ghost.style, {
			lineHeight: `${r.height / k}px`,
			whiteSpace: "nowrap",
		});
	// 表格的行离开表格布局后列宽会丢：照表头的列宽摆。
	if (ghost instanceof HTMLTableRowElement) {
		const like = host.closest("table")?.rows[0];
		ghost.style.display = "flex";
		[...ghost.cells].forEach((cell, i) => {
			const w = like?.cells[i]?.getBoundingClientRect().width;
			if (w) cell.style.flex = `0 0 ${w / k}px`;
		});
	}
	return ghost;
}
/** 祖先的缩放：屏幕上 1px 等于元素自己的几 px。 */
const zoomOf = (el: HTMLElement) =>
	el.offsetWidth ? el.getBoundingClientRect().width / el.offsetWidth : 1;

/** 正在翻的那一页立即翻完。 */
let endTurn: () => void = () => undefined;

/** 翻页：旧页以左边为轴翻过去，新页本来就在下面。`swap` 里同步换好内容。 */
export async function turnPage(stage: HTMLElement, swap: () => void) {
	const release = still() ? null : motionBudget.acquireMajor("turn");
	if (!release || getMotionTier() === "lite") {
		release?.();
		swap();
		await ended(stage.animate([{ opacity: 0 }, { opacity: 1 }], FADE));
		return;
	}
	const { innerWidth: w, innerHeight: h } = window;
	const leaf = document.createElement("div");
	leaf.className = "ot-leaf";
	const fold = document.createElement("div");
	fold.className = "ot-leaf-fold";
	leaf.append(photo(stage), fold);
	const shade = document.createElement("div");
	shade.className = "ot-leaf-shade";
	// 透视放在外层：写进 transform 里 Safari 会丢掉近大远小。
	const view = document.createElement("div");
	view.className = "ot-leaf-view";
	view.append(shade, leaf);
	document.body.append(view);
	// fixed 的照片放进有 transform 的层里，以这一层为准：它正好铺满窗口，坐标不变。
	leaf.style.inlineSize = `${w}px`;
	leaf.style.blockSize = `${h}px`;
	keepState(stage, leaf.firstElementChild as HTMLElement);
	// 复制出来的元素会把进场动画从头播一遍：照片要停在翻页前的样子。
	settle(leaf);
	try {
		withEnterDelay(480, swap);
	} catch (error) {
		view.remove();
		release();
		throw error;
	}
	const timing = {
		duration: Number.parseFloat(token("--duration-turn")) || 820,
		easing: token("--ease-turn") || "cubic-bezier(0.5, 0, 0.25, 1)",
		fill: "forwards" as const,
	};
	const at = (deg: number) => `rotateY(${deg}deg)`;
	const turning = leaf.animate(
		[{ transform: at(0) }, { transform: at(-92) }],
		timing,
	);
	fold.animate([{ opacity: 0 }, { opacity: 1 }], timing);
	shade.animate(
		[{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }],
		timing,
	);
	const end = () => {
		if (!view.isConnected) return;
		view.remove();
		turning.cancel();
		release();
	};
	endTurn = end;
	await ended(turning);
	end();
}

const moving = new WeakMap<Element, Animation>();

/**
 * `el` 周围会跟着它动的东西：排在后面的会被顶开；页面变短、滚动位置被浏览器往回收时，
 * 前面的也会动。逐层往外找，页头页脚也算，到整页或对话框为止。
 */
function around(el: HTMLElement): HTMLElement[] {
	const [before, after]: HTMLElement[][] = [[], []];
	for (
		let node: Element | null = el;
		node && !node.matches("body, [role='dialog']");
		node = node.parentElement
	) {
		for (let n = node.nextElementSibling; n; n = n.nextElementSibling)
			if (n instanceof HTMLElement) after.push(n);
		for (let n = node.previousElementSibling; n; n = n.previousElementSibling)
			if (n instanceof HTMLElement) before.push(n);
	}
	return [...before.slice(0, 8), ...after.slice(0, 8)];
}

/**
 * 列表增、删、换位：`change` 里同步改好 DOM（React 用 flushSync）。
 * 留下的从原位滑到新位，新来的显现，走掉的原地淡出、不占位；列表前后的内容一起跟上。
 * 连着改也从此刻的位置接着走。
 */
export function flipList(list: HTMLElement, change: () => void) {
	const rows = () =>
		[...list.children].filter(
			(el): el is HTMLElement =>
				el instanceof HTMLElement && el.dataset.ghost === undefined,
		);
	const seen = new Map(rows().map((el) => [el, getComputedStyle(el).opacity]));
	const before = new Map(
		rows().map((el) => [el, el.getBoundingClientRect()] as const),
	);
	const beside = new Map(
		around(list).map((el) => [el, el.getBoundingClientRect()] as const),
	);
	const place = list.getBoundingClientRect();
	for (const el of [list, ...before.keys(), ...beside.keys()])
		moving.get(el)?.cancel();
	change();
	if (still()) return;
	let budget = getMotionTier() === "lite" ? 6 : 12;
	/** 有东西要走：它先让开，别的再补上，两行字不叠在一起。 */
	const gap = [...before.keys()].every((el) => el.isConnected) ? 0 : 80;
	const zoom = zoomOf(list);
	const slide = (el: HTMLElement, was: DOMRect) => {
		const now = el.getBoundingClientRect();
		const [x, y] = [(was.x - now.x) / zoom, (was.y - now.y) / zoom];
		if (Math.hypot(x, y) < 0.5) return false;
		moving.set(
			el,
			el.animate([{ translate: `${x}px ${y}px` }, { translate: "0 0" }], {
				...spring("settle"),
				delay: gap,
				fill: "backwards",
			}),
		);
		return true;
	};
	// 列表自己先归位：行和照片都在它里面，量到的是归位以后还差多少。
	slide(list, place);
	for (const [el, was] of before) {
		if (el.isConnected) continue;
		const ghost = ghostIn(list, el, was);
		void ended(
			ghost.animate([{ opacity: seen.get(el) }, { opacity: 0 }], {
				duration: 90,
				fill: "forwards",
			}),
		).then(() => ghost.remove());
	}
	let fresh = 0;
	for (const [el, was] of beside) if (el.isConnected) slide(el, was);
	for (const el of rows()) {
		const was = before.get(el);
		if (!was) {
			void play(el, "reveal", {
				delay: 0.06 + gap / 1000 + Math.min(fresh++ * 0.045, 0.24),
			});
			continue;
		}
		if (budget > 0 && slide(el, was)) budget--;
	}
}

/**
 * 同一块地方换内容，高矮不一样：高度走过去，下面的东西跟着走，不一下子跳开。
 * `find` 返回那块地方（换完可以是另一个元素），`change` 里同步换好。
 * 换完要回到页面顶上，就把整页的元素写在 `page` 里：整页从眼前的位置滑上去。
 */
export function easeHeight(
	find: () => HTMLElement | null | undefined,
	change: () => void,
	{ page }: { page?: HTMLElement | null } = {},
) {
	const old = find();
	// 上一次还没走完：从此刻的样子接着走，新的高度要停下来才量得准。
	const was = old?.getBoundingClientRect().height ?? 0;
	const y = scrollY;
	const top = page?.getBoundingClientRect().top ?? 0;
	if (old) moving.get(old)?.cancel();
	if (page) moving.get(page)?.cancel();
	change();
	const el = find();
	const zoom = el ? zoomOf(el) : 1;
	const now = el?.getBoundingClientRect().height ?? 0;
	if (el && !still() && was && Math.abs(now - was) >= 1) {
		const size = (h: number) => ({
			blockSize: `${h / zoom}px`,
			minBlockSize: "0px",
		});
		moving.set(el, el.animate([size(was), size(now)], spring("settle")));
	}
	// 量新高度的那一下页面变短了，Safari 会当场把滚动位置往回收：放回原处，跟着高度慢慢走。
	const to = page ? 0 : y;
	if (scrollY !== to) scrollTo({ top: to, behavior: "instant" });
	if (!page || still()) return;
	// 不用平滑滚动：页面同时在变矮，滚动会半路停住。
	const by = top - page.getBoundingClientRect().top;
	if (Math.abs(by) < 1) return;
	moving.set(
		page,
		page.animate(
			[{ translate: `0 ${by}px` }, { translate: "0 0" }],
			spring("settle"),
		),
	);
}

const swapping = new WeakMap<Element, () => void>();

/** 同一处换一个词（状态、按钮文字、环心的数）：旧的上移淡出，新的从下面补上。连着换从此刻的深浅接着走。 */
export function swapText(el: HTMLElement, next: string) {
	if (el.textContent === next) return;
	if (still()) {
		el.textContent = next;
		return;
	}
	const { opacity } = getComputedStyle(el);
	const was = el.getBoundingClientRect();
	swapping.get(el)?.();
	const inline = getComputedStyle(el).display === "inline";
	const own = el.style.display;
	const ghost = ghostIn(el.parentElement ?? document.body, el, was, inline);
	// 行内元素不吃位移：动的时候临时变成块，停下来还原，长句子照常折行。
	if (inline) el.style.display = "inline-block";
	el.textContent = next;
	void ended(
		ghost.animate(
			[{ opacity }, { opacity: 0, translate: "0 -6px" }],
			spring("leave"),
		),
	).then(() => ghost.remove());
	const coming = el.animate([{ opacity: 0, translate: "0 6px" }, {}], {
		...spring("settle"),
		delay: 40,
		fill: "backwards",
	});
	const stop = () => {
		if (swapping.get(el) !== stop) return;
		swapping.delete(el);
		coming.cancel();
		if (inline) el.style.display = own;
	};
	swapping.set(el, stop);
	void ended(coming).then(stop);
}

/** 长页面：首屏外的块滚到才显现，只播一次；打印和没有脚本时本来就完整。返回停止函数。 */
export function revealOnView(els: Iterable<HTMLElement>) {
	const waiting = new Set(
		still()
			? []
			: [...els].filter((el) => el.getBoundingClientRect().top >= innerHeight),
	);
	for (const el of waiting) el.style.opacity = "0";
	const show = (el: HTMLElement, animate: boolean, delay = 0) => {
		if (!waiting.delete(el)) return;
		seen.unobserve(el);
		if (animate) void play(el, "reveal", { delay });
		else el.style.opacity = "";
	};
	const seen = new IntersectionObserver(
		(entries) => {
			let i = 0;
			for (const { target, isIntersecting, boundingClientRect: r } of entries) {
				const el = target as HTMLElement;
				// 一下滚过去的直接就位，不在视口外空播。
				if (r.bottom < 0) show(el, false);
				else if (isIntersecting) show(el, true, Math.min(i++ * 0.045, 0.24));
			}
		},
		{ rootMargin: "0px 0px -8% 0px" },
	);
	for (const el of waiting) seen.observe(el);
	// 已经滚到底：最下面那一条里的块再也滚不进触发线，直接显现。
	// 页内的滚动区也算；一下跳过去、没进过画面的直接就位。
	const atEnd = ({ target }: Event) => {
		const box = target instanceof Element ? target : document.documentElement;
		const end = box.scrollTop + box.clientHeight >= box.scrollHeight - 2;
		let i = 0;
		for (const el of [...waiting]) {
			const { top, bottom } = el.getBoundingClientRect();
			if (bottom < 0) show(el, false);
			else if (end && top < innerHeight)
				show(el, true, Math.min(i++ * 0.045, 0.24));
		}
	};
	const watch = { passive: true, capture: true };
	addEventListener("scroll", atEnd, watch);
	const stop = () => {
		removeEventListener("scroll", atEnd, watch);
		for (const el of [...waiting]) show(el, false);
		seen.disconnect();
	};
	addEventListener("beforeprint", stop, { once: true });
	return stop;
}

/** 成组退场：倒着走，每个早 20ms，最多 60ms；播完由调用方移除。 */
export const leaveAll = (els: Iterable<HTMLElement>) =>
	Promise.all(
		[...els]
			.reverse()
			.map((el, i) =>
				play(el, "reveal", { phase: "exit", delay: Math.min(i * 0.02, 0.06) }),
			),
	);

/**
 * 沿着弧线走到第 `at` 站（0 到 20），不抄近道。给 `.field-walker` 用。
 * 每一小步的位置直接从样式量出来：换一种弧线，不用改这里。
 */
export async function moveAlong(
	el: HTMLElement,
	at: number,
	{ onNear }: { onNear?: () => void } = {},
) {
	let told = false;
	const near = () => {
		if (!told) onNear?.();
		told = true;
	};
	// 从 data-at 读出来的是文字，先换成数。
	const to = Math.min(20, Math.max(0, Math.round(Number(at))));
	if (Number.isNaN(to)) return;
	const now = new DOMMatrixReadOnly(getComputedStyle(el).transform);
	const start = [el.offsetLeft + now.e, el.offsetTop + now.f];
	for (const a of el.getAnimations()) a.cancel();
	const placed = el.dataset.at !== undefined;
	const all = Array.from({ length: 21 }, (_, i) => {
		el.dataset.at = String(i);
		return [el.offsetLeft, el.offsetTop];
	});
	el.dataset.at = String(to);
	if (!placed) return near();
	// 还在走的时候又换了目的地：从眼前最近的一站接着走，不离开弧线。
	const far = all.map(([x, y]) => Math.hypot(x - start[0], y - start[1]));
	const from = far.indexOf(Math.min(...far));
	if (from === to && far[to] < 1) return near();
	const step = Math.sign(to - from) || 1;
	const spots = [start];
	for (let i = from + step; step * (to - i) >= 0; i += step) spots.push(all[i]);
	if (spots.length === 1) spots.push(all[to]);
	if (still()) {
		near();
		await ended(el.animate([{ opacity: 0 }, {}], FADE));
		return;
	}
	const [x, y] = all[to];
	const walk = el.animate(
		spots.map(([a, b]) => ({ transform: `translate(${a - x}px, ${b - y}px)` })),
		{ ...spring("grow"), duration: 420 + 60 * spots.length },
	);
	// 快到了：站名这时让开，不等角色压上去。
	const look = () => {
		if (told || walk.playState !== "running") return;
		const { e, f } = new DOMMatrixReadOnly(getComputedStyle(el).transform);
		if (Math.hypot(e, f) < el.offsetWidth * 2.4) near();
		else requestAnimationFrame(look);
	};
	if (onNear) requestAnimationFrame(look);
	// 走到一半窗口变了大小：路线已经不对，直接到位。
	const wired = new AbortController();
	addEventListener("resize", () => walk.finish(), { signal: wired.signal });
	// 又换了目的地：那一站已经不去了，不再叫它让开。
	if (await ended(walk)) near();
	wired.abort();
}

/**
 * 幻灯片：`<section>` 是一页，页里 `data-step` 的块按一次出一个；`data-chapter` 的页用翻页，其余页换内容。
 * 往回走不重播，直接是完整的一页。连按时上一次立即到位。
 * 方向键、翻页键、空格，或点画面（左边三分之一往回）。`.slide` 会缩放到放得下。打印时每页都完整。
 */
export function deck(root: HTMLElement) {
	const slides = [...root.querySelectorAll<HTMLElement>(":scope > section")];
	const steps = (i: number) => [
		...slides[i].querySelectorAll<HTMLElement>("[data-step]"),
	];
	let at = 0;
	/** 打印前还没出现的块：打印完要藏回去。 */
	let pending: HTMLElement[] = [];
	const show = (i: number, full: boolean) => {
		slides.forEach((s, n) => {
			s.hidden = n !== i;
		});
		for (const el of steps(i)) el.style.visibility = full ? "" : "hidden";
		// 往回走是完整的一页：写在类名上的进场也不重播。
		if (full) settle(slides[i]);
		at = i;
	};
	const go = (i: number, back = i < at) => {
		if (i < 0 || i >= slides.length || i === at) return;
		endTurn();
		settle(root);
		if (!back && slides[i].dataset.chapter !== undefined) {
			void turnPage(root, () => show(i, false));
			return;
		}
		show(i, back);
		if (still()) return;
		const x = `${back ? -1.25 : 1.25}%`;
		slides[i].animate(
			[{ opacity: 0, translate: `${x} 0` }, {}],
			spring("settle"),
		);
	};
	const next = () => {
		const hidden = steps(at).find((el) => el.style.visibility === "hidden");
		if (!hidden) return go(at + 1);
		hidden.style.visibility = "";
		void play(hidden, "reveal");
	};
	const back = () => go(at - 1, true);
	const onClick = (e: MouseEvent) => {
		if (
			(e.target as Element).closest(
				"a, button, input, textarea, select, label, summary, video",
			)
		)
			return;
		// 拖着选字松手也会触发 click。
		if (!getSelection()?.isCollapsed) return;
		if (e.clientX < innerWidth / 3) back();
		else next();
	};
	const scaleToFit = () => {
		const zoom = Math.min(root.clientWidth / 1920, innerHeight / 1080);
		for (const s of slides)
			if (s.matches(".slide")) s.style.setProperty("zoom", String(zoom));
	};
	const beforePrint = () => {
		endTurn();
		pending = steps(at).filter((el) => el.style.visibility === "hidden");
		for (const [i, s] of slides.entries()) {
			s.hidden = false;
			if (s.matches(".slide")) s.style.setProperty("zoom", "1");
			for (const el of steps(i)) el.style.visibility = "";
		}
		// 刚露出来的页会从头播进场动画：直接到位，不然印出来是空的。
		settle(root);
	};
	const afterPrint = () => {
		scaleToFit();
		show(at, true);
		for (const el of pending) el.style.visibility = "hidden";
	};
	const onKey = (e: KeyboardEvent) => {
		if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
		// 对话框开着时不翻页；焦点在控件上时，按键先归控件。
		if (document.querySelector('[aria-modal="true"]')) return;
		const on = e.target instanceof Element ? e.target : null;
		if (
			on?.closest(
				'input, textarea, select, video, audio, [role="tablist"], [role="menu"], [contenteditable]',
			) ||
			(e.key === " " && on?.closest('button, a, summary, [role="button"]'))
		)
			return;
		if (["ArrowRight", "PageDown", " "].includes(e.key)) next();
		else if (["ArrowLeft", "PageUp"].includes(e.key)) back();
		else return;
		e.preventDefault();
	};
	const wired = new AbortController();
	const { signal } = wired;
	addEventListener("keydown", onKey, { signal });
	addEventListener("resize", scaleToFit, { signal });
	addEventListener("beforeprint", beforePrint, { signal });
	addEventListener("afterprint", afterPrint, { signal });
	root.addEventListener("click", onClick, { signal });
	scaleToFit();
	show(0, false);
	return { next, back, go, stop: () => wired.abort() };
}
