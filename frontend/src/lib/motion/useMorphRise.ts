import {
	type RefObject,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { motionBudget } from "./budget";
import {
	letPointerThrough,
	type MorphParts,
	type MorphRun,
	morphClose,
	morphOpen,
	morphResume,
	showSource,
	snapshotMorph,
	supportsMorph,
} from "./containerMorph";
import type { MotionTier } from "./environment";
import { suspendInteraction } from "./exitInteraction";
import { type OriginRect, rectOf, settledRectOf } from "./origin";
import { holdStageWait } from "./stage";
import { useMotionTier } from "./useMotionTier";
import { verbMotion } from "./verbs";

/**
 * 收起动画：播完后调用 commit 真正切到下一个状态；不能播时直接 commit。
 * commit 返回 false：收起途中又点了打开，状态没有变，要自己长回去。
 */
export type CollapseAnimator = (commit: () => boolean) => void;

/** 收起时的样子：AI 角色的位置和一张“照片”（展开后元素已换成对话框，拍不到了）。 */
interface Collapsed {
	rect: OriginRect;
	snapshot: HTMLElement;
}

export interface MorphRiseOptions {
	/** 展开后才出现的内容（后半程淡入、收起时先淡出）。 */
	contentSelector: string;
	/** 副本挂在哪一层：要在对话框之上、且自身不带变换。 */
	ghostHost: () => HTMLElement | null;
	/** 遮罩：随进度变暗、变亮。 */
	backdrop: () => HTMLElement | null;
	/** 登记收起动画（AiWidgetContext.registerCollapse）。 */
	registerCollapse: (animate: CollapseAnimator) => () => void;
	/**
	 * 换一个起点：返回元素时从它长出、收起时缩回它（例如页面里作为 AI 入口的角色，
	 * 此时右下角的角色让位隐藏）。返回 null 时用元素自己收起时的样子。
	 */
	origin?: () => HTMLElement | null;
	/** 收起一开始焦点交还给谁：打开对话的控件，不一定是变形的起点。 */
	returnFocus?: () => HTMLElement | null;
}

/** 收起时遮罩可能让可见性观察暂时失效，优先测量本次打开时使用的入口。 */
function closingOrigin(m: Shared): Collapsed | null {
	const el = m.openingOrigin;
	if (el?.isConnected && el.checkVisibility?.() !== false) {
		// 页面还缩着等对话框关闭：收起时它同时回到原大小，按原大小的位置缩回去。
		const source = { ...remember(el), rect: settledRectOf(el) };
		const { x, y, width, height } = source.rect;
		if (
			width > 0 &&
			height > 0 &&
			x < window.innerWidth &&
			y < window.innerHeight &&
			x + width > 0 &&
			y + height > 0
		) {
			return source;
		}
	}
	const alternate = m.options.origin?.();
	return alternate?.isConnected ? remember(alternate) : m.collapsed;
}

function remember(el: HTMLElement): Collapsed {
	const snapshot = el.cloneNode(true) as HTMLElement;
	return { rect: rectOf(el), snapshot };
}

const FADE_MS = 120;

function fadeIn(elements: (HTMLElement | null)[]) {
	if (!supportsMorph()) return;
	for (const el of elements)
		el?.animate([{ opacity: 0 }, { opacity: 1 }], {
			duration: FADE_MS,
			easing: "linear",
		});
}

function partsOf(
	el: HTMLElement,
	collapsed: Collapsed,
	options: MorphRiseOptions,
	source: HTMLElement | null,
): MorphParts | null {
	const host = options.ghostHost();
	if (!host) return null;
	return {
		shell: el,
		content: Array.from(
			el.querySelectorAll<HTMLElement>(options.contentSelector),
		),
		source,
		ghostHost: host,
		backdrop: options.backdrop(),
		sourceSnapshot: collapsed.snapshot,
	};
}

/** 一个组件实例里跨渲染共享的变形状态（全部可变，不触发渲染）。 */
interface Shared {
	openingOrigin: HTMLElement | null;
	collapsed: Collapsed | null;
	running: MorphRun | null;
	rest: OriginRect | null;
	release: (() => void) | null;
	/** 收起途中放开了点击：切换状态后恢复。 */
	restorePointer: ((restoreFocus?: boolean) => void) | null;
	/** 展开期间让页面略缩；收起一开始就放开。 */
	releaseStage: (() => void) | null;
	options: MorphRiseOptions;
	tier: MotionTier;
}

function finish(m: Shared) {
	m.running?.stop();
	m.running = null;
	m.release?.();
	m.release = null;
	m.restorePointer?.(false);
	m.restorePointer = null;
	if (m.openingOrigin) showSource(m.openingOrigin);
}

/** 展开：从记下的收起形态长出来；不能变形时对话框和遮罩只淡入（MQ-8）。 */
function expand(m: Shared, el: HTMLElement) {
	const opening = m.options.origin?.();
	m.openingOrigin = opening?.isConnected ? opening : null;
	const from = m.openingOrigin ? remember(m.openingOrigin) : m.collapsed;
	const major =
		verbMotion("rise", m.tier).allowTransform && supportsMorph()
			? motionBudget.acquireMajor("rise")
			: null;
	const parts = from && partsOf(el, from, m.options, m.openingOrigin);
	m.rest = rectOf(el);
	if (!from || !parts || !major) {
		major?.();
		fadeIn([el, m.options.backdrop()]);
		return;
	}
	m.release = major;
	const run = morphOpen(parts, from.rect, m.rest);
	m.running = run;
	void run.finished.then(() => {
		if (m.running !== run) return;
		m.running = null;
		m.release?.();
		m.release = null;
	});
}

/** 收起：先缩回 AI 角色，播完再 commit（真正切换状态）。 */
function collapse(m: Shared, el: HTMLElement | null, commit: () => boolean) {
	m.releaseStage?.();
	const to = closingOrigin(m);
	const parts = el && to && partsOf(el, to, m.options, m.openingOrigin);
	const allowed =
		verbMotion("rise", m.tier, "exit").allowTransform && supportsMorph();
	if (!el || !to || !parts || !allowed) {
		finish(m);
		if (commit() === false) m.releaseStage = holdStageWait();
		return;
	}
	// 对话框外层写死了可点：收起一开始就放开，不挡身后的页面。
	const restorePointer = letPointerThrough(el.parentElement ?? el);
	const restoreInteraction = suspendInteraction(
		el,
		m.options.returnFocus?.() ?? null,
	);
	m.restorePointer = (restoreFocus) => {
		restorePointer();
		restoreInteraction(restoreFocus);
	};
	const now = snapshotMorph(parts);
	m.running?.stop();
	const run = morphClose(parts, m.rest ?? rectOf(el), to.rect, now);
	m.running = run;
	void run.finished.then(() => {
		// 外壳停在 AI 角色的位置（fill: forwards）；切换状态后在布局阶段撤掉动画。
		if (m.running === run && commit() === false) growBack(m, parts);
	});
}

/** 收起途中又点了打开：状态没有变，从缩到的地方长回去，不停在缩小的样子上。 */
function growBack(m: Shared, parts: MorphParts) {
	const now = snapshotMorph(parts);
	m.running?.stop();
	m.restorePointer?.();
	m.restorePointer = null;
	m.releaseStage = holdStageWait();
	const run = morphResume(parts, m.rest ?? rectOf(parts.shell), now);
	m.running = run;
	void run.finished.then(() => {
		if (m.running === run) m.running = null;
	});
}

/** 作用在元素本身或它外层上、还在进行的动画。 */
function movingAround(el: HTMLElement): Animation[] {
	if (typeof document.getAnimations !== "function") return [];
	return document.getAnimations().filter((a) => {
		const target = (a.effect as KeyframeEffect | null)?.target;
		return (
			a.playState === "running" &&
			target instanceof Element &&
			target.contains(el)
		);
	});
}

/** 收起形态：按下 AI 角色、窗口尺寸变化时重拍一次（此时的位置最准）。 */
function useCollapsedSnapshot(
	ref: RefObject<HTMLElement | null>,
	m: Shared,
	collapsedNow: boolean,
) {
	// 每次渲染都重拍：AI 角色自己有入场动画，挂载那一刻的位置不是它停下的位置。
	useLayoutEffect(() => {
		const el = ref.current;
		if (!el || !collapsedNow || m.running) return;
		const collapsed = remember(el);
		if (!collapsed.rect.width || !collapsed.rect.height) return;
		m.collapsed = collapsed;
		// 它（或外层）还在动（入场、换位）：动完再拍一次，那才是停下的位置。
		const moving = movingAround(el);
		if (moving.length === 0) return;
		void Promise.all(moving.map((a) => a.finished.catch(() => a))).then(() => {
			if (ref.current !== el || !el.isConnected || m.running) return;
			const settled = remember(el);
			if (settled.rect.width && settled.rect.height) m.collapsed = settled;
		});
	});
	// 监听挂在文档上：元素可能晚于这个组件出现（先 HIDDEN 再显示 AI 角色），挂在元素上会漏掉。
	useEffect(() => {
		if (!collapsedNow) return;
		const update = (event: Event) => {
			if (
				event.type === "keydown" &&
				(event as KeyboardEvent).key !== "Enter" &&
				(event as KeyboardEvent).key !== " "
			)
				return;
			const el = ref.current;
			if (!el) return;
			if (event.type !== "resize" && !el.contains(event.target as Node)) return;
			const snapshot = remember(el);
			if (snapshot.rect.width && snapshot.rect.height) m.collapsed = snapshot;
		};
		document.addEventListener("pointerdown", update, true);
		document.addEventListener("keydown", update, true);
		window.addEventListener("resize", update);
		return () => {
			document.removeEventListener("pointerdown", update, true);
			document.removeEventListener("keydown", update, true);
			window.removeEventListener("resize", update);
		};
	}, [ref, m, collapsedNow]);
}

/**
 * 同一个元素在两种形态之间做容器变形（docs/ui-design/12 §11，M6：对话从 AI 角色长出来）。
 *
 * - 展开：对话框第一帧就是 AI 角色的位置和大小，AI 角色的副本跟着外壳长大并淡出，
 *   对话内容在后半程淡入。
 * - 收起：先缩回 AI 角色此刻的位置（内容先淡出、副本后半程淡入），最后一帧才真正切换
 *   状态，AI 角色就在原处——不是“对话框消失、角色冒出来”。
 * - 首次挂载就处于 `riseWhen`（刷新后直接展开）时不播放；减少动效或主运动预算被占用时
 *   不位移，直接切换。
 */
export function useMorphRise(
	ref: RefObject<HTMLElement | null>,
	state: string,
	riseWhen: string,
	options: MorphRiseOptions,
): void {
	const tier = useMotionTier();
	const [m] = useState<Shared>(() => ({
		openingOrigin: null,
		collapsed: null,
		running: null,
		rest: null,
		release: null,
		restorePointer: null,
		releaseStage: null,
		options,
		tier,
	}));
	m.options = options;
	m.tier = tier;
	const previous = useRef<string | null>(null);
	const open = state === riseWhen;

	// 状态切换：展开时长出来；收起完成后（此时元素已是 AI 角色）撤掉收起动画。
	useLayoutEffect(() => {
		const el = ref.current;
		const was = previous.current;
		previous.current = state;
		if (!el || was === null || was === state) return;
		if (open) expand(m, el);
		else {
			finish(m);
			m.openingOrigin = null;
		}
	}, [ref, m, state, open]);
	useCollapsedSnapshot(ref, m, !open);
	useEffect(() => {
		if (!open) return;
		return m.options.registerCollapse((commit) =>
			collapse(m, ref.current, commit),
		);
	}, [ref, m, open]);
	useEffect(() => () => finish(m), [m]);
	useEffect(() => {
		if (!open) return;
		m.releaseStage = holdStageWait();
		return () => m.releaseStage?.();
	}, [m, open]);
}
