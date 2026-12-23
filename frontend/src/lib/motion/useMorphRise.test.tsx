import { act, cleanup, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { motionBudget } from "./budget";
import { resetMotionEnvironmentForTest } from "./environment";
import { resetStageForTest, useStageWaiting } from "./stage";
import { installFakeWebAnimations } from "./testing/fakeWebAnimations";
import { type CollapseAnimator, useMorphRise } from "./useMorphRise";

let waapi: ReturnType<typeof installFakeWebAnimations>;
let collapseWith: CollapseAnimator | null = null;

beforeEach(() => {
	waapi = installFakeWebAnimations();
	collapseWith = null;
});

afterEach(() => {
	cleanup();
	waapi.restore();
	resetMotionEnvironmentForTest();
	resetStageForTest();
	motionBudget.reset();
});

/** 收起时在右下角（AI 角色），展开时在屏幕中间。 */
const RECTS = {
	WIDGET: { x: 1180, y: 700, left: 1180, top: 700, width: 64, height: 64 },
	EXPANDED: { x: 340, y: 120, left: 340, top: 120, width: 600, height: 560 },
} as const;

function Widget({
	state,
	origin,
}: {
	state: keyof typeof RECTS;
	origin?: HTMLElement | null;
}) {
	const ref = useRef<HTMLDivElement>(null);
	const host = useRef<HTMLDivElement>(null);
	useMorphRise(ref, state, "EXPANDED", {
		origin: origin === undefined ? undefined : () => origin,
		contentSelector: ".content",
		ghostHost: () => host.current,
		backdrop: () => null,
		registerCollapse: (animate) => {
			collapseWith = animate;
			return () => {
				if (collapseWith === animate) collapseWith = null;
			};
		},
	});
	const waiting = useStageWaiting();
	return (
		<div ref={host}>
			<div
				data-testid="morph"
				data-waiting={waiting}
				ref={(el) => {
					ref.current = el;
					if (el)
						el.getBoundingClientRect = () => ({ ...RECTS[state] }) as DOMRect;
				}}
			>
				{state === "EXPANDED" ? (
					<div className="content">
						对话
						<input aria-label="输入框" />
					</div>
				) : (
					"眼睛"
				)}
			</div>
		</div>
	);
}

async function frames(count = 3) {
	await act(async () => {
		for (let i = 0; i < count; i += 1)
			await new Promise((r) => requestAnimationFrame(() => r(null)));
	});
}

describe("useMorphRise：对话由 AI 角色长成、收起缩回 AI 角色", () => {
	it("展开第一帧就是 AI 角色的位置和大小（不等比缩放），占用主角预算，页面层等待", async () => {
		const { getByTestId, rerender, container } = render(
			<Widget state="WIDGET" />,
		);
		rerender(<Widget state="EXPANDED" />);
		const el = getByTestId("morph");
		const [shell] = waapi.transformsOf(el);
		// 角色中心 (1212, 732)，对话框中心 (640, 400)；宽 64/600、高 64/560。
		expect(shell.keyframes[0].transform).toBe(
			`translate(572px, 332px) scale(${64 / 600}, ${64 / 560})`,
		);
		expect(shell.keyframes.at(-1)?.transform).toBe(
			"translate(0px, 0px) scale(1, 1)",
		);
		// AI 角色的照片跟着长大、淡出；对话内容后半程淡入。
		expect(container.querySelector("[data-morph-ghost]")?.textContent).toBe(
			"眼睛",
		);
		expect(motionBudget.activeMajorCount()).toBe(1);
		await frames();
		expect(el.dataset.waiting).toBe("true");
	});

	it("收起先缩回 AI 角色，播完才真正切换状态", async () => {
		const { getByTestId, rerender } = render(<Widget state="WIDGET" />);
		rerender(<Widget state="EXPANDED" />);
		waapi.finishAll();
		await frames(1);
		let committed = false;
		act(() => {
			collapseWith?.(() => {
				committed = true;
			});
		});
		const el = getByTestId("morph");
		const close = waapi.transformsOf(el).at(-1);
		expect(close?.keyframes.at(-1)?.transform).toBe(
			`translate(572px, 332px) scale(${64 / 600}, ${64 / 560})`,
		);
		expect(committed).toBe(false);
		await act(async () => {
			waapi.finishAll();
			await Promise.resolve();
		});
		await frames(1);
		expect(committed).toBe(true);
	});

	it("收起一开始页面就回到原样；途中又点打开则长回去，不停在缩小的样子", async () => {
		const { getByTestId, rerender } = render(<Widget state="WIDGET" />);
		rerender(<Widget state="EXPANDED" />);
		waapi.finishAll();
		await frames(1);
		const el = getByTestId("morph");
		act(() => collapseWith?.(() => false));
		expect(el.dataset.waiting).toBe("false");
		const shrink = waapi.transformsOf(el).at(-1);
		await act(async () => {
			waapi.finishAll();
			await Promise.resolve();
		});
		await frames(1);
		const back = waapi.transformsOf(el).at(-1);
		expect(back).not.toBe(shrink);
		expect(back?.keyframes.at(-1)?.transform).toBe(
			"translate(0px, 0px) scale(1, 1)",
		);
		expect(el.parentElement?.dataset.leaving).toBeUndefined();
		expect(el.dataset.waiting).toBe("true");
	});

	it("收起一开始对话就停用，键盘进不去；途中又打开则恢复并还回焦点", async () => {
		const { getByTestId, getByLabelText, rerender } = render(
			<Widget state="WIDGET" />,
		);
		rerender(<Widget state="EXPANDED" />);
		waapi.finishAll();
		await frames(1);
		const input = getByLabelText("输入框");
		input.focus();
		act(() => collapseWith?.(() => false));
		expect(getByTestId("morph").hasAttribute("inert")).toBe(true);
		expect(document.activeElement).not.toBe(input);
		await act(async () => {
			waapi.finishAll();
			await Promise.resolve();
		});
		await frames(1);
		expect(getByTestId("morph").hasAttribute("inert")).toBe(false);
		expect(document.activeElement).toBe(input);
	});

	it("遮罩挡住页面角色时仍缩回本次打开的入口", async () => {
		const mascot = document.createElement("button");
		mascot.textContent = "页面角色";
		mascot.getBoundingClientRect = () =>
			({
				x: 100,
				y: 100,
				left: 100,
				top: 100,
				width: 112,
				height: 112,
			}) as DOMRect;
		document.body.appendChild(mascot);
		const { getByTestId, rerender, container } = render(
			<Widget state="WIDGET" origin={mascot} />,
		);
		rerender(<Widget state="EXPANDED" origin={mascot} />);
		const el = getByTestId("morph");
		const at = `translate(-484px, -244px) scale(${112 / 600}, ${112 / 560})`;
		expect(waapi.transformsOf(el)[0].keyframes[0].transform).toBe(at);
		expect(container.querySelector("[data-morph-ghost]")?.textContent).toBe(
			"页面角色",
		);
		rerender(<Widget state="EXPANDED" origin={null} />);
		waapi.finishAll();
		await frames(1);
		let committed = false;
		act(() =>
			collapseWith?.(() => {
				committed = true;
			}),
		);
		expect(waapi.transformsOf(el).at(-1)?.keyframes.at(-1)?.transform).toBe(at);
		expect(committed).toBe(false);
		await act(async () => {
			waapi.finishAll();
			await Promise.resolve();
		});
		await frames(1);
		expect(committed).toBe(true);
		rerender(<Widget state="WIDGET" origin={null} />);
		expect(mascot.style.opacity).toBe("");
		expect(mascot.dataset.morphHidden).toBeUndefined();
		mascot.remove();
	});

	it("首屏就是展开态（刷新后恢复对话）：不播放", () => {
		const { getByTestId } = render(<Widget state="EXPANDED" />);
		expect(waapi.transformsOf(getByTestId("morph"))).toEqual([]);
		expect(motionBudget.activeMajorCount()).toBe(0);
	});

	it("减少动效：只淡入，不位移", () => {
		resetMotionEnvironmentForTest({ reducedMotion: true });
		const { getByTestId, rerender } = render(<Widget state="WIDGET" />);
		rerender(<Widget state="EXPANDED" />);
		const el = getByTestId("morph");
		expect(waapi.transformsOf(el)).toEqual([]);
		expect(waapi.calls.some((c) => c.target === el)).toBe(true);
	});

	it("已有主角在动（预算占满）：降级为淡入", () => {
		const release = motionBudget.acquireMajor("turn");
		const { getByTestId, rerender } = render(<Widget state="WIDGET" />);
		rerender(<Widget state="EXPANDED" />);
		expect(waapi.transformsOf(getByTestId("morph"))).toEqual([]);
		release?.();
	});
});
