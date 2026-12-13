import type { CDPSession, Page } from "@playwright/test";
import type { MotionSample } from "./motionAnalysis";

const LAYOUT_PROPS = [
	"width",
	"height",
	"top",
	"left",
	"margin",
	"padding",
	"filter",
	"backdropFilter",
	"boxShadow",
	"clipPath",
] as const;

/**
 * 每帧采样一个元素的位置、尺寸、透明度和（元素及祖先的）布局属性。
 * 在 `during` 里触发动作；返回从开始录制起的全部帧。
 */
export async function recordMotion(
	page: Page,
	selector: string,
	options: { during: () => Promise<void>; durationMs?: number },
): Promise<{ samples: MotionSample[]; startedAt: number }> {
	const durationMs = options.durationMs ?? 1200;
	const startedAt = await page.evaluate(
		({ selector, props }) => {
			const w = window as unknown as {
				__motionRec?: { samples: unknown[]; stop: boolean };
			};
			const rec = { samples: [] as unknown[], stop: false };
			w.__motionRec = rec;
			const layoutOf = (el: Element) => {
				const parts: string[] = [];
				let node: Element | null = el;
				while (node && node !== document.body) {
					const cs = getComputedStyle(node) as unknown as Record<
						string,
						string
					>;
					parts.push(props.map((p) => cs[p]).join("|"));
					node = node.parentElement;
				}
				return parts.join("/");
			};
			const tick = (t: number) => {
				if (rec.stop) return;
				const el = document.querySelector(selector);
				if (!el) {
					rec.samples.push({
						t,
						present: false,
						cx: 0,
						cy: 0,
						w: 0,
						h: 0,
						opacity: 0,
						layout: "",
					});
				} else {
					const r = el.getBoundingClientRect();
					let opacity = 1;
					for (let n: Element | null = el; n; n = n.parentElement) {
						opacity *= Number(getComputedStyle(n).opacity);
					}
					rec.samples.push({
						t,
						present: true,
						cx: r.left + r.width / 2,
						cy: r.top + r.height / 2,
						w: r.width,
						h: r.height,
						opacity,
						layout: layoutOf(el),
					});
				}
				requestAnimationFrame(tick);
			};
			requestAnimationFrame(tick);
			return performance.now();
		},
		{ selector, props: [...LAYOUT_PROPS] },
	);
	await options.during();
	await page.waitForTimeout(durationMs);
	const samples = await page.evaluate(() => {
		const w = window as unknown as {
			__motionRec: { samples: unknown[]; stop: boolean };
		};
		w.__motionRec.stop = true;
		return w.__motionRec.samples;
	});
	return { samples: samples as MotionSample[], startedAt };
}

/** 页面内性能探针：逐帧回调计数（排除探针自身）、长任务、Event Timing、帧间隔。 */
export async function installPerfProbe(page: Page) {
	await page.addInitScript(() => {
		const probe = {
			rafCalls: 0,
			longTasks: [] as number[],
			events: [] as Array<{ name: string; duration: number; target: string }>,
			frames: [] as number[],
			recording: false,
		};
		(window as unknown as { __perf: typeof probe }).__perf = probe;
		const native = window.requestAnimationFrame.bind(window);
		window.requestAnimationFrame = (cb) => {
			probe.rafCalls += 1;
			return native(cb);
		};
		const frameLoop = (t: number) => {
			if (!probe.recording) return;
			probe.frames.push(t);
			native(frameLoop);
		};
		(window as unknown as { __perfStartFrames: () => void }).__perfStartFrames =
			() => {
				probe.frames = [];
				probe.recording = true;
				native(frameLoop);
			};
		try {
			new PerformanceObserver((list) => {
				for (const e of list.getEntries()) probe.longTasks.push(e.duration);
			}).observe({ type: "longtask", buffered: true });
			new PerformanceObserver((list) => {
				for (const e of list.getEntries() as PerformanceEventTiming[]) {
					const el = e.target as Element | null;
					probe.events.push({
						name: e.name,
						duration: e.duration,
						target:
							el?.getAttribute?.("aria-label") ??
							el?.textContent?.slice(0, 20) ??
							"",
					});
				}
			}).observe({
				type: "event",
				buffered: true,
				durationThreshold: 16,
			} as PerformanceObserverInit);
		} catch {
			/* older engines: probes stay empty */
		}
	});
}

