import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { poseAtOrigin } from "./pageEnter";
import { heroSource } from "./travelPhoto";
import { findMark, planTravel, rememberPress } from "./travelPlan";
import {
	arriveAt,
	installViewTravel,
	isTravelling,
	READY_TIMEOUT_MS,
	resetViewTravelForTest,
	TRAVEL_CEILING_MS,
	targetPathname,
	whenPageReady,
} from "./viewTravel";

afterEach(() => {
	document.body.replaceChildren();
	resetViewTravelForTest();
});

const box = (el: Element, left: number, top: number, w = 100, h = 40) => {
	el.getBoundingClientRect = () =>
		({
			left,
			top,
			width: w,
			height: h,
			right: left + w,
			bottom: top + h,
		}) as DOMRect;
};

function navBar(current: string) {
	const bar = document.createElement("div");
	for (const path of ["/sprout", "/branch", "/leaf"]) {
		const tab = document.createElement("a");
		tab.href = path;
		tab.dataset.navTab = "";
		if (path === current) tab.setAttribute("aria-current", "page");
		box(tab, 0, 0);
		bar.appendChild(tab);
	}
	document.body.appendChild(bar);
	return bar;
}

function control(tag: "a" | "button", label: string, parent: ParentNode) {
	const el = document.createElement(tag);
	el.textContent = label;
	parent.append(el);
	box(el, 700, 500, 120, 44);
	return el;
}

describe("换页怎么走", () => {
	it("导航标签：沿标签方向；从课程页点也按它所属的标签算", () => {
		const bar = navBar("/branch");
		const press = (i: number) => rememberPress(bar.children[i]);
		expect(planTravel(press(2), "/branch", "/leaf")).toMatchObject({
			kind: "tab",
			direction: 1,
		});
		expect(planTravel(press(0), "/leaf/course_1", "/sprout")).toMatchObject({
			kind: "tab",
			direction: -1,
		});
	});

	it("按钮不用标注：默认从被按下的控件长出，返回时缩回同一个控件", () => {
		const button = control("button", "开始学习", document.body);
		const go = planTravel(rememberPress(button), "/sprout", "/leaf/course_1");
		expect(go).toMatchObject({ kind: "grow", source: button, card: false });
		expect(go.rect).toMatchObject({ x: 700, y: 500, width: 120 });
		// 回来：点哪里都一样，控件也不用标“返回”。上一页重新渲染过，按字样和去向找回。
		button.remove();
		const again = control("button", "开始学习", document.body);
		const other = control("button", "看别的", document.body);
		const back = planTravel(rememberPress(other), "/leaf/course_1", "/sprout");
		expect(back.kind).toBe("shrink");
		expect(back.mark && findMark(document, back.mark)).toBe(again);
		expect(planTravel(null, "/leaf/course_1", "/sprout", true).kind).toBe(
			"shrink",
		);
	});

	it("控件在课程卡里时整张卡长成页面；跳转时控件已经卸载也记得它的位置", () => {
		const card = document.createElement("section");
		card.dataset.travelCard = "course:1";
		document.body.append(card);
		box(card, 100, 200, 400, 200);
		const link = control("button", "继续", card);
		const press = rememberPress(link);
		card.remove();
		const plan = planTravel(press, "/branch", "/leaf/course_1");
		expect(plan).toMatchObject({ kind: "grow", card: true });
		expect(plan.rect).toMatchObject({ x: 100, y: 200, width: 400 });
	});

	it("没有按下过控件：普通进入；去上一级页面算往回", () => {
		expect(planTravel(null, "/sprout", "/branch").kind).toBe("forward");
		expect(planTravel(null, "/forest/course_1", "/forest").kind).toBe("back");
	});

	it("起始姿态：卡片与页面等宽重合；小控件绕自己的中心展开", () => {
		const stage = { x: 0, y: 80, width: 1000, height: 800 };
		const card = { x: 100, y: 200, width: 400, height: 200 };
		expect(poseAtOrigin(card, stage, true)).toEqual({
			x: 100,
			y: 120,
			scale: 0.4,
		});
		const p = poseAtOrigin(
			{ x: 460, y: 460, width: 80, height: 40 },
			stage,
			false,
		);
		// 控件中心在缩放前后停在屏幕同一处。
		expect(p.x + stage.x + (500 - stage.x) * p.scale).toBeCloseTo(500);
		expect(p.y + stage.y + (480 - stage.y) * p.scale).toBeCloseTo(480);
	});
});

