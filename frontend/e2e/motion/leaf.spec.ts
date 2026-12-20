import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
	type Browser,
	type CDPSession,
	expect,
	type Page,
	test,
} from "@playwright/test";
import {
	COURSE,
	chapterPayload,
	contractFrames,
	endStream,
	type Frame,
	installLeafStream,
	pushFrames,
	serveLeaf,
	streamFramesInPage,
} from "../support/leafStream";
import {
	cdp,
	frameIntervals,
	installPerfProbe,
	memorySnapshot,
	pressFeedback,
	readProbe,
	recordMotion,
	resetProbe,
	throttleCpu,
	trackLayers,
} from "../support/motion";
import {
	layoutChanges,
	type MotionSample,
	maxJump,
	median,
	overshoot,
	percentile,
	settleTime,
} from "../support/motionAnalysis";
import { installStudentMocks } from "../support/studentFixtures";

/**
 * M4 叶茂闭环的运动质量与性能验收（docs/ui-design/13 §4、§5）。
 * 生产构建；帧来自网关契约夹具。结果写到 e2e/motion/m4-results.json，供设计稿 §15 记录。
 */
const LEAF = `/leaf/${COURSE}?section_id=1.1`;
const RUNS = 5;
const RATE = 6;
const results: Record<string, number[]> = {};
const record = (key: string, value: number) => {
	results[key] ??= [];
	results[key].push(Number(value.toFixed(2)));
};

const baseline = JSON.parse(
	readFileSync(resolve(process.cwd(), "e2e/motion/baseline.json"), "utf8"),
) as {
	metrics: Record<string, { median: number }>;
};
const base = (key: string) =>
	(baseline.metrics as Record<string, { median: number }>)[key]?.median ??
	Number.NaN;
/** 不得比基线差 10% 以上；基线为 0 时允许 1 个单位的离散误差。 */
const withinBaseline = (value: number, key: string) =>
	value <= Math.max(base(key) * 1.1, base(key) + 1);

async function openEmptyChapter(
	page: Page,
	options: { reduced?: boolean } = {},
) {
	await installPerfProbe(page);
	await installStudentMocks(page);
	await installLeafStream(page);
	await page.addInitScript(() => {
		const calls = { scrollIntoView: 0, scrollTo: 0, stacks: [] as string[] };
		(window as unknown as { __scrolls: typeof calls }).__scrolls = calls;
		const into = Element.prototype.scrollIntoView;
		Element.prototype.scrollIntoView = function (...args) {
			calls.scrollIntoView += 1;
			return into.apply(this, args);
		};
		const to = window.scrollTo;
		window.scrollTo = function (this: Window, ...args: unknown[]) {
			calls.scrollTo += 1;
			calls.stacks.push(new Error().stack ?? "");
			return Reflect.apply(to, window, args);
		} as typeof window.scrollTo;
	});
	let snapshot = chapterPayload();
	await serveLeaf(page, () => snapshot);
	if (options.reduced) await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto(LEAF);
	await page.getByRole("button", { name: "让 AI 生成本章内容" }).waitFor();
	await page.waitForTimeout(600);
	// MQ-10 只看运行期间：页面加载时的路由滚动复位不算。
	await page.evaluate(() => {
		const calls = (
			window as unknown as {
				__scrolls: {
					scrollIntoView: number;
					scrollTo: number;
					stacks: string[];
				};
			}
		).__scrolls;
		calls.scrollIntoView = 0;
		calls.scrollTo = 0;
		calls.stacks = [];
	});
	return {
		setSnapshot(next: ReturnType<typeof chapterPayload>) {
			snapshot = next;
		},
	};
}

const frames = () => contractFrames("leaf-chapter-generate", COURSE);
const indexOf = (
	list: Frame[],
	section: string,
	phase: string,
	status?: string,
) =>
	list.findIndex(
		(f) =>
			f.data.section_id === section &&
			f.data.phase === phase &&
			(!status || f.data.status === status),
	);

async function startAndGrow(page: Page) {
	await page.getByRole("button", { name: "让 AI 生成本章内容" }).click();
	const list = frames();
	await pushFrames(page, list.slice(0, indexOf(list, "1.1", "markdown") + 1));
	return list;
}

function scaleOvershoot(samples: MotionSample[]) {
	const list = samples.filter((s) => s.present);
	const final = list.at(-1)?.w ?? 0;
	if (!final) return 0;
	return Math.max(0, ...list.map((s) => s.w / final - 1));
}

