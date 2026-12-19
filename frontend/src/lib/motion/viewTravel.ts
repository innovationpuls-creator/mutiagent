/**
 * 换页编排（docs/ui-design/12 §7.4）：浏览器原生视图过渡（View Transitions）。
 *
 * 换页时屏幕上大部分东西没有变：导航、AI 角色、背景里的太阳和纸纹都还在原处。所以：
 * - 常驻的不动：顶栏、标签栏、AI 角色、背景装饰各自单独成层，不参与过渡；
 * - 点的是一张卡片（课程卡、今日推荐、路径条）：卡片自己长成新页面——真的新页面从卡片的
 *   位置和大小长到原位，卡片的样子在前段淡去（“grow”）。往回走时新页面上有同一门课的卡片，
 *   旧页面缩回那张卡片（“shrink”）；
 * - 同一门课的标题不消失：从旧位置、旧大小飞到新的（`data-travel-key="course:<id>"`）；
 * - 同级页面（导航标签之间）沿标签方向横移；其他往里、往回的换页用纵深（迎面 / 退远）；
 *   这三种里新页面的几块（`data-travel-part`）依次落位，而不是一整张一起出现；
 * - 新页面的数据还没回来时，旧画面停住最多 READY_TIMEOUT_MS 等它就绪。
 *
 * 全部是快照上的 transform 与 opacity，跑在合成线程。减少动效、有登记的翻页、浏览器不支持时
 * 不启用，交给页面层的普通进入。
 */
import "./viewTravel.css";
import { expectLongFrames, getMotionTier } from "./environment";
import { hasPendingTurn } from "./stage";

export type TravelKind = "tab" | "forward" | "back" | "grow" | "shrink";

/** 新页面就绪的等待上限：超过就按当前画面过渡（旧画面停住太久像卡住）。 */
export const READY_TIMEOUT_MS = 450;
/** 按下到开始过渡之间的有效期：按钮先请求再跳转时，超时就不算它带过去的。 */
export const PRESS_TTL_MS = 1500;
/** 后退、前进触发的换页：popstate 之后这么久之内开始的过渡算“往回走”。 */
const POP_WINDOW_MS = 400;

const PRESSABLE = "a[href], button, [role='button'], [role='link']";
/** 一次最多依次落位的块：再多眼睛就跟不上，后面的跟着整页出现。 */
const MAX_PARTS = 6;
const STAGE_SELECTOR = "main [data-page-stage]";
/** 新页面还在加载：通用加载提示、或页面自己标了忙。 */
const BUSY =
	"main .ui-feedback[data-variant='loading'], main [aria-busy='true']";

export interface TravelPress {
	/** 起点：按下的控件，或它用 `data-nav-from` 指定的外层卡片。 */
	origin: HTMLElement;
	/** 按下的控件所在的卡片（`data-travel-card`）：它会长成新页面。 */
	card: HTMLElement | null;
	/** 导航标签：-1 往左、1 往右、0 当前标签；不是标签为 null。 */
	tabDirection: number | null;
	point: { x: number; y: number };
	at: number;
}

export interface TravelPlan {
	kind: TravelKind;
	direction: number;
	point: { x: number; y: number } | null;
}

let lastPress: TravelPress | null = null;
let popAt = Number.NEGATIVE_INFINITY;
/** 正在进行的那次过渡的收尾：同一时刻只有一次，新的一开始就先替旧的收尾。 */
let settleCurrent: (() => void) | null = null;

function originOf(pressed: HTMLElement): HTMLElement {
	const from = pressed.dataset.navFrom;
	return (from && pressed.closest<HTMLElement>(from)) || pressed;
}

function tabDirection(origin: Element): number | null {
	const tab = origin.closest<HTMLElement>("[data-nav-tab]");
	const bar = tab?.parentElement;
	if (!tab || !bar) return null;
	const tabs = [...bar.querySelectorAll<HTMLElement>("[data-nav-tab]")];
	const from = tabs.findIndex((t) => t.getAttribute("aria-current") === "page");
	return from === -1 ? 0 : Math.sign(tabs.indexOf(tab) - from);
}

