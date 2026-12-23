import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

/** 每个用例拿一份全新的模块，模拟一次新的页面会话。 */
async function freshEnvironment() {
	vi.resetModules();
	return import("./environment");
}

function stubMatchMedia(matches: boolean) {
	let onChange: ((event: { matches: boolean }) => void) | null = null;
	vi.stubGlobal("matchMedia", (query: string) => ({
		matches,
		media: query,
		addEventListener: (
			_type: string,
			listener: (event: { matches: boolean }) => void,
		) => {
			onChange = listener;
		},
	}));
	return (next: boolean) => onChange?.({ matches: next });
}

function stubObserver(types: string[]) {
	const observed: Array<{ type: string }> = [];
	let callback:
		| ((list: { getEntries(): Array<{ duration: number }> }) => void)
		| null = null;
	class FakeObserver {
		static supportedEntryTypes = types;
		constructor(cb: typeof callback) {
			callback = cb;
		}
		observe(options: { type: string }) {
			observed.push(options);
		}
	}
	vi.stubGlobal("PerformanceObserver", FakeObserver);
	return {
		observed,
		emit: (durations: number[]) =>
			callback?.({
				getEntries: () => durations.map((duration) => ({ duration })),
			}),
	};
}

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe("运动环境启动", () => {
	it("减少动效 → minimal，并跟随系统设置变化", async () => {
		const change = stubMatchMedia(true);
		stubObserver([]);
		const env = await freshEnvironment();
		expect(env.getMotionTier()).toBe("minimal");
		const listener = vi.fn();
		env.subscribeMotionTier(listener);
		expect(document.documentElement.dataset.motionTier).toBe("minimal");
		change(false);
		expect(listener).toHaveBeenCalled();
		expect(env.getMotionTier()).toBe("full");
		expect(document.documentElement.dataset.motionTier).toBe("full");
	});

	it("低配设备（≤4 核）起步就是精简档", async () => {
		stubMatchMedia(false);
		stubObserver([]);
		vi.spyOn(navigator, "hardwareConcurrency", "get").mockReturnValue(4);
		const env = await freshEnvironment();
		expect(env.getMotionTier()).toBe("lite");
	});

	it("低内存设备（≤4GB）起步就是精简档", async () => {
		stubMatchMedia(false);
		stubObserver([]);
		vi.spyOn(navigator, "hardwareConcurrency", "get").mockReturnValue(8);
		Object.defineProperty(navigator, "deviceMemory", {
			value: 2,
			configurable: true,
		});
		const env = await freshEnvironment();
		expect(env.getMotionTier()).toBe("lite");
		Reflect.deleteProperty(navigator, "deviceMemory");
	});

	it("PF-10 优先监听 long-animation-frame，连续 3 个长帧降档", async () => {
		stubMatchMedia(false);
		const observer = stubObserver(["longtask", "long-animation-frame"]);
		vi.spyOn(navigator, "hardwareConcurrency", "get").mockReturnValue(8);
		const env = await freshEnvironment();
		expect(env.getMotionTier()).toBe("full");
		expect(observer.observed).toEqual([
			{ type: "long-animation-frame", buffered: false },
		]);
		observer.emit([60, 70, 80]);
		expect(env.getMotionTier()).toBe("lite");
	});

	it("没有 long-animation-frame 时退回 longtask；都没有就不监听", async () => {
		stubMatchMedia(false);
		const longtask = stubObserver(["longtask"]);
		await (await freshEnvironment()).getMotionTier();
		expect(longtask.observed).toEqual([{ type: "longtask", buffered: false }]);
		const none = stubObserver(["paint"]);
		(await freshEnvironment()).getMotionTier();
		expect(none.observed).toEqual([]);
	});

	it("没有 matchMedia 或 PerformanceObserver 也能工作；useMotionTier 订阅档位", async () => {
		vi.stubGlobal("matchMedia", undefined);
		vi.stubGlobal("PerformanceObserver", undefined);
		vi.spyOn(navigator, "hardwareConcurrency", "get").mockReturnValue(8);
		const env = await freshEnvironment();
		const { useMotionTier } = await import("./useMotionTier");
		const { result, unmount } = renderHook(() => useMotionTier());
		expect(result.current).toBe("full");
		unmount();
		expect(env.getMotionTier()).toBe("full");
	});
});
