import { afterEach, describe, expect, it } from "vitest";
import {
	heroSource,
	planTravel,
	rememberPress,
	resetViewTravelForTest,
	type TravelPress,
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

describe("换页方向", () => {
	it("导航标签：按标签相对当前标签的方向横移；点所在标签算往回走", () => {
		const bar = navBar("/branch");
		const right = rememberPress(bar.children[2]) as TravelPress;
		expect(planTravel(right, false)).toMatchObject({
			kind: "tab",
			direction: 1,
		});
		const left = rememberPress(bar.children[0]) as TravelPress;
		expect(planTravel(left, false)).toMatchObject({
			kind: "tab",
			direction: -1,
		});
		const same = rememberPress(bar.children[1]) as TravelPress;
		expect(planTravel(same, false).kind).toBe("back");
	});

	it("页面里的控件：往里走，从按下处出发；标了返回的往回走；后退前进总是往回走", () => {
		const card = document.createElement("section");
		card.className = "year-path";
		const link = document.createElement("a");
		link.href = "/branch";
		link.dataset.navFrom = ".year-path";
		card.appendChild(link);
		document.body.appendChild(card);
		box(card, 100, 500, 400, 200);
		const press = rememberPress(link) as TravelPress;
		// 起点是整张卡片（data-nav-from），按下处是卡片中心。
		expect(press.origin).toBe(card);
		expect(planTravel(press, false)).toEqual({
			kind: "forward",
			direction: 0,
			point: { x: 300, y: 600 },
		});
		const back = document.createElement("button");
		back.dataset.travelKind = "back";
		document.body.appendChild(back);
		box(back, 0, 0);
		expect(planTravel(rememberPress(back), false).kind).toBe("back");
		expect(planTravel(press, true).kind).toBe("back");
		expect(planTravel(null, false).kind).toBe("forward");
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
