import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { motionBudget } from "./budget";
import { resetMotionEnvironmentForTest } from "./environment";
import { captureOrigin, resetOriginsForTest } from "./origin";
import { Surface } from "./Surface";
import { resetStageForTest, useStageWaiting } from "./stage";
import { installFakeWebAnimations } from "./testing/fakeWebAnimations";

let waapi: ReturnType<typeof installFakeWebAnimations>;
const realRect = Element.prototype.getBoundingClientRect;

beforeEach(() => {
	waapi = installFakeWebAnimations();
	// 表面落定在屏幕中间 600×400。
	Element.prototype.getBoundingClientRect = function rect(this: Element) {
		return this.classList.contains("panel")
			? ({
					x: 340,
					y: 200,
					left: 340,
					top: 200,
					width: 600,
					height: 400,
				} as DOMRect)
			: realRect.call(this);
	};
});

afterEach(() => {
	waapi.restore();
	Element.prototype.getBoundingClientRect = realRect;
	resetMotionEnvironmentForTest();
	resetStageForTest();
	resetOriginsForTest();
	motionBudget.reset();
	document.body.innerHTML = "";
});

async function frames(count = 3) {
	await act(async () => {
		for (let i = 0; i < count; i += 1)
			await new Promise((r) => requestAnimationFrame(() => r(null)));
	});
}

function originButton() {
	const el = document.createElement("button");
	el.dataset.motionOrigin = "submit";
	el.getBoundingClientRect = () =>
		({
			x: 600,
			y: 500,
			left: 600,
			top: 500,
			width: 120,
			height: 40,
			right: 720,
			bottom: 540,
		}) as DOMRect;
	document.body.append(el);
	return el;
}

function WaitProbe() {
	return <output data-testid="wait">{String(useStageWaiting())}</output>;
}

function Harness({ open }: { open: boolean }) {
	return (
		<>
			<WaitProbe />
			<Surface open={open} origin="submit" label="测验结果" className="panel">
				<button type="button">关闭</button>
			</Surface>
		</>
	);
}

describe("Surface（rise）", () => {
	it("起点控件长成表面：第一帧与起点重合（不等比缩放），起点隐藏；页面层等待，占用主运动预算", async () => {
		const button = originButton();
		captureOrigin("submit", button);
		render(<Harness open />);
		const dialog = screen.getByRole("dialog", { name: "测验结果" });
		expect(dialog.parentElement).toBe(document.body);
		const panel = dialog.querySelector(".panel") as HTMLElement;
		const [shell] = waapi.transformsOf(panel);
		// 按钮中心 (660, 520)、120×40；表面中心 (640, 400)、600×400。
		expect(shell.keyframes[0].transform).toBe(
			"translate(20px, 120px) scale(0.2, 0.1)",
		);
		expect(button.style.opacity).toBe("0");
		await frames(1);
		expect(screen.getByTestId("wait").textContent).toBe("true");
		expect(motionBudget.activeMajorCount()).toBe(1);
	});

	it("关闭时缩回起点控件，播完卸载，起点重新出现，释放等待和预算", async () => {
		const button = originButton();
		captureOrigin("submit", button);
		const { rerender } = render(<Harness open />);
		await act(async () => {
			waapi.finishAll();
			await Promise.resolve();
		});
		rerender(<Harness open={false} />);
		const panel = document.querySelector(".panel") as HTMLElement;
		const close = waapi.transformsOf(panel).at(-1);
		expect(close?.keyframes.at(-1)?.transform).toBe(
			"translate(20px, 120px) scale(0.2, 0.1)",
		);
		expect(screen.queryByRole("dialog")).not.toBeNull();
		await act(async () => {
			waapi.finishAll();
			await Promise.resolve();
		});
		await frames(3);
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(button.style.opacity).toBe("");
		expect(screen.getByTestId("wait").textContent).toBe("false");
		expect(motionBudget.activeMajorCount()).toBe(0);
	});

	it("关闭一开始就不挡点击；关到一半又打开，从此刻的样子长回去，不留下看不见的浮层", async () => {
		captureOrigin("submit", originButton());
		const { rerender } = render(<Harness open />);
		await act(async () => {
			waapi.finishAll();
			await Promise.resolve();
		});
		rerender(<Harness open={false} />);
		const dialog = screen.getByRole("dialog");
		expect(dialog.dataset.leaving).toBe("");
		rerender(<Harness open />);
		expect(dialog.dataset.leaving).toBeUndefined();
		const panel = dialog.querySelector(".panel") as HTMLElement;
		expect(waapi.transformsOf(panel).at(-1)?.keyframes.at(-1)?.transform).toBe(
			"translate(0px, 0px) scale(1, 1)",
		);
		await act(async () => {
			waapi.finishAll();
			await Promise.resolve();
		});
		await frames(2);
		expect(screen.getByRole("dialog")).toBe(dialog);
	});

	it("关闭一开始焦点就回到起点控件、浮层停用；中途重新打开则恢复", async () => {
		const button = originButton();
		captureOrigin("submit", button);
		const { rerender } = render(<Harness open />);
		const close = screen.getByRole("button", { name: "关闭" });
		close.focus();
		rerender(<Harness open={false} />);
		expect(close.closest("[inert]")).not.toBeNull();
		expect(document.activeElement).toBe(button);
		rerender(<Harness open />);
		expect(close.closest("[inert]")).toBeNull();
		expect(document.activeElement).toBe(close);
	});

	it("减少动效或预算已被占用时只淡入，不动 transform", async () => {
		resetMotionEnvironmentForTest({ reducedMotion: true });
		captureOrigin("submit", originButton());
		render(<Harness open />);
		await frames(2);
		const panel = screen
			.getByRole("dialog")
			.querySelector(".panel") as HTMLElement;
		expect(
			panel.style.transform === "" || panel.style.transform === "none",
		).toBe(true);

		document.body.innerHTML = "";
		resetMotionEnvironmentForTest();
		const busy = motionBudget.acquireMajor("other");
		render(<Harness open />);
		await frames(2);
		const p2 = screen
			.getByRole("dialog")
			.querySelector(".panel") as HTMLElement;
		expect(p2.style.transform === "" || p2.style.transform === "none").toBe(
			true,
		);
		busy?.();
	});
});