/** 记下这次按下（click 捕获阶段，早于路由跳转）。 */
export function rememberPress(
	target: EventTarget | null,
	now = performance.now(),
): TravelPress | null {
	lastPress = null;
	if (!(target instanceof Element)) return null;
	const pressed = target.closest<HTMLElement>(PRESSABLE);
	if (!pressed) return null;
	const origin = originOf(pressed);
	const r = origin.getBoundingClientRect();
	lastPress = {
		origin,
		card: pressed.closest<HTMLElement>("[data-travel-card]"),
		tabDirection: tabDirection(origin),
		point: { x: r.left + r.width / 2, y: r.top + r.height / 2 },
		at: now,
	};
	return lastPress;
}

function takePress(now: number): TravelPress | null {
	const hit = lastPress;
	lastPress = null;
	return hit && now - hit.at <= PRESS_TTL_MS ? hit : null;
}

/** 这次换页怎么走：后退前进 > 导航标签 > 标了“返回”的控件 > 往里走。 */
export function planTravel(
	press: TravelPress | null,
	isPop: boolean,
): TravelPlan {
	if (isPop) return { kind: "back", direction: 0, point: null };
	if (press && press.tabDirection !== null && press.tabDirection !== 0)
		return { kind: "tab", direction: press.tabDirection, point: null };
	// 点了所在的标签（从课程页回到课程列表）、或标了 data-travel-kind="back" 的控件。
	if (
		press &&
		(press.tabDirection === 0 ||
			press.origin.closest("[data-travel-kind='back']"))
	)
		return { kind: "back", direction: 0, point: null };
	if (press?.card && inViewport(press.card))
		return { kind: "grow", direction: 0, point: press.point };
	return { kind: "forward", direction: 0, point: press?.point ?? null };
}

function inViewport(el: Element) {
	const r = el.getBoundingClientRect();
	return (
		r.width > 0 &&
		r.height > 0 &&
		r.bottom > 0 &&
		r.right > 0 &&
		r.top < window.innerHeight &&
		r.left < window.innerWidth
	);
}

const keyedIn = (root: ParentNode) =>
	[...root.querySelectorAll<HTMLElement>("[data-travel-key]")].filter(
		inViewport,
	);

/**
 * 旧页面上飞过去的那一个元素（同一时刻只有一个焦点，多了就是满屏乱飞）：
 * 起点里（含起点自己）带标记、在视口里的；起点里没有（“返回路径”按钮）或没有起点（后退前进）
 * 时取这一页视口里带标记的——这一页讲的那门课。有好几个时取标了“当前”的（路径条上正在学
 * 的那门），否则取第一个。
 */
export function heroSource(
	origin: HTMLElement | null,
	main: ParentNode,
): HTMLElement | null {
	const near = origin
		? [
				origin,
				...origin.querySelectorAll<HTMLElement>("[data-travel-key]"),
			].filter((el) => el.dataset.travelKey && inViewport(el))
		: [];
	const pool = near.length > 0 ? near : keyedIn(main);
	return pool.find((el) => el.hasAttribute("aria-current")) ?? pool[0] ?? null;
}

const HERO = "travel-hero";
const STAGE = "travel-stage";
const PART = "travel-part";

function setName(el: HTMLElement, name: string, cls: string) {
	el.style.setProperty("view-transition-name", name);
	el.style.setProperty("view-transition-class", cls);
	el.dataset.travelNamed = "";
}

function clearName(el: HTMLElement) {
	el.style.removeProperty("view-transition-name");
	el.style.removeProperty("view-transition-class");
	delete el.dataset.travelNamed;
}

/** 新页面就绪：没有加载提示了，或者等到上限。 */
export function whenPageReady(timeout = READY_TIMEOUT_MS): Promise<void> {
	const busy = () => document.querySelector(BUSY) !== null;
	if (!busy()) return Promise.resolve();
	return new Promise((resolve) => {
		const done = () => {
			observer.disconnect();
			clearTimeout(timer);
			resolve();
		};
		const observer = new MutationObserver(() => {
			if (!busy()) done();
		});
		observer.observe(document.body, {
			subtree: true,
			childList: true,
			attributes: true,
			attributeFilter: ["aria-busy", "data-variant"],
		});
		const timer = setTimeout(done, timeout);
	});
}