const firstPresent = (samples: MotionSample[]) =>
	samples.find((s) => s.present)?.t ?? 0;

/** 以每秒 40 个事件回放整章，期间统计帧数与 DOM 提交批次（PF-6 的端到端代理）。 */
async function replayAt40(page: Page, list: Frame[]) {
	await page.evaluate(() => {
		const w = window as unknown as {
			__commits: number;
			__observer?: MutationObserver;
		};
		w.__commits = 0;
		let pending = false;
		w.__observer = new MutationObserver(() => {
			// 同一个任务里的多次变更算一次提交
			if (pending) return;
			pending = true;
			queueMicrotask(() => {
				pending = false;
			});
			w.__commits += 1;
		});
		w.__observer.observe(document.querySelector(".leaf-page") as Element, {
			subtree: true,
			childList: true,
			attributes: true,
			characterData: true,
		});
	});
	const durationMs = Math.ceil((list.length / 40) * 1000);
	const intervals = await frameIntervals(
		page,
		() => streamFramesInPage(page, list, 25),
		200,
	);
	const commits = await page.evaluate(() => {
		const w = window as unknown as {
			__commits: number;
			__observer?: MutationObserver;
		};
		w.__observer?.disconnect();
		return w.__commits;
	});
	return { intervals, commits, durationMs };
}

test("MQ grow / reveal / press / gaze：时长、过冲、只动 transform 与 opacity", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 });
	await openEmptyChapter(page);

	// grow：生长面板在原位长出来
	const grow = await recordMotion(page, ".leaf-grow", {
		during: () => startAndGrow(page).then(() => undefined),
	});
	const growStart = firstPresent(grow.samples);
	record("MQ grow settle ms", settleTime(grow.samples, growStart));
	record("MQ grow scale overshoot %", scaleOvershoot(grow.samples) * 100);
	record("MQ grow reversals", overshoot(grow.samples, "y").reversals);
	record("MQ-1 grow layout changes", layoutChanges(grow.samples).length);
	record("MQ-2 grow max jump px", maxJump(grow.samples).px);
	expect(settleTime(grow.samples, growStart)).toBeLessThanOrEqual(700);
	expect(scaleOvershoot(grow.samples)).toBeLessThanOrEqual(0.04);
	expect(overshoot(grow.samples, "y").reversals).toBeLessThanOrEqual(1);
	expect(layoutChanges(grow.samples)).toEqual([]);
	expect(maxJump(grow.samples).px).toBeLessThanOrEqual(40);
	expect(maxJump(grow.samples).scale).toBeLessThanOrEqual(0.08);

	// MQ-7：生成中同时运动的元素
	const running = await page.evaluate(
		() =>
			document.getAnimations().filter((a) => a.playState === "running").length,
	);
	record("MQ-7 running animations during generation", running);
	expect(running).toBeLessThanOrEqual(12);

	// press：暂停按钮按下再松开
	const pauseButton = page.getByRole("button", { name: "暂停生成" });
	await page.waitForTimeout(450);
	const box = await pauseButton.boundingBox();
	if (!box) throw new Error("暂停按钮不可见");
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	await page.waitForTimeout(300);
	let releasedAt = 0;
	const press = await recordMotion(page, ".leaf-gen-control button", {
		durationMs: 600,
		during: async () => {
			await page.mouse.down();
			await page.waitForTimeout(80);
			releasedAt = await page.evaluate(() => performance.now());
			await page.mouse.move(5, 5);
			await page.mouse.up();
		},
	});
	const pressSamples = press.samples.filter((s) => s.t >= releasedAt);
	record(
		"MQ press settle ms after release",
		settleTime(pressSamples, releasedAt),
	);
	record("MQ-1 press layout changes", layoutChanges(press.samples).length);
	expect(settleTime(pressSamples, releasedAt)).toBeLessThanOrEqual(200);

	// reveal：章节导航收起 / 展开
	const nav = ".leaf-floating-markmap";
	let tEnter = 0;
	const enter = await recordMotion(page, nav, {
		durationMs: 800,
		during: async () => {
			tEnter = await page.evaluate(() => performance.now());
			await page.getByRole("button", { name: "本章目录" }).click();
		},
	});
	let tExit = 0;
	const exit = await recordMotion(page, nav, {
		durationMs: 700,
		during: async () => {
			tExit = await page.evaluate(() => performance.now());
			await page.getByRole("button", { name: "收起章节导航" }).click();
		},
	});
	const enterSettle = settleTime(enter.samples, tEnter);
	const lastVisible =
		exit.samples.filter((s) => s.present && s.opacity > 0.01).at(-1)?.t ??
		tExit;
	const exitSettle = lastVisible - tExit;
	record("MQ reveal settle ms", enterSettle);
	record("MQ reveal overshoot px", overshoot(enter.samples, "x").ratio * 40);
	record("MQ leave settle ms", exitSettle);
	record("MQ-1 reveal layout changes", layoutChanges(enter.samples).length);
	expect(enterSettle).toBeLessThanOrEqual(350);
	expect(overshoot(enter.samples, "x").ratio * 40).toBeLessThanOrEqual(0.5);
	expect(exitSettle).toBeLessThanOrEqual(Math.min(260, enterSettle * 0.6 + 34));
	expect(layoutChanges(enter.samples)).toEqual([]);

	// MQ-10：整个流程没有滚动劫持
	const scrolls = await page.evaluate(
		() =>
			(
				window as unknown as {
					__scrolls: { scrollIntoView: number; scrollTo: number };
				}
			).__scrolls,
	);
	record("MQ-10 scroll API calls", scrolls.scrollIntoView + scrolls.scrollTo);
	expect(scrolls.stacks).toEqual([]);
	expect(scrolls.scrollIntoView).toBe(0);
});

