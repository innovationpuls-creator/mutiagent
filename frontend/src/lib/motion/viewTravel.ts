/**
 * 换页编排（docs/ui-design/12 §7.4）。
 *
 * 新页面是活的：它自己从来处长出来（pageEnter），从第一帧起就能点；导航、AI 角色、背景不参与。
 * 进出课程和测验时，旧页面和按下的那张卡另拍一张照片（travelPhoto，浏览器原生视图过渡），
 * 照片不接收指针。导航标签之间不拍照。任何时刻都能再点，新的一次直接顶掉上一次。
 *
 * 慢的时候先进页面：目标页的代码、数据最多等 READY_TIMEOUT_MS，之后先显示占位。
 */
import "./viewTravel.css";
import type { createBrowserRouter } from "react-router-dom";
import { expectLongFrames, getMotionTier } from "./environment";
import { enterPage } from "./pageEnter";
import { hasPendingTurn } from "./stage";
import { TravelPhoto } from "./travelPhoto";
import {
	planTravel,
	rememberPress,
	resetTravelPlanForTest,
	STAGE_SELECTOR,
	type TravelPlan,
	takePress,
} from "./travelPlan";

/** 目标页的代码、数据最多等这么久：再长旧画面就像卡住了。 */
export const READY_TIMEOUT_MS = 120;
/** 一次换页最长多久必须收尾：离开被拦下、目标页一直没来时不能一直挂着。 */
export const TRAVEL_CEILING_MS = 2500;

/** 新页面还在加载：通用加载提示、或页面自己标了忙。 */
const BUSY =
	"main .ui-feedback[data-variant='loading'], main [aria-busy='true']";

type PhotoTransition = ReturnType<typeof document.startViewTransition>;

interface Travel {
	to: string;
	plan: TravelPlan;
	photo: boolean;
	transition: PhotoTransition | null;
	/** 新页面已经挂载。 */
	arrived: Promise<void>;
	arrive: () => void;
	/** 新页面在等照片拍完再开始进入。 */
	enter: (() => void) | null;
	settle: () => void;
}

export interface TravelRoutes {
	/** 参与换页编排的地址；其余（管理端、登录页、首页）用页面层的普通进入。 */
	covers: (path: string) => boolean;
	/** 目标页的代码已经在手上。 */
	loaded: (path: string) => boolean;
	preload: (path: string) => Promise<void>;
}

let current: Travel | null = null;
/** 最近一次拍的照片：根元素上的标记归它。 */
let shownPhoto: TravelPhoto | null = null;

/** 正在换页：页面里的“显现”直接就位，不再叠一层自己的进场。 */
export const isTravelling = () => current !== null;

const delay = (ms: number) =>
	new Promise<void>((resolve) => setTimeout(resolve, ms));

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

/**
 * 在根元素上标出“正在换页”，换标签时带上方向：页面里的几块据此多移一点（primitives.css）。
 * `late`：页面已经露面，之后才到的内容自己淡入。
 */
function markEntering(plan: TravelPlan | null) {
	const { dataset, style } = document.documentElement;
	if (plan) dataset.pageEntering = "";
	else delete dataset.pageEntering;
	if (plan?.kind === "tab")
		style.setProperty("--travel-direction", String(plan.direction));
	else style.removeProperty("--travel-direction");
}

function begin(to: string, plan: TravelPlan): Travel {
	const previous = current;
	previous?.transition?.skipTransition();
	previous?.settle();
	// 渲染整张新页面的长帧是换页自己造成的：不算设备慢，不降档。
	const endExpected = expectLongFrames();
	let arrive = () => undefined as void;
	const arrived = new Promise<void>((resolve) => {
		arrive = resolve;
	});
	const travel: Travel = {
		to,
		plan,
		photo: false,
		transition: null,
		arrived,
		arrive,
		enter: null,
		settle: () => {
			endExpected();
			window.clearTimeout(ceiling);
			if (current !== travel) return;
			current = null;
			markEntering(null);
		},
	};
	const ceiling = window.setTimeout(() => {
		travel.transition?.skipTransition();
		travel.settle();
	}, TRAVEL_CEILING_MS);
	current = travel;
	markEntering(plan);
	return travel;
}

const canPhotograph = (plan: TravelPlan) =>
	(plan.kind === "grow" || plan.kind === "shrink") &&
	typeof document.startViewTransition === "function" &&
	getMotionTier() !== "minimal" &&
	!hasPendingTurn();

/** 拍下旧页面，再让路由渲染新页面；照片和新页面同时开始动。 */
function photograph(travel: Travel, render: () => void) {
	const photo = new TravelPhoto(travel.plan);
	shownPhoto = photo;
	photo.takeOld();
	const transition = document.startViewTransition(async () => {
		render();
		if (current !== travel) return;
		await Promise.race([travel.arrived, delay(TRAVEL_CEILING_MS)]);
		await whenPageReady();
		if (current === travel) photo.takeNew();
	});
	travel.transition = transition;
	const enter = () => {
		travel.enter?.();
		travel.enter = null;
	};
	transition.ready.then(
		() => {
			photo.play();
			enter();
		},
		// 被顶掉或浏览器跳过了照片：新页面照常进入。
		enter,
	);
	void transition.finished
		.catch(() => undefined)
		.finally(() => {
			if (travel.transition === transition) travel.transition = null;
			// 已经拍了下一张：根元素上的标记归它，这里只撤自己起的名字。
			if (shownPhoto === photo) photo.dispose();
			else photo.clear();
		});
}