type Probe = {
	rafCalls: number;
	longTasks: number[];
	events: Array<{ name: string; duration: number; target: string }>;
	frames: number[];
	recording: boolean;
};

export const readProbe = (page: Page) =>
	page.evaluate(() => {
		const p = (window as unknown as { __perf: Probe }).__perf;
		return {
			...p,
			longTasks: [...p.longTasks],
			events: [...p.events],
			frames: [...p.frames],
		};
	});

export async function resetProbe(page: Page) {
	await page.evaluate(() => {
		const p = (window as unknown as { __perf: Probe }).__perf;
		p.rafCalls = 0;
		p.longTasks = [];
		p.events = [];
	});
}

/** 录制 `durationMs` 内的帧间隔（毫秒）。 */
export async function frameIntervals(
	page: Page,
	during: () => Promise<void>,
	durationMs: number,
) {
	await page.evaluate(() =>
		(
			window as unknown as { __perfStartFrames: () => void }
		).__perfStartFrames(),
	);
	await during();
	await page.waitForTimeout(durationMs);
	const frames = await page.evaluate(() => {
		const p = (window as unknown as { __perf: Probe }).__perf;
		p.recording = false;
		return p.frames;
	});
	return frames.slice(1).map((t, i) => t - frames[i]);
}

export async function cdp(page: Page): Promise<CDPSession> {
	return page.context().newCDPSession(page);
}

export async function throttleCpu(session: CDPSession, rate: number) {
	await session.send("Emulation.setCPUThrottlingRate", { rate });
}

/** 合成图层数（CDP LayerTree）：持续监听，读数取最近一次图层树。 */
export async function trackLayers(session: CDPSession) {
	let latest = -1;
	session.on("LayerTree.layerTreeDidChange", (e: { layers?: unknown[] }) => {
		if (e.layers) latest = e.layers.length;
	});
	await session.send("LayerTree.enable");
	return {
		async count(page: Page): Promise<number> {
			await page.evaluate(
				() =>
					new Promise((r) =>
						requestAnimationFrame(() => requestAnimationFrame(r)),
					),
			);
			await page.waitForTimeout(50);
			return latest;
		},
	};
}

/** GC 后的 JS 堆（字节）与 DOM 节点数（含游离节点）。 */
export async function memorySnapshot(session: CDPSession) {
	await session.send("HeapProfiler.enable");
	await session.send("HeapProfiler.collectGarbage");
	await session.send("Performance.enable");
	const { metrics } = (await session.send("Performance.getMetrics")) as {
		metrics: Array<{ name: string; value: number }>;
	};
	const get = (name: string) =>
		metrics.find((m) => m.name === name)?.value ?? 0;
	return { heap: get("JSHeapUsedSize"), nodes: get("Nodes") };
}

/** 按下（不松开）到按钮第一次出现可见变化的时间。 */
export async function pressFeedback(page: Page, name: string | RegExp) {
	const button = page.getByRole("button", { name }).first();
	const box = await button.boundingBox();
	if (!box) throw new Error(`按钮不可见：${name}`);
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	await page.waitForTimeout(500);
	await button.evaluate((el) => {
		const w = window as unknown as {
			__press?: { down: number; changed: number };
		};
		const snap = () => {
			const cs = getComputedStyle(el);
			return [
				cs.transform,
				cs.opacity,
				cs.backgroundColor,
				cs.color,
				cs.boxShadow,
			].join("|");
		};
		const before = snap();
		w.__press = { down: 0, changed: 0 };
		el.addEventListener(
			"pointerdown",
			(e) => {
				(w.__press as { down: number }).down = e.timeStamp;
				const tick = (t: number) => {
					if (snap() !== before) (w.__press as { changed: number }).changed = t;
					else if (t - (w.__press as { down: number }).down < 1000)
						requestAnimationFrame(tick);
				};
				requestAnimationFrame(tick);
			},
			{ once: true },
		);
	});
	await page.mouse.down();
	await page.waitForTimeout(1100);
	await page.mouse.move(5, 5);
	await page.mouse.up();
	const r = await page.evaluate(
		() =>
			(window as unknown as { __press: { down: number; changed: number } })
				.__press,
	);
	return r.changed ? r.changed - r.down : Number.POSITIVE_INFINITY;
}