test("MQ gaze / MQ-9：AI 视线移动 ≤300ms 不过冲，每秒换目标 ≤2 次", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 });
	await openEmptyChapter(page);
	const pupils = ".eyes-gaze";
	let clicked = 0;
	const gaze = await recordMotion(page, pupils, {
		durationMs: 900,
		during: async () => {
			clicked = await page.evaluate(() => performance.now());
			await page.getByRole("button", { name: "让 AI 生成本章内容" }).click();
		},
	});
	const moving = gaze.samples.filter((s) => s.present && s.t >= clicked);
	const start = moving.find(
		(s, i) =>
			i > 0 &&
			Math.hypot(s.cx - moving[i - 1].cx, s.cy - moving[i - 1].cy) > 0.05,
	);
	const gazeSettle = start ? settleTime(moving, start.t) : 0;
	const axis =
		Math.abs((moving.at(-1)?.cx ?? 0) - (moving[0]?.cx ?? 0)) >=
		Math.abs((moving.at(-1)?.cy ?? 0) - (moving[0]?.cy ?? 0))
			? "x"
			: "y";
	const travel = Math.hypot(
		(moving.at(-1)?.cx ?? 0) - (moving[0]?.cx ?? 0),
		(moving.at(-1)?.cy ?? 0) - (moving[0]?.cy ?? 0),
	);
	record("MQ gaze settle ms", gazeSettle);
	record("MQ gaze overshoot px", overshoot(moving, axis).ratio * travel);
	expect(gazeSettle).toBeLessThanOrEqual(300);
	expect(overshoot(moving, axis).ratio * travel).toBeLessThanOrEqual(0.5);

	// MQ-9：40 事件/秒回放期间，视线开始移动的次数
	const list = frames();
	const replay = await recordMotion(page, pupils, {
		durationMs: 300,
		during: async () => {
			for (const frame of list) {
				await pushFrames(page, [frame]);
				await page.waitForTimeout(25);
			}
		},
	});
	const seen = replay.samples.filter((s) => s.present);
	let onsets = 0;
	for (let i = 2; i < seen.length; i += 1) {
		const now =
			Math.hypot(seen[i].cx - seen[i - 1].cx, seen[i].cy - seen[i - 1].cy) >
			0.05;
		const before =
			Math.hypot(
				seen[i - 1].cx - seen[i - 2].cx,
				seen[i - 1].cy - seen[i - 2].cy,
			) > 0.05;
		if (now && !before) onsets += 1;
	}
	const seconds = Math.max(
		1,
		((seen.at(-1)?.t ?? 0) - (seen[0]?.t ?? 0)) / 1000,
	);
	record("MQ-9 gaze changes per second", onsets / seconds);
	expect(onsets / seconds).toBeLessThanOrEqual(2);
	await endStream(page);
});