/**
 * 页面层挂上新页面时调用。返回 false 表示这次换页不归这里管（管理端、登录页、直接改地址），
 * 由页面层自己做普通进入。
 */
export function arriveAt(path: string, el: HTMLElement): boolean {
	const travel = current;
	if (!travel || travel.to !== path) return false;
	travel.arrive();
	const enter = () => void enterPage(el, travel.plan).then(travel.settle);
	if (travel.transition) {
		// 拍照要量新页面落定的位置：先只藏起来，不加位移。
		el.style.opacity = "0";
		travel.enter = enter;
	} else enter();
	return true;
}

/** 这次换页由别处演（翻页、减少动效的淡入）：收尾，不留挂着的状态。 */
export function endTravel() {
	current?.arrive();
	current?.settle();
}

/** 目标地址的路径；只改查询参数或锚点（叶茂点选小节）时路径不变，那不是换页。 */
export function targetPathname(to: unknown): string | null {
	if (typeof to === "string") return new URL(to, window.location.href).pathname;
	if (to && typeof to === "object") {
		const path = (to as { pathname?: unknown }).pathname;
		return typeof path === "string" && path !== ""
			? new URL(path, window.location.href).pathname
			: window.location.pathname;
	}
	return null;
}

/** 屏幕上现在是哪一页（换页还没完成时地址可能已经变了）。 */
const shownPath = () =>
	document.querySelector<HTMLElement>(STAGE_SELECTOR)?.dataset.pageStage ??
	null;

type TravelRouter = Pick<
	ReturnType<typeof createBrowserRouter>,
	"navigate" | "subscribe"
>;
type Navigate = (to: unknown, opts?: object) => Promise<void>;
type Subscriber = (
	state: { location: { pathname: string } },
	meta: unknown,
) => void;

/** 开始一次换页；不归这里管时返回 null。 */
function depart(to: string, routes: TravelRoutes, isPop: boolean) {
	const press = takePress();
	const from = shownPath();
	if (!from || from === to || !routes.covers(from) || !routes.covers(to)) {
		if (to !== current?.to) endTravel();
		return null;
	}
	return begin(to, planTravel(press, from, to, isPop));
}

/** 跳转：目标页的代码没到时先等一小会儿；期间又点了别处就作废。 */
function wrapNavigate(
	navigate: Navigate,
	routes: TravelRoutes,
	sequence: { latest: number },
): Navigate {
	return async (to, opts) => {
		const mine = ++sequence.latest;
		const path = targetPathname(to);
		if (path === null) return navigate(to, opts);
		const travel = depart(path, routes, false);
		if (!travel) return navigate(to, opts);
		if (!routes.loaded(path)) {
			const loading = routes.preload(path).catch(() => undefined);
			await Promise.race([loading, delay(READY_TIMEOUT_MS)]);
			if (mine !== sequence.latest) return;
		}
		travel.photo = routes.loaded(path) && canPhotograph(travel.plan);
		return navigate(to, opts);
	};
}

/** 路由的新状态交给界面之前：要拍照的先拍。拍照期间又来了更新的状态，旧的那份作废。 */
function wrapSubscriber(render: Subscriber): Subscriber {
	let latest = 0;
	return (state, meta) => {
		latest += 1;
		const mine = latest;
		const travel = current;
		const go = () => {
			if (mine === latest) render(state, meta);
		};
		if (
			travel?.photo &&
			!travel.transition &&
			travel.to === state.location.pathname
		) {
			travel.photo = false;
			photograph(travel, go);
		} else go();
	};
}

/**
 * 接到路由上（只调一次）：记下按下的控件和后退前进，替每次跳转定走法。
 */
export function installViewTravel(
	router: TravelRouter,
	routes: TravelRoutes,
): () => void {
	if (typeof document === "undefined") return () => undefined;
	const patched = router as unknown as {
		navigate: Navigate;
		subscribe: (fn: Subscriber) => () => void;
	};
	const { navigate, subscribe } = patched;
	const sequence = { latest: 0 };
	patched.navigate = wrapNavigate(navigate.bind(router), routes, sequence);
	patched.subscribe = (fn) => subscribe.call(router, wrapSubscriber(fn));
	const onClick = (event: MouseEvent) => rememberPress(event.target);
	const onPop = () => {
		sequence.latest += 1;
		const to = window.location.pathname;
		const travel = depart(to, routes, true);
		if (travel) travel.photo = routes.loaded(to) && canPhotograph(travel.plan);
	};
	document.addEventListener("click", onClick, true);
	// 捕获阶段：要在路由自己处理后退之前定好走法。
	window.addEventListener("popstate", onPop, true);
	return () => {
		sequence.latest += 1;
		patched.navigate = navigate;
		patched.subscribe = subscribe;
		document.removeEventListener("click", onClick, true);
		window.removeEventListener("popstate", onPop, true);
	};
}

/** 测试用：模拟一次进行中的换页，返回结束函数。 */
export function beginTravelForTest(to = "/test", plan?: TravelPlan) {
	return begin(to, plan ?? planTravel(null, "/", to)).settle;
}

export function resetViewTravelForTest() {
	current?.settle();
	current = null;
	resetTravelPlanForTest();
}
