import { render, renderHook, screen } from "@testing-library/react";
import { AnimatePresence } from "framer-motion";
import { afterEach, describe, expect, it, vi } from "vitest";
import { springTokens } from "../../styles/motion-tokens";
import { resetMotionEnvironmentForTest } from "./environment";
import { Grow } from "./Grow";
import { MINIMAL_FADE } from "./index";
import { PageStage } from "./PageStage";
import { useVerb } from "./useVerb";

afterEach(() => resetMotionEnvironmentForTest());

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

	it("首屏直接就位，不从隐藏状态进入；换页后才进入", () => {
		const { container, rerender } = render(
			<PageStage routeKey="/a">
				<p>首屏</p>
			</PageStage>,
		);
		const first = container.firstElementChild as HTMLElement;
		expect(first.style.opacity).not.toBe("0");
		rerender(
			<PageStage routeKey="/b">
				<p>第二页</p>
			</PageStage>,
		);
		const second = container.firstElementChild as HTMLElement;
		expect(second.style.opacity).toBe("0");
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