/** 有视图过渡正在进行：页面层不再自己播放进入动画。 */
export const isTravelling = () => settleCurrent !== null;

function stamp(plan: TravelPlan) {
	const root = document.documentElement;
	root.dataset.travel = plan.kind;
	root.style.setProperty("--travel-dir", String(plan.direction));
	const p = plan.point ?? {
		x: window.innerWidth / 2,
		y: window.innerHeight / 2,
	};
	root.style.setProperty("--travel-ox", `${p.x}px`);
	root.style.setProperty("--travel-oy", `${p.y}px`);
}

function unstamp() {
	const root = document.documentElement;
	delete root.dataset.travel;
	for (const v of ["--travel-dir", "--travel-ox", "--travel-oy"])
		root.style.removeProperty(v);
}

/** 这次过渡里起过名字的元素：每个阶段结束时撤掉，结束后全部撤掉。 */
class Names {
	private readonly named: HTMLElement[] = [];

	set(el: HTMLElement | null, name: string, cls: string) {
		if (!el) return;
		setName(el, name, cls);
		this.named.push(el);
	}

	clear() {
		for (const el of this.named.splice(0)) clearName(el);
	}
}

const findIn = (main: ParentNode, selector: string) =>
	[...main.querySelectorAll<HTMLElement>(selector)].filter(inViewport);

/** 旧画面：标题、要长成新页面的卡片（grow）、要缩回卡片的整页（往回走）。 */
function nameOld(plan: TravelPlan, press: TravelPress | null, names: Names) {
	const main = document.querySelector("main") ?? document.body;
	const hero =
		plan.kind === "tab" ? null : heroSource(press?.origin ?? null, main);
	names.set(hero, HERO, HERO);
	if (plan.kind === "grow") names.set(press?.card ?? null, STAGE, STAGE);
	if (plan.kind === "back")
		names.set(
			document.querySelector<HTMLElement>(STAGE_SELECTOR),
			STAGE,
			STAGE,
		);
	return hero?.dataset.travelKey ?? null;
}

/**
 * 新画面：同一标记的标题；grow 时整页接住卡片；往回走时找同一门课的卡片接住整页（找到就是
 * shrink）；其他情况新页面的几块依次落位。返回最终的走法。
 */
function nameNew(
	plan: TravelPlan,
	key: string | null,
	names: Names,
): TravelKind {
	const main = document.querySelector("main") ?? document.body;
	if (key) {
		const title = findIn(main, "[data-travel-key]").find(
			(el) => el.dataset.travelKey === key,
		);
		names.set(title ?? null, HERO, HERO);
	}
	if (plan.kind === "grow") {
		names.set(
			document.querySelector<HTMLElement>(STAGE_SELECTOR),
			STAGE,
			STAGE,
		);
		return "grow";
	}
	if (plan.kind === "back" && key) {
		const card = findIn(main, "[data-travel-card]").find(
			(el) => el.dataset.travelCard === key,
		);
		if (card) {
			names.set(card, STAGE, STAGE);
			return "shrink";
		}
	}
	findIn(main, "[data-travel-part]")
		.slice(0, MAX_PARTS)
		.forEach((el, i) => {
			names.set(el, `${PART}-${i}`, PART);
		});
	return plan.kind;
}

type Update = (() => unknown) | undefined;

/**
 * 一次过渡最长多久必须收尾：等新页面就绪 + 最长的一段动画 + 余量。
 * 被下一次换页顶掉的过渡，路由不再完成它的更新，它的 finished 永远不来；不能靠它收尾。
 */
export const TRAVEL_CEILING_MS = 2500;