test("MQ-8 减少动效：transform 不变，透明度 ≤120ms，结果相同", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 });
	await openEmptyChapter(page, { reduced: true });
	const grow = await recordMotion(page, ".leaf-grow", {
		during: () => startAndGrow(page).then(() => undefined),
	});
	const list = grow.samples.filter((s) => s.present);
	const geometry = new Set(
		list.map((s) => `${s.cx.toFixed(1)}|${s.cy.toFixed(1)}|${s.w.toFixed(1)}`),
	);
	// 从最后一帧起始透明度到第一帧最终透明度；逐帧采样的量化误差为一帧（CAL-2）。
	const fadeEndIndex = list.findIndex((s) => s.opacity >= 0.99);
	const fadeStart = list
		.slice(0, Math.max(0, fadeEndIndex))
		.findLast((s) => s.opacity <= (list[0]?.opacity ?? 0) + 0.001);
	const fade = (list[fadeEndIndex]?.t ?? 0) - (fadeStart?.t ?? list[0]?.t ?? 0);
	record("MQ-8 distinct geometries under reduced motion", geometry.size);
	record("MQ-8 opacity transition ms", fade);
	expect(geometry.size).toBe(1);
	expect(fade).toBeLessThanOrEqual(120 + 17);
	await expect(page.getByText("正在写这一节的讲解")).toBeVisible();
	await expect(page.locator("html")).toHaveAttribute(
		"data-motion-tier",
		"minimal",
	);
});

test("MQ-1 / MQ-2 手机视口", async ({ page }) => {
	await page.setViewportSize({ width: 375, height: 812 });
	await openEmptyChapter(page);
	const grow = await recordMotion(page, ".leaf-grow", {
		during: () => startAndGrow(page).then(() => undefined),
	});
	record("MQ-1 mobile grow layout changes", layoutChanges(grow.samples).length);
	record("MQ-2 mobile grow max jump px", maxJump(grow.samples).px);
	expect(layoutChanges(grow.samples)).toEqual([]);
	expect(maxJump(grow.samples).px).toBeLessThanOrEqual(40);
	expect(maxJump(grow.samples).scale).toBeLessThanOrEqual(0.08);
});

async function measureRun(browser: Browser) {
	const context = await browser.newContext({
		viewport: { width: 1280, height: 800 },
	});
	const page = await context.newPage();
	const session = await cdp(page);
	const leaf = await openEmptyChapter(page);

	// 默认收起时测量目录入口的按压反馈。
	record(
		"PF-1 press feedback ms (no throttle)",
		await pressFeedback(page, "本章目录"),
	);
	// pressFeedback 按下后把指针移开再松开，不会真的触发点击。
	await page.waitForTimeout(600);
	await throttleCpu(session, RATE);
	record("PF-1 press feedback ms (6x)", await pressFeedback(page, "本章目录"));
	// pressFeedback 按下后把指针移开再松开，不会真的触发点击。
	await page.waitForTimeout(800);
	record(
		"PF-1 generate press feedback ms (6x)",
		await pressFeedback(page, "让 AI 生成本章内容"),
	);
	await page.waitForTimeout(600);

	// PF-2/3/5：点击生成 → 面板生长
	const layers = await trackLayers(session);
	const before = await layers.count(page);
	await resetProbe(page);
	let peak = before;
	const growFrames = await frameIntervals(
		page,
		async () => {
			await startAndGrow(page);
			for (let i = 0; i < 4; i += 1)
				peak = Math.max(peak, await layers.count(page));
		},
		1000,
	);
	await page.waitForTimeout(500);
	const after = await layers.count(page);
	const clickProbe = await readProbe(page);
	record(
		"PF-2 generate click event ms (6x)",
		Math.max(
			0,
			...clickProbe.events
				.filter((e) => e.name === "click" || e.name === "pointerup")
				.map((e) => e.duration),
		),
	);
	record(
		"PF-3 long frames >50ms during grow (6x)",
		growFrames.filter((d) => d > 50).length,
	);
	record(
		"PF-3 frame interval p95 ms during grow (6x)",
		percentile(growFrames, 95),
	);
	record("PF-5 extra layers during grow", Math.max(0, peak - before));
	record("PF-5 layers not reclaimed 500ms after", Math.max(0, after - before));

	// PF-6/7：以 40 事件/秒回放整章（降速 6 倍）
	const list = frames();
	const rest = list.slice(indexOf(list, "1.1", "markdown") + 1);
	await resetProbe(page);
	// 回放会跑完两节：每次拼装后的静默刷新都返回与之一致的快照。
	leaf.setSnapshot(chapterPayload({ composed: ["1.1", "1.2"] }));
	const replay = await replayAt40(page, rest);
	const replayProbe = await readProbe(page);
	record(
		"PF-6 DOM commits per frame during 40 ev/s replay",
		replay.commits / Math.max(1, replay.intervals.length),
	);
	record(
		"PF-3 long frames >50ms during replay (6x)",
		replay.intervals.filter((d) => d > 50).length,
	);
	record(
		"PF-3 frame interval p95 ms during replay (6x)",
		percentile(replay.intervals, 95),
	);
	record(
		"PF-7 long task total ms during replay (6x)",
		replayProbe.longTasks.reduce((a, b) => a + b, 0),
	);
	record(
		"PF-7 longest task ms during replay (6x)",
		Math.max(0, ...replayProbe.longTasks),
	);
	await endStream(page);
	await expect(
		page.getByRole("button", {
			name: /按侧重点重新生成|重试未完成的小节|让 AI 生成本章内容/,
		}),
	).toBeVisible();

	// PF-2：暂停按钮（再开一轮）
	await throttleCpu(session, 1);
	leaf.setSnapshot(chapterPayload());
	await page.reload();
	await page.getByRole("button", { name: "让 AI 生成本章内容" }).click();
	await page.getByRole("button", { name: "暂停生成" }).waitFor();
	await page.waitForTimeout(500);
	await throttleCpu(session, RATE);
	await resetProbe(page);
	await page.getByRole("button", { name: "暂停生成" }).click();
	await page.getByRole("button", { name: "继续生成" }).waitFor();
	const pauseProbe = await readProbe(page);
	record(
		"PF-2 pause click event ms (6x)",
		Math.max(
			0,
			...pauseProbe.events
				.filter((e) => e.name === "click" || e.name === "pointerup")
				.map((e) => e.duration),
		),
	);

	// PF-4：静止 5 秒
	await throttleCpu(session, 1);
	await page.waitForTimeout(1500);
	await resetProbe(page);
	await page.waitForTimeout(5000);
	record("PF-4 idle rAF calls in 5s", (await readProbe(page)).rafCalls);
	record(
		"PF-4 running animations offscreen or hidden",
		await offscreenAnimations(page),
	);

	await measureMemory(page, session, leaf);
	await context.close();
}

