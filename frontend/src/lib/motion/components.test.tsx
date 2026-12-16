import { act, render, renderHook, screen } from "@testing-library/react";
import { AnimatePresence } from "framer-motion";
import { afterEach, describe, expect, it, vi } from "vitest";
import { springTokens } from "../../styles/motion-tokens";
import { motionBudget } from "./budget";
import { resetMotionEnvironmentForTest } from "./environment";
import { Grow } from "./Grow";
import { MINIMAL_FADE } from "./index";
import { resetOriginsForTest } from "./origin";
import { PageStage } from "./PageStage";
import { forgetNavPress, rememberNavPress } from "./pageTravel";
import { holdStageWait, requestTurn, resetStageForTest } from "./stage";
import { installFakeWebAnimations } from "./testing/fakeWebAnimations";
import { useVerb } from "./useVerb";

afterEach(() => {
	resetMotionEnvironmentForTest();
	resetOriginsForTest();
	resetStageForTest();
	forgetNavPress();
	motionBudget.reset();
});

/** 等若干帧，让 framer-motion 写出第一批动画值。 */
async function nextFrames(count = 3) {
	await act(async () => {
		for (let i = 0; i < count; i += 1)
			await new Promise((r) => requestAnimationFrame(() => r(null)));
	});
}

describe("useVerb", () => {
	it("完整档：给出动词的进退场弹簧，姿态原样保留", () => {
		resetMotionEnvironmentForTest();
		const { result } = renderHook(() => useVerb("reveal"));
		expect(result.current.allowTransform).toBe(true);
		expect(result.current.enter).toEqual(springTokens.settle);
		expect(result.current.exit).toEqual(springTokens.leave);
		expect(result.current.pose({ opacity: 0, x: -40 })).toEqual({
			opacity: 0,
			x: -40,
		});
	});

	it("减少动效：只剩 120ms 透明度，姿态里的 transform 被裁掉", () => {
		resetMotionEnvironmentForTest({ reducedMotion: true });
		const { result } = renderHook(() => useVerb("grow"));
		expect(result.current.allowTransform).toBe(false);
		expect(result.current.enter).toEqual(MINIMAL_FADE);
		expect(result.current.pose({ opacity: 0, y: 8, scale: 0.96 })).toEqual({
			opacity: 0,
		});
		expect(result.current.pose({ x: -40 })).toEqual({});
	});
});

describe("Grow", () => {
	it("渲染子内容并带上类名；减少动效时同样可见", () => {
		resetMotionEnvironmentForTest({ reducedMotion: true });
		render(
			<AnimatePresence>
				<Grow className="leaf-grow">
					<p>正在生成</p>
				</Grow>
			</AnimatePresence>,
		);
		expect(screen.getByText("正在生成").parentElement?.className).toBe(
			"leaf-grow",
		);
	});

	it("完整档也能渲染（从 96% 长到原尺寸，变换原点在顶部）", () => {
		render(
			<Grow from={0.9}>
				<p>内容</p>
			</Grow>,
		);
		expect(screen.getByText("内容").parentElement?.style.transformOrigin).toBe(
			"top center",
		);
	});
});

