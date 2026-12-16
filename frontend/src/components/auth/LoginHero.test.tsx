import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetMotionEnvironmentForTest } from "../../lib/motion/environment";
import {
	beginTravelForTest,
	resetViewTravelForTest,
} from "../../lib/motion/viewTravel";
import { GROW_MS, STAGE_ENDS, stageAt } from "./grove";
import { LoginHero } from "./LoginHero";

/** jsdom 没有 WebGL：三维场景换成记录调用的替身。 */
const scene = vi.hoisted(() => ({
	renders: [] as { time: number; wind: number }[],
	disposed: 0,
}));
vi.mock("./grove3d/groveScene", () => ({
	createGrove: () => ({
		render: (time: number, wind: number) => scene.renders.push({ time, wind }),
		resize: () => {},
		dispose: () => {
			scene.disposed++;
		},
		ready: Promise.resolve(),
	}),
}));

type Watch = { cb: (entries: { isIntersecting: boolean }[]) => void };
let watches: Watch[] = [];

beforeEach(() => {
	scene.renders = [];
	scene.disposed = 0;
	watches = [];
	vi.stubGlobal(
		"IntersectionObserver",
		class {
			constructor(cb: Watch["cb"]) {
				watches.push({ cb });
			}
			observe() {}
			disconnect() {}
		},
	);
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			disconnect() {}
		},
	);
	vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
		width: 600,
		height: 400,
	} as DOMRect);
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	resetMotionEnvironmentForTest();
	resetViewTravelForTest();
});

const stages = () =>
	[...document.querySelectorAll<HTMLElement>(".login-stages li")]
		.map((el) => el.dataset.state?.[0])
		.join("");

describe("树林时间轴", () => {
	it("五个阶段按时刻依次推进，长成之后停在成森", () => {
		expect(stageAt(0)).toBe(0);
		expect(stageAt(STAGE_ENDS[0])).toBe(1);
		expect(stageAt(STAGE_ENDS[2] - 1)).toBe(2);
		expect(stageAt(STAGE_ENDS[3])).toBe(4);
		expect(stageAt(GROW_MS * 3)).toBe(4);
	});
});

describe("LoginHero", () => {
	it("标题按意群断行，读屏读到的是完整一句；五个阶段都列出", () => {
		render(<LoginHero />);
		expect(
			screen.getByRole("heading", {
				level: 1,
				name: "一句提问，长成一片森林。",
			}),
		).toBeTruthy();
		expect(
			screen.getByRole("region", { name: "登录后的五个阶段" }),
		).toBeTruthy();
		expect(document.querySelectorAll(".login-stages li")).toHaveLength(5);
	});

	it("完整档：进入视口才开始长，阶段名跟着生长依次点亮", async () => {
		resetMotionEnvironmentForTest();
		let now = 0;
		const frames: FrameRequestCallback[] = [];
		vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
			frames.push(cb);
			return frames.length;
		});
		vi.stubGlobal("cancelAnimationFrame", () => {});
		render(<LoginHero />);
		await waitFor(() => expect(watches.length).toBe(1));
		expect(stages()).toBe("ppppp");
		act(() => watches[0].cb([{ isIntersecting: true }]));
		const step = (ms: number) =>
			act(() => {
				now += ms;
				for (const cb of frames.splice(0)) cb(now);
			});
		step(16);
		for (let t = 0; t < STAGE_ENDS[1] + 100; t += 50) step(50);
		expect(stages()).toBe("ddapp");
		for (let t = 0; t < GROW_MS; t += 50) step(50);
		expect(stages()).toBe("dddda");
		expect(scene.renders.at(-1)?.wind).toBe(1);
	});

	it("减少动效：画一张长成后的静止画面，不起动画循环，阶段全部点亮", async () => {
		resetMotionEnvironmentForTest({ reducedMotion: true });
		const raf = vi.fn();
		vi.stubGlobal("requestAnimationFrame", raf);
		render(<LoginHero />);
		await waitFor(() => expect(scene.renders.length).toBeGreaterThan(0));
		expect(scene.renders[0]).toEqual({ time: GROW_MS + 2000, wind: 0 });
		expect(stages()).toBe("dddda");
		expect(raf).not.toHaveBeenCalled();
	});

	it("离开登录页时释放三维场景", async () => {
		const { unmount } = render(<LoginHero />);
		await waitFor(() =>
			expect(
				document.querySelector(".login-grove-canvas.is-ready"),
			).toBeTruthy(),
		);
		unmount();
		expect(scene.disposed).toBe(1);
	});

	it("由换页过渡带进来时不再叠一层自己的进场", () => {
		const end = beginTravelForTest();
		const { container } = render(<LoginHero />);
		end();
		expect(container.querySelector(".login-hero.is-still")).toBeTruthy();
	});
});
