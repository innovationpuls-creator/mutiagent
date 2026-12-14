import { renderHook } from "@testing-library/react";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { motionBudget } from "./budget";
import {
	captureOrigin,
	flipFrom,
	ORIGIN_TTL_MS,
	originProps,
	peekElementRect,
	RISE_MIN_SCALE,
	resetOriginsForTest,
	takeOrigin,
} from "./origin";
import {
	holdStageWait,
	requestTurn,
	resetStageForTest,
	TURN_TTL_MS,
	takeTurn,
	useStageWaiting,
} from "./stage";

afterEach(() => {
	resetStageForTest();
	resetOriginsForTest();
	motionBudget.reset();
	document.body.innerHTML = "";
});

function box(x: number, y: number, width: number, height: number) {
	const el = document.createElement("button");
	el.getBoundingClientRect = () =>
		({
			left: x,
			top: y,
			width,
			height,
			right: x + width,
			bottom: y + height,
		}) as DOMRect;
	document.body.append(el);
	return el;
}

describe("翻页申请", () => {
	it("里程碑在有效期内只能取走一次", () => {
		expect(requestTurn("chapter-complete", 0)).toBe(true);
		expect(takeTurn(TURN_TTL_MS - 1)).toBe("chapter-complete");
		expect(takeTurn(TURN_TTL_MS - 1)).toBeNull();
	});

	it("过期作废；未登记的里程碑被预算拒绝并清除旧申请", () => {
		requestTurn("login-to-sprout", 0);
		expect(takeTurn(TURN_TTL_MS + 1)).toBeNull();
		const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		requestTurn("chapter-complete", 0);
		expect(requestTurn("open-settings", 0)).toBe(false);
		expect(takeTurn(1)).toBeNull();
		warn.mockRestore();
	});
});

describe("页面等待", () => {
	it("任一持有者存在即等待；重复释放无副作用", () => {
		const { result } = renderHook(() => useStageWaiting());
		expect(result.current).toBe(false);
		let a: () => void = () => undefined;
		let b: () => void = () => undefined;
		act(() => {
			a = holdStageWait();
			b = holdStageWait();
		});
		expect(result.current).toBe(true);
		act(() => {
			a();
			a();
		});
		expect(result.current).toBe(true);
		act(() => b());
		expect(result.current).toBe(false);
	});
});

describe("起点登记", () => {
	it("点击记下矩形，有效期内取走一次", () => {
		const el = box(10, 20, 100, 40);
		captureOrigin("quiz", el, 0);
		expect(takeOrigin("quiz", ORIGIN_TTL_MS)).toEqual({
			x: 10,
			y: 20,
			width: 100,
			height: 40,
		});
		expect(takeOrigin("quiz", ORIGIN_TTL_MS)).toBeNull();
		captureOrigin("quiz", el, 0);
		expect(takeOrigin("quiz", ORIGIN_TTL_MS + 1)).toBeNull();
	});

	it("originProps 在点击时登记，并能按 id 找回控件当前位置", () => {
		const el = box(0, 0, 50, 50);
		const props = originProps("forest-submit");
		el.setAttribute("data-motion-origin", props["data-motion-origin"]);
		props.onClickCapture({ currentTarget: el });
		expect(takeOrigin("forest-submit")).not.toBeNull();
		expect(peekElementRect("forest-submit")).toEqual({
			x: 0,
			y: 0,
			width: 50,
			height: 50,
		});
		expect(peekElementRect("missing")).toBeNull();
	});

	it("FLIP：中心对齐，缩放按宽度比并限制在 [min, 1]", () => {
		const target = { x: 0, y: 0, width: 800, height: 600 };
		const from = flipFrom({ x: 700, y: 500, width: 80, height: 40 }, target);
		expect(from.x).toBe(740 - 400);
		expect(from.y).toBe(520 - 300);
		// 默认下限 RISE_MIN_SCALE（0.7）：小控件也从 70% 起步（MQ-2）。
		expect(from.scale).toBe(RISE_MIN_SCALE);
		expect(
			flipFrom({ x: 0, y: 0, width: 640, height: 300 }, target).scale,
		).toBe(0.8);
		expect(
			flipFrom({ x: 0, y: 0, width: 400, height: 300 }, target, 0.2).scale,
		).toBe(0.5);
		expect(flipFrom(target, { ...target, width: 0 }).scale).toBe(1);
	});
});
