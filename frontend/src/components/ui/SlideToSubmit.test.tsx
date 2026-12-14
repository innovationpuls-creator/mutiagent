import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { resetMotionEnvironmentForTest } from "../../lib/motion/environment";
import { SlideToSubmit } from "./SlideToSubmit";

beforeAll(() => {
	// jsdom 没有 PointerEvent：用 MouseEvent 补上 pointerId，clientX 才能传进来。
	if (!("PointerEvent" in window)) {
		class PointerEventPolyfill extends MouseEvent {
			readonly pointerId: number;
			constructor(type: string, init: PointerEventInit = {}) {
				super(type, init);
				this.pointerId = init.pointerId ?? 0;
			}
		}
		Object.assign(window, { PointerEvent: PointerEventPolyfill });
	}
});

afterEach(() => {
	cleanup();
	resetMotionEnvironmentForTest();
});

/** jsdom 没有布局：给轨道和滑块一组尺寸，行程 = 300 - 40 - 2×4 = 252。 */
function layout() {
	const thumb = screen.getByRole("button", { name: "提交测验" });
	const track = thumb.parentElement as HTMLElement;
	Object.defineProperty(track, "clientWidth", {
		value: 300,
		configurable: true,
	});
	Object.defineProperty(thumb, "offsetWidth", {
		value: 40,
		configurable: true,
	});
	Object.defineProperty(thumb, "offsetLeft", { value: 4, configurable: true });
	return thumb;
}

function drag(thumb: HTMLElement, dx: number) {
	fireEvent.pointerDown(thumb, { pointerId: 1, button: 0, clientX: 10 });
	fireEvent.pointerMove(thumb, { pointerId: 1, clientX: 10 + dx });
	fireEvent.pointerUp(thumb, { pointerId: 1, clientX: 10 + dx });
}

function setup(props: Partial<Parameters<typeof SlideToSubmit>[0]> = {}) {
	const onSubmit = vi.fn();
	const view = render(
		<SlideToSubmit
			label="提交测验"
			origin="forest-submit"
			onSubmit={onSubmit}
			{...props}
		/>,
	);
	return { onSubmit, thumb: layout(), view };
}

describe("SlideToSubmit", () => {
	it("拖过 80% 松手提交；不到 80% 不提交", () => {
		const { onSubmit, thumb } = setup();
		drag(thumb, 190); // 190 / 252 ≈ 75%
		expect(onSubmit).not.toHaveBeenCalled();
		drag(thumb, 210); // ≈ 83%
		expect(onSubmit).toHaveBeenCalledTimes(1);
	});

	it("键盘（click detail=0）直接提交；鼠标点按只是提示、不提交", () => {
		const { onSubmit, thumb } = setup();
		fireEvent.click(thumb, { detail: 1 });
		expect(onSubmit).not.toHaveBeenCalled();
		fireEvent.click(thumb, { detail: 0 });
		expect(onSubmit).toHaveBeenCalledTimes(1);
	});

	it("禁用时显示原因，提交中显示步骤并标记忙碌；都不能再提交", () => {
		const { onSubmit, thumb, view } = setup({
			disabled: true,
			disabledText: "还有 2 题未作答",
		});
		expect(screen.getByText("还有 2 题未作答")).toBeTruthy();
		expect((thumb as HTMLButtonElement).disabled).toBe(true);
		view.rerender(
			<SlideToSubmit
				label="提交测验"
				origin="forest-submit"
				onSubmit={onSubmit}
				busy
				busyText="正在批改你的答案…"
			/>,
		);
		expect(screen.getByText("正在批改你的答案…")).toBeTruthy();
		expect(thumb.getAttribute("aria-busy")).toBe("true");
		fireEvent.click(thumb, { detail: 0 });
		expect(onSubmit).not.toHaveBeenCalled();
	});

	it("是结果表面的起点控件", () => {
		const { thumb } = setup();
		expect(thumb.getAttribute("data-motion-origin")).toBe("forest-submit");
	});

	it("失败：滑块回到起点；轨道轻摇（减少动效时不摇）", async () => {
		const { thumb, view, onSubmit } = setup();
		drag(thumb, 240);
		const track = thumb.parentElement as HTMLElement;
		view.rerender(
			<SlideToSubmit
				label="提交测验"
				origin="forest-submit"
				onSubmit={onSubmit}
				failureKey={1}
			/>,
		);
		await act(async () => {
			await new Promise((r) => requestAnimationFrame(() => r(null)));
		});
		expect(thumb.style.transform).not.toMatch(/translateX\((?!0px\))/);
		expect(track.style.transform).toMatch(/translateX/);

		view.unmount();
		resetMotionEnvironmentForTest({ reducedMotion: true });
		const second = setup();
		const track2 = second.thumb.parentElement as HTMLElement;
		second.view.rerender(
			<SlideToSubmit
				label="提交测验"
				origin="forest-submit"
				onSubmit={second.onSubmit}
				failureKey={1}
			/>,
		);
		await act(async () => {
			await new Promise((r) => requestAnimationFrame(() => r(null)));
		});
		expect(track2.style.transform).toBe("");
	});
});
