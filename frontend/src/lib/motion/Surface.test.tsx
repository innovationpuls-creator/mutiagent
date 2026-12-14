import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { motionBudget } from "./budget";
import { resetMotionEnvironmentForTest } from "./environment";
import { captureOrigin, resetOriginsForTest } from "./origin";
import { Surface } from "./Surface";
import { resetStageForTest, useStageWaiting } from "./stage";

afterEach(() => {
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
	it("从起点出发：第一帧带位移与缩放；打开期间页面层等待，占用主运动预算", async () => {
		captureOrigin("submit", originButton());
		render(<Harness open />);
		const dialog = screen.getByRole("dialog", { name: "测验结果" });
		expect(dialog.parentElement).toBe(document.body);
		await frames(1);
		const panel = dialog.querySelector(".panel") as HTMLElement;
		expect(panel.style.transform).toMatch(/translate|scale/);
		expect(screen.getByTestId("wait").textContent).toBe("true");
		expect(motionBudget.activeMajorCount()).toBe(1);
	});

	it("关闭后卸载、释放等待和预算", async () => {
		originButton();
		const { rerender } = render(<Harness open />);
		rerender(<Harness open={false} />);
		await frames(40);
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(screen.getByTestId("wait").textContent).toBe("false");
		expect(motionBudget.activeMajorCount()).toBe(0);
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