async function offscreenAnimations(page: Page) {
	return page.evaluate(
		() =>
			document.getAnimations().filter((a) => {
				if (a.playState !== "running") return false;
				const target = (a.effect as KeyframeEffect | null)
					?.target as Element | null;
				if (!target) return false;
				const r = target.getBoundingClientRect();
				const off =
					r.bottom < 0 ||
					r.top > innerHeight ||
					r.right < 0 ||
					r.left > innerWidth ||
					r.width === 0;
				return off || document.hidden;
			}).length,
	);
}

/** PF-8：生成 → 测验 → 回到叶茂，连跑 3 次。 */
async function measureMemory(
	page: Page,
	session: CDPSession,
	leaf: { setSnapshot(next: ReturnType<typeof chapterPayload>): void },
) {
	const cycle = async () => {
		leaf.setSnapshot(chapterPayload());
		await page.goto(LEAF);
		await page.getByRole("button", { name: "让 AI 生成本章内容" }).click();
		leaf.setSnapshot(chapterPayload({ composed: ["1.1", "1.2"] }));
		await pushFrames(page, frames());
		await endStream(page);
		await page.getByRole("button", { name: "按侧重点重新生成" }).waitFor();
		await page.goto(`/forest/${COURSE}?chapter_id=1`);
		await page.waitForTimeout(600);
	};
	await cycle();
	const first = await memorySnapshot(session);
	await cycle();
	await cycle();
	await cycle();
	const last = await memorySnapshot(session);
	record(
		"PF-8 heap growth MB over 3 generate→quiz cycles",
		(last.heap - first.heap) / 1024 / 1024,
	);
	record("PF-8 DOM node growth over 3 cycles", last.nodes - first.nodes);
}

