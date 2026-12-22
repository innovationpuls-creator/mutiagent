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
import { holdStageWait, requestTurn, resetStageForTest } from "./stage";
import { useVerb } from "./useVerb";
import {
	beginTravelForTest,
	isTravelling,
	resetViewTravelForTest,
} from "./viewTravel";

afterEach(() => {
	resetMotionEnvironmentForTest();
	resetOriginsForTest();
	resetStageForTest();
	resetViewTravelForTest();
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

	it("视图过渡进行中，“显现”的起始姿态直接就位；其他动词不受影响", () => {
		const end = beginTravelForTest();
		const reveal = renderHook(() => useVerb("reveal")).result.current;
		const press = renderHook(() => useVerb("press")).result.current;
		expect(reveal.pose({ opacity: 0, y: 16 })).toEqual({});
		expect(press.pose({ y: -2 })).toEqual({ y: -2 });
		end();
		expect(reveal.pose({ opacity: 0, y: 16 })).toEqual({ opacity: 0, y: 16 });
	});

	it("换页编排时由它决定进入方式，页面层不叠自己的进入动画；回到首屏那一页也照常进入", async () => {
		const page = (path: string) => (
			<PageStage routeKey={path}>
				<p>{path}</p>
			</PageStage>
		);
		const { container, rerender } = render(page("/sprout"));
		for (const path of ["/branch", "/sprout"]) {
			beginTravelForTest(path);
			rerender(page(path));
			await nextFrames();
			const el = container.firstElementChild as HTMLElement;
			expect(el.style.opacity).toBe("");
			expect(el.style.transform).toBe("");
			// 页面层接住了这一次：换页随进入动画收尾，不用等时限。
			expect(isTravelling()).toBe(false);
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

	it("等待中换页（结果面板里点“去成森看点亮”）：等待结束不去动新页面，翻页不被盖掉", async () => {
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