describe("共有元素", () => {
	it("只飞一个：起点里、视口里带标记的，优先标了当前的", () => {
		const origin = document.createElement("section");
		const a = document.createElement("h3");
		a.dataset.travelKey = "course:1";
		const dup = document.createElement("span");
		dup.dataset.travelKey = "course:1";
		const off = document.createElement("h3");
		off.dataset.travelKey = "course:2";
		origin.append(a, dup, off);
		document.body.appendChild(origin);
		box(a, 10, 10);
		box(dup, 10, 60);
		box(off, 10, 5000);
		expect(heroSource(origin, document.body)).toBe(a);
		dup.setAttribute("aria-current", "step");
		expect(heroSource(origin, document.body)).toBe(dup);
		// 起点里没有带标记的（“返回路径”按钮）：取这一页讲的那门课。
		const back = document.createElement("button");
		document.body.appendChild(back);
		box(back, 0, 0);
		expect(heroSource(back, document.body)).toBe(dup);
	});
});

describe("新页面就绪", () => {
	it("加载提示消失时就绪；一直在加载就等到上限", async () => {
		const main = document.createElement("main");
		const loading = document.createElement("section");
		loading.className = "ui-feedback";
		loading.dataset.variant = "loading";
		main.appendChild(loading);
		document.body.appendChild(main);
		let ready = false;
		const waiting = whenPageReady(1000).then(() => {
			ready = true;
		});
		await Promise.resolve();
		expect(ready).toBe(false);
		loading.remove();
		await waiting;
		expect(ready).toBe(true);
		main.appendChild(loading);
		const started = performance.now();
		await whenPageReady(30);
		expect(performance.now() - started).toBeGreaterThanOrEqual(25);
	});
});