describe("PageStage", () => {
	it("换页时旧页面立即卸载，只调用一次 onEnter；首屏不调用", () => {
		const onEnter = vi.fn();
		const { rerender } = render(
			<PageStage routeKey="/a" onEnter={onEnter}>
				<h1>页面 A</h1>
			</PageStage>,
		);
		expect(onEnter).not.toHaveBeenCalled();
		rerender(
			<PageStage routeKey="/b" onEnter={onEnter}>
				<h1>页面 B</h1>
			</PageStage>,
		);
		expect(screen.queryByRole("heading", { name: "页面 A" })).toBeNull();
		expect(screen.getByRole("heading", { name: "页面 B" })).toBeTruthy();
		expect(onEnter).toHaveBeenCalledTimes(1);
		rerender(
			<PageStage routeKey="/b" onEnter={onEnter}>
				<h1>页面 B</h1>
			</PageStage>,
		);
		expect(onEnter).toHaveBeenCalledTimes(1);
	});

	it("首屏直接就位，不从隐藏状态进入；换页后才进入", async () => {
		const { container, rerender } = render(
			<PageStage routeKey="/a">
				<p>首屏</p>
			</PageStage>,
		);
		await nextFrames();
		const first = container.firstElementChild as HTMLElement;
		expect(first.style.opacity).toBe("");
		rerender(
			<PageStage routeKey="/b">
				<p>第二页</p>
			</PageStage>,
		);
		await nextFrames();
		const second = container.firstElementChild as HTMLElement;
		expect(Number(second.style.opacity)).toBeLessThan(1);
		expect(second.style.transform).not.toContain("rotateY");
	});

	it("申请过翻页的换页以翻页进入，只用一次", async () => {
		const { container, rerender } = render(
			<PageStage routeKey="/forest">
				<p>测验</p>
			</PageStage>,
		);
		expect(requestTurn("chapter-complete")).toBe(true);
		rerender(
			<PageStage routeKey="/canopy">
				<p>成森</p>
			</PageStage>,
		);
		await nextFrames();
		const el = container.firstElementChild as HTMLElement;
		expect(el.style.transform).toContain("rotateY");
		expect(el.style.transformOrigin).toBe("left center");
		rerender(
			<PageStage routeKey="/leaf">
				<p>叶茂</p>
			</PageStage>,
		);
		await nextFrames();
		expect(
			(container.firstElementChild as HTMLElement).style.transform,
		).not.toContain("rotateY");
	});

	it("点了页面里的控件再换页：外壳从控件的矩形长成新页面，照片跟着走，只用一次", async () => {
		const waapi = installFakeWebAnimations();
		try {
			const { container, rerender } = render(
				<PageStage routeKey="/sprout">
					<p>萌芽</p>
				</PageStage>,
			);
			const card = document.createElement("section");
			card.className = "year-path";
			const link = document.createElement("a");
			link.href = "/branch";
			link.dataset.navFrom = ".year-path";
			link.textContent = "查看完整路径";
			card.appendChild(link);
			document.body.appendChild(card);
			card.getBoundingClientRect = () =>
				({ left: 100, top: 500, width: 400, height: 200 }) as DOMRect;
			rememberNavPress(link);
			card.remove();
			rerender(
				<PageStage routeKey="/branch">
					<p>繁枝</p>
				</PageStage>,
			);
			const shell = container.querySelector(".page-travel-shell");
			expect(shell).not.toBeNull();
			const ghost = container.querySelector("[data-morph-ghost]");
			// 照片是整张路径卡片（data-nav-from），不是那个小链接。
			expect(ghost?.tagName).toBe("SECTION");
			expect(ghost?.textContent).toBe("查看完整路径");
			const [first] = waapi.transformsOf(shell as Element);
			// jsdom 里页面可见区域是左上角 0×1 的一条：第一帧中心对准卡片中心（300, 600）。
			expect(first.keyframes[0].transform).toMatch(
				/^translate\(300px, 599\.5px\)/,
			);
			const stage = container.querySelector("[data-page-stage='/branch']");
			const fade = waapi.calls.find((c) => c.target === stage);
			expect(fade?.keyframes.map((k) => k.opacity)).toEqual([0, 0, 1]);
			waapi.finishAll();
			await nextFrames();
			expect(container.querySelector("[data-page-travel]")).toBeNull();
			rerender(
				<PageStage routeKey="/canopy">
					<p>成森</p>
				</PageStage>,
			);
			expect(container.querySelector(".page-travel-shell")).toBeNull();
		} finally {
			waapi.restore();
		}
	});

	it("点了导航标签再换页：新页面从标签所在的方向滑进来", () => {
		const waapi = installFakeWebAnimations();
		try {
			const { container, rerender } = render(
				<PageStage routeKey="/sprout">
					<p>萌芽</p>
				</PageStage>,
			);
			const bar = document.createElement("div");
			for (const path of ["/sprout", "/branch", "/leaf"]) {
				const tab = document.createElement("a");
				tab.href = path;
				tab.dataset.navTab = "";
				if (path === "/sprout") tab.setAttribute("aria-current", "page");
				bar.appendChild(tab);
			}
			document.body.appendChild(bar);
			rememberNavPress(bar.children[2]);
			bar.remove();
			rerender(
				<PageStage routeKey="/leaf">
					<p>叶茂</p>
				</PageStage>,
			);
			const stage = container.querySelector("[data-page-stage='/leaf']");
			const [slide] = waapi.transformsOf(stage as Element);
			expect(slide.keyframes[0].transform).toBe("translateX(72px)");
			expect(slide.keyframes.at(-1)?.transform).toBe("translateX(0px)");
			expect(container.querySelector(".page-travel-shell")).toBeNull();
		} finally {
			waapi.restore();
		}
	});

	it("有表面打开时最内层页面层略缩，关闭后复原；外层不响应", async () => {
		const { container } = render(
			<PageStage routeKey="outer" reactsToWait={false}>
				<PageStage routeKey="/forest" className="inner">
					<p>测验</p>
				</PageStage>
			</PageStage>,
		);
		const outer = container.firstElementChild as HTMLElement;
		const inner = container.querySelector(".inner") as HTMLElement;
		let release: () => void = () => undefined;
		act(() => {
			release = holdStageWait();
		});
		await nextFrames(30);
		expect(inner.style.transform).toContain("scale");
		expect(outer.style.transform).toBe("");
		act(() => release());
		await nextFrames(30);
		expect(
			inner.style.transform === "none" || inner.style.transform === "",
		).toBe(true);
	});

	it("等待中换页（结果面板里点“返回雨林”）：等待结束不去动新页面，翻页不被盖掉", async () => {
		const { container, rerender } = render(
			<PageStage routeKey="/forest">
				<p>测验</p>
			</PageStage>,
		);
		let release: () => void = () => undefined;
		act(() => {
			release = holdStageWait();
		});
		await nextFrames(30);
		expect(requestTurn("chapter-complete")).toBe(true);
		rerender(
			<PageStage routeKey="/canopy">
				<p>成森</p>
			</PageStage>,
		);
		act(() => release());
		await nextFrames();
		const el = container.firstElementChild as HTMLElement;
		expect(el.style.transform).toContain("rotateY");
		expect(el.style.transform).not.toContain("scale");
	});

	it("减少动效与管理端变体都能渲染内容", () => {
		resetMotionEnvironmentForTest({ reducedMotion: true });
		const { container } = render(
			<PageStage routeKey="/x" variant="admin" className="stage">
				<p>管理端页面</p>
			</PageStage>,
		);
		expect(container.querySelector(".stage")?.textContent).toBe("管理端页面");
	});
});
