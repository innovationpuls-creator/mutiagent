import { act, cleanup, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { motionBudget } from "./budget";
import { resetMotionEnvironmentForTest } from "./environment";
import { resetStageForTest, useStageWaiting } from "./stage";
import { useMorphRise } from "./useMorphRise";

afterEach(() => {
	cleanup();
	resetMotionEnvironmentForTest();
	resetStageForTest();
	motionBudget.reset();
});

/** 收起时在右下角（AI 角色），展开时在屏幕中间。 */
const RECTS = {
	WIDGET: { left: 1180, top: 700, width: 64, height: 64 },
	EXPANDED: { left: 340, top: 120, width: 600, height: 560 },
} as const;

function Widget({ state }: { state: keyof typeof RECTS }) {
	const ref = useRef<HTMLDivElement>(null);
	useMorphRise(ref, state, "EXPANDED");
	const waiting = useStageWaiting();
	return (
		<div
			data-testid="morph"
			data-waiting={waiting}
			ref={(el) => {
				ref.current = el;
				if (el)
					el.getBoundingClientRect = () => ({ ...RECTS[state] }) as DOMRect;
			}}
		/>
	);
}

async function frames(count = 3) {
	await act(async () => {
		for (let i = 0; i < count; i += 1)
			await new Promise((r) => requestAnimationFrame(() => r(null)));
	});
}

describe("useMorphRise：对话从 AI 角色升起", () => {
	it("展开时从 AI 角色的位置出发（平移 + 缩放），占用一个主角预算，页面层进入等待", async () => {
		const { getByTestId, rerender } = render(<Widget state="WIDGET" />);
		rerender(<Widget state="EXPANDED" />);
		const el = getByTestId("morph");
		// 起始姿态同步写入：第一帧就在 AI 角色处。
		expect(el.style.transform).toMatch(/translateX\((?!0px)/);
		expect(el.style.transform).toContain("scale(0.7)");
		expect(motionBudget.activeMajorCount()).toBe(1);
		await frames();
		expect(el.dataset.waiting).toBe("true");
		rerender(<Widget state="WIDGET" />);
		await frames();
		expect(el.dataset.waiting).toBe("false");
	});

	it("首屏就是展开态（刷新后恢复对话）：不播放", () => {
		const { getByTestId } = render(<Widget state="EXPANDED" />);
		expect(getByTestId("morph").style.transform).toBe("");
		expect(motionBudget.activeMajorCount()).toBe(0);
	});

	it("减少动效：只淡入，不位移", () => {
		resetMotionEnvironmentForTest({ reducedMotion: true });
		const { getByTestId, rerender } = render(<Widget state="WIDGET" />);
		rerender(<Widget state="EXPANDED" />);
		const el = getByTestId("morph");
		expect(el.style.transform).toBe("");
		expect(el.style.opacity).toBe("0");
	});

	it("已有主角在动（预算占满）：降级为淡入", () => {
		const release = motionBudget.acquireMajor("turn");
		const { getByTestId, rerender } = render(<Widget state="WIDGET" />);
		rerender(<Widget state="EXPANDED" />);
		expect(getByTestId("morph").style.transform).toBe("");
		release?.();
	});
});