/** 包住一次视图过渡：定走法、给共有元素起名、等新页面就绪，结束后全部撤掉。 */
function travelWith(
	native: (update: () => Promise<void>) => ViewTransition,
	update: Update,
): ViewTransition {
	settleCurrent?.();
	const now = performance.now();
	const press = takePress(now);
	const plan = planTravel(press, now - popAt <= POP_WINDOW_MS);
	const names = new Names();
	const key = nameOld(plan, press, names);
	stamp(plan);
	// 截图和渲染新页面的长帧是这次过渡自己造成的：不算设备慢，不降档。
	const endExpected = expectLongFrames();
	let transition: ViewTransition | null = null;
	const settle = () => {
		if (settleCurrent !== settle) return;
		settleCurrent = null;
		endExpected();
		window.clearTimeout(ceiling);
		names.clear();
		unstamp();
	};
	settleCurrent = settle;
	const ceiling = window.setTimeout(() => {
		transition?.skipTransition();
		settle();
	}, TRAVEL_CEILING_MS);
	transition = native(async () => {
		names.clear();
		await update?.();
		await whenPageReady();
		if (settleCurrent === settle)
			document.documentElement.dataset.travel = nameNew(plan, key, names);
	});
	// 被顶掉的过渡，浏览器会以“已跳过”拒绝 ready：这是预期的，不算错误。
	void transition.ready.catch(() => undefined);
	void transition.finished.catch(() => undefined).finally(settle);
	return transition;
}

interface NavigatingRouter {
	navigate: (...args: never[]) => Promise<void>;
}

/**
 * 目标地址的路径。只改查询参数或锚点（如叶茂点选小节写 ?section_id=）时路径不变，
 * 这不是换页：页面自己在原地切换内容，不能整页做一次进出场。
 */
function targetPathname(to: unknown): string | null {
	if (typeof to === "string") {
		return new URL(to, window.location.href).pathname;
	}
	if (to && typeof to === "object") {
		const path = (to as { pathname?: unknown }).pathname;
		return typeof path === "string" && path !== ""
			? new URL(path, window.location.href).pathname
			: window.location.pathname;
	}
	return null;
}

/** 允许这次换页走视图过渡：浏览器支持、不是减少动效、没有登记的翻页、路径真的变了。 */
export function travelAllowed(to: unknown) {
	return (
		typeof to !== "number" &&
		typeof document.startViewTransition === "function" &&
		getMotionTier() !== "minimal" &&
		!hasPendingTurn() &&
		targetPathname(to) !== window.location.pathname
	);
}

/**
 * 接到路由上（只调一次）：所有 Link 和 navigate() 都带上 viewTransition；
 * 记下按下的控件和后退前进；包住 document.startViewTransition 做编排。
 */
export function installViewTravel(router: NavigatingRouter): () => void {
	if (
		typeof document === "undefined" ||
		typeof document.startViewTransition !== "function"
	)
		return () => undefined;
	const navigate = router.navigate.bind(router) as (
		to: unknown,
		opts?: Record<string, unknown>,
	) => Promise<void>;
	(router as { navigate: typeof navigate }).navigate = (to, opts) =>
		navigate(to, travelAllowed(to) ? { ...opts, viewTransition: true } : opts);
	const native = document.startViewTransition.bind(document);
	document.startViewTransition = ((arg?: Update | { update?: Update }) =>
		travelWith(
			(update) => native(update) as ViewTransition,
			typeof arg === "function" ? arg : arg?.update,
		)) as typeof document.startViewTransition;
	const onClick = (event: MouseEvent) => rememberPress(event.target);
	const onPop = () => {
		popAt = performance.now();
	};
	document.addEventListener("click", onClick, true);
	window.addEventListener("popstate", onPop);
	return () => {
		(router as { navigate: typeof navigate }).navigate = navigate;
		document.startViewTransition = native;
		document.removeEventListener("click", onClick, true);
		window.removeEventListener("popstate", onPop);
	};
}

/** 测试用：模拟一次进行中的视图过渡，返回结束函数。 */
export function beginTravelForTest(): () => void {
	const settle = () => {
		if (settleCurrent === settle) settleCurrent = null;
	};
	settleCurrent = settle;
	return settle;
}

export function resetViewTravelForTest() {
	lastPress = null;
	popAt = Number.NEGATIVE_INFINITY;
	settleCurrent = null;
}
