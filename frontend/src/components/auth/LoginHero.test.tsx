import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	degradeTier,
	resetMotionEnvironmentForTest,
} from "../../lib/motion/environment";
import {
	beginTravelForTest,
	resetViewTravelForTest,
} from "../../lib/motion/viewTravel";
import { HOLD_MS, LoginDemo, STEP_MS } from "./LoginDemo";
import { LoginHero } from "./LoginHero";

afterEach(() => {
	cleanup();
	vi.useRealTimers();
	resetMotionEnvironmentForTest();
	resetViewTravelForTest();
});

const states = () =>
	[...document.querySelectorAll<HTMLElement>(".login-step")].map(
		(el) => el.dataset.state,
	);

describe("LoginDemo", () => {
	it("完整档：一次只有一步在做，做完的依次摆出产出，全部做完停一会再重来", () => {
		vi.useFakeTimers();
		resetMotionEnvironmentForTest();
		render(<LoginDemo />);
		expect(states()).toEqual(["active", "pending", "pending"]);
		act(() => vi.advanceTimersByTime(STEP_MS));
		expect(states()).toEqual(["done", "active", "pending"]);
		act(() => vi.advanceTimersByTime(STEP_MS * 2));
		expect(states()).toEqual(["done", "done", "done"]);
		act(() => vi.advanceTimersByTime(HOLD_MS));
		expect(states()).toEqual(["active", "pending", "pending"]);
		expect(
			document.querySelectorAll('.login-step[aria-current="step"]'),
		).toHaveLength(1);
	});

	it("减少动效：直接是全部做完的终态，不计时、没有进度条", () => {
		vi.useFakeTimers();
		resetMotionEnvironmentForTest({ reducedMotion: true });
		render(<LoginDemo />);
		expect(states()).toEqual(["done", "done", "done"]);
		expect(vi.getTimerCount()).toBe(0);
		expect(document.querySelector(".login-step-progress")).toBeNull();
		expect(screen.getByText("大一下 · 数据结构")).toBeTruthy();
	});

	it("播放途中降档：落到终态，不停在半截", () => {
		vi.useFakeTimers();
		resetMotionEnvironmentForTest();
		render(<LoginDemo />);
		act(() => vi.advanceTimersByTime(STEP_MS));
		act(() => degradeTier("lite"));
		expect(states()).toEqual(["done", "done", "done"]);
		expect(vi.getTimerCount()).toBe(0);
	});
});

describe("LoginHero", () => {
	it("标题按意群断行，读屏读到的是完整一句", () => {
		render(<LoginHero />);
		expect(
			screen.getByRole("heading", {
				level: 1,
				name: "从一句轻声的提问，到一张自然舒展的学习地图。",
			}),
		).toBeTruthy();
		expect(screen.getAllByRole("listitem").length).toBeGreaterThan(5);
	});

	it("由换页过渡带进来时不再叠一层自己的进场", () => {
		const end = beginTravelForTest();
		const { container } = render(<LoginHero />);
		end();
		expect(container.querySelector(".login-hero.is-still")).toBeTruthy();
	});
});