describe("接到路由上", () => {
	type Update = (
		state: { location: { pathname: string } },
		meta: unknown,
	) => void;
	const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

	/** 假路由：navigate 立刻把新地址告诉订阅者，订阅者渲染页面层。 */
	function setup(
		routes: Partial<Parameters<typeof installViewTravel>[1]> = {},
	) {
		const visited: string[] = [];
		let notify: Update = () => undefined;
		const router = {
			navigate: async (to: string) => {
				visited.push(to);
				notify({ location: { pathname: to } }, {});
			},
			subscribe: (fn: Update) => {
				notify = fn;
				return () => undefined;
			},
		};
		document.body.innerHTML =
			'<main><div data-page-stage="/sprout"></div></main>';
		const uninstall = installViewTravel(router as never, {
			covers: (path) => !path.startsWith("/admin"),
			loaded: () => true,
			preload: async () => undefined,
			...routes,
		});
		const shown: string[] = [];
		(router.subscribe as (fn: Update) => void)((state) => {
			const path = state.location.pathname;
			shown.push(path);
			const stage = document.createElement("div");
			stage.dataset.pageStage = path;
			document.querySelector("main")?.replaceChildren(stage);
			arriveAt(path, stage);
		});
		return { router, visited, shown, uninstall };
	}

	/** 假的原生视图过渡：更新回调照常调用，ready / finished 永远不来，除非被跳过。 */
	function fakeNative() {
		const skip = vi.fn();
		const native = vi.fn((update: () => Promise<void>) => {
			void Promise.resolve().then(update);
			const never = new Promise<void>(() => undefined);
			return { finished: never, ready: never, skipTransition: skip };
		});
		Object.defineProperty(document, "startViewTransition", {
			configurable: true,
			writable: true,
			value: native,
		});
		return { native, skip };
	}

	afterEach(() => {
		vi.useRealTimers();
		delete (document as { startViewTransition?: unknown }).startViewTransition;
	});

	it("代码到得慢：连点几处只去最后一处；等到上限就先进页面", async () => {
		vi.useFakeTimers();
		const { router, visited, uninstall } = setup({
			loaded: () => false,
			preload: () => new Promise(() => undefined),
		});
		void router.navigate("/branch");
		void router.navigate("/leaf");
		void router.navigate("/canopy");
		await vi.advanceTimersByTimeAsync(READY_TIMEOUT_MS + 1);
		expect(visited).toEqual(["/canopy"]);
		expect(READY_TIMEOUT_MS).toBeLessThanOrEqual(120);
		uninstall();
	});

	it("等目标页代码时按了后退：这次点击作废，不再把页面带走", async () => {
		vi.useFakeTimers();
		const { router, visited, uninstall } = setup({
			loaded: () => false,
			preload: () => new Promise(() => undefined),
		});
		void router.navigate("/leaf/course_1");
		window.dispatchEvent(new PopStateEvent("popstate"));
		await vi.advanceTimersByTimeAsync(READY_TIMEOUT_MS + 1);
		expect(visited).toEqual([]);
		uninstall();
	});

	it("换标签不拍照，新页面直接进来，挂着的状态随即收尾", async () => {
		const { native } = fakeNative();
		const { router, shown, uninstall } = setup();
		const bar = navBar("/sprout");
		rememberPress(bar.children[1]);
		await router.navigate("/branch");
		await settled();
		expect(shown).toEqual(["/branch"]);
		expect(native).not.toHaveBeenCalled();
		expect(isTravelling()).toBe(false);
		expect(document.documentElement.dataset.pageEntering).toBeUndefined();
		uninstall();
	});

	it("从控件进去会拍旧页面；中途再点别处，上一次立刻作废", async () => {
		const { native, skip } = fakeNative();
		const { router, shown, uninstall } = setup();
		rememberPress(control("button", "开始", document.body));
		await router.navigate("/leaf/1");
		await settled();
		expect(native).toHaveBeenCalledTimes(1);
		expect(document.documentElement.dataset.travel).toBe("grow");
		expect(isTravelling()).toBe(true);
		await router.navigate("/canopy");
		await settled();
		expect(skip).toHaveBeenCalled();
		expect(shown.at(-1)).toBe("/canopy");
		await settled();
		expect(isTravelling()).toBe(false);
		uninstall();
	});

	it("过渡一直不结束时，到时限就跳过动画并收尾", async () => {
		vi.useFakeTimers();
		const { skip } = fakeNative();
		const { router, uninstall } = setup();
		rememberPress(control("button", "开始", document.body));
		void router.navigate("/leaf/1");
		await vi.advanceTimersByTimeAsync(0);
		expect(isTravelling()).toBe(true);
		await vi.advanceTimersByTimeAsync(TRAVEL_CEILING_MS + 10);
		expect(skip).toHaveBeenCalled();
		expect(isTravelling()).toBe(false);
		uninstall();
	});

	it("管理端不归这里管", async () => {
		const { router, shown, uninstall } = setup();
		await router.navigate("/admin/data");
		expect(shown).toEqual(["/admin/data"]);
		expect(isTravelling()).toBe(false);
		uninstall();
	});
});

describe("目标地址", () => {
	beforeEach(() =>
		window.history.replaceState(null, "", "/leaf/course_1?section_id=1.1"),
	);
	afterEach(() => window.history.replaceState(null, "", "/"));

	it("只改查询参数（叶茂点选小节）路径不变，不算换页；前进后退的步数没有路径", () => {
		expect(targetPathname("?section_id=1.2")).toBe("/leaf/course_1");
		expect(targetPathname({ search: "?section_id=1.2" })).toBe(
			"/leaf/course_1",
		);
		expect(targetPathname("/branch?x=1")).toBe("/branch");
		expect(targetPathname({ pathname: "/forest/course_1" })).toBe(
			"/forest/course_1",
		);
		expect(targetPathname(-1)).toBeNull();
	});
});