test("PF-1～PF-8：叶茂生成全流程（5 次，降速 6 倍）", async ({ browser }) => {
	test.setTimeout(1_500_000);
	for (let run = 0; run < RUNS; run += 1) await measureRun(browser);

	const med = (k: string) => median(results[k] ?? [Number.NaN]);
	const max = (k: string) => Math.max(...(results[k] ?? [Number.NaN]));
	const check = (k: string, limit: number) => {
		expect.soft(med(k), `${k} median`).toBeLessThanOrEqual(limit);
		expect.soft(max(k), `${k} max`).toBeLessThanOrEqual(limit * 1.5);
	};
	check("PF-1 press feedback ms (no throttle)", 50);
	check("PF-1 press feedback ms (6x)", 100);
	check("PF-1 generate press feedback ms (6x)", 100);
	check("PF-2 generate click event ms (6x)", 200);
	check("PF-2 pause click event ms (6x)", 200);
	check("PF-3 long frames >50ms during grow (6x)", 2);
	check("PF-3 frame interval p95 ms during grow (6x)", 34);
	check("PF-3 long frames >50ms during replay (6x)", 2);
	check("PF-3 frame interval p95 ms during replay (6x)", 34);
	check("PF-5 extra layers during grow", 4);
	check("PF-6 DOM commits per frame during 40 ev/s replay", 1);
	check("PF-7 long task total ms during replay (6x)", 300);
	check("PF-7 longest task ms during replay (6x)", 150);
	check("PF-8 heap growth MB over 3 generate→quiz cycles", 5);
	expect.soft(max("PF-4 idle rAF calls in 5s")).toBe(0);
	expect.soft(max("PF-4 running animations offscreen or hidden")).toBe(0);
	expect.soft(max("PF-5 layers not reclaimed 500ms after")).toBe(0);
	expect.soft(med("PF-8 DOM node growth over 3 cycles")).toBeLessThanOrEqual(0);
	// 与 M1 基线比较（同一按钮、同一测法）
	for (const key of [
		"PF-1 press feedback ms (no throttle)",
		"PF-1 press feedback ms (6x)",
	]) {
		expect
			.soft(withinBaseline(med(key), key), `${key} vs baseline ${base(key)}`)
			.toBe(true);
	}
	expect
		.soft(
			withinBaseline(
				med("PF-2 generate click event ms (6x)"),
				"PF-2 click event duration ms (6x)",
			),
			"PF-2 vs baseline",
		)
		.toBe(true);
});

test("PF-10 注入连续长帧后 1 秒内降到精简档，精简档下 PF-3 仍通过", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 });
	await openEmptyChapter(page);
	await expect(page.locator("html")).toHaveAttribute(
		"data-motion-tier",
		"full",
	);
	const elapsed = await page.evaluate(async () => {
		const started = performance.now();
		for (let i = 0; i < 4; i += 1) {
			await new Promise((r) => requestAnimationFrame(r));
			const until = performance.now() + 70;
			while (performance.now() < until) {
				/* busy frame */
			}
		}
		while (
			document.documentElement.dataset.motionTier !== "lite" &&
			performance.now() - started < 2000
		) {
			await new Promise((r) => setTimeout(r, 10));
		}
		return performance.now() - started;
	});
	record("PF-10 ms to degrade after long frames", elapsed);
	expect(elapsed).toBeLessThanOrEqual(1000);
	await expect(page.locator("html")).toHaveAttribute(
		"data-motion-tier",
		"lite",
	);
	const session = await cdp(page);
	await throttleCpu(session, RATE);
	const intervals = await frameIntervals(
		page,
		() => startAndGrow(page).then(() => undefined),
		1000,
	);
	record(
		"PF-10 lite long frames >50ms during grow (6x)",
		intervals.filter((d) => d > 50).length,
	);
	record("PF-10 lite frame interval p95 ms (6x)", percentile(intervals, 95));
	expect(intervals.filter((d) => d > 50).length).toBeLessThanOrEqual(2);
	expect(percentile(intervals, 95)).toBeLessThanOrEqual(34);
});

/** 每个用例结束就并入结果文件：某个用例失败导致 worker 重启时，前面测到的数字不丢。 */
test.afterEach(() => {
	const file = resolve(process.cwd(), "e2e/motion/m4-results.json");
	let previous: Record<string, unknown> = {};
	try {
		previous = JSON.parse(readFileSync(file, "utf8")).metrics ?? {};
	} catch {
		/* first test of the run */
	}
	const out = Object.fromEntries(
		Object.entries(results).map(([k, v]) => [
			k,
			{ median: Number(median(v).toFixed(2)), max: Math.max(...v), runs: v },
		]),
	);
	writeFileSync(
		file,
		`${JSON.stringify({ measuredAt: new Date().toISOString(), page: LEAF, cpuThrottle: RATE, metrics: { ...previous, ...out } }, null, "\t")}\n`,
	);
});
