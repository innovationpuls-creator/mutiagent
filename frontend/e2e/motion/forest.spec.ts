import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { type Browser, expect, type Page, test } from "@playwright/test";
import {
	answerQuiz,
	GRADE_STREAM,
	gradeFrames,
	installForest,
	QUIZ_URL,
} from "../support/forestFixtures";
import { endStream, pushFrames } from "../support/leafStream";
import {
	cdp,
	frameIntervals,
	installPerfProbe,
	readProbe,
	recordMotion,
	resetProbe,
	throttleCpu,
	trackLayers,
} from "../support/motion";
import {
	animatedLayoutChanges,
	layoutChanges,
	MORPH_EXTRA_LAYERS,
	MORPH_MAX_STEP,
	MORPH_OPEN_MS,
	type MotionSample,
	maxJump,
	median,
	overshoot,
	percentile,
	reversalRatio,
	settleTime,
} from "../support/motionAnalysis";
import { slideToSubmit, submitThumb } from "../support/slide";
import { installStudentMocks } from "../support/studentFixtures";

/**
 * M5 成林到成森的运动质量与性能验收（docs/ui-design/13 §4.1 rise / turn / shake，
 * 以及测验、提交、翻页上的 MQ-1～MQ-10、PF-1～PF-5）。
 * 生产构建；批改帧来自后端真实输出录下的契约夹具。结果写到 e2e/motion/m5-results.json。
 */
const RUNS = 5;
const RATE = 6;
/** 成森页的页面层（MainLayout 里按 pathname 换页的那一层）。 */
const CANOPY_STAGE = '[data-page-stage="/canopy"]';
const PANEL = ".forest-overlay-panel";
const results: Record<string, number[]> = {};
const record = (key: string, value: number) => {
	results[key] ??= [];
	results[key].push(Number(value.toFixed(2)));
};

async function openQuiz(page: Page, options: { reduced?: boolean } = {}) {
	await installPerfProbe(page);
	await installStudentMocks(page);
	await installForest(page);
	await page.addInitScript(() => {
		const calls = { scrollIntoView: 0, scrollTo: 0 };
		(window as unknown as { __scrolls: typeof calls }).__scrolls = calls;
		const into = Element.prototype.scrollIntoView;
		Element.prototype.scrollIntoView = function (...args) {
			calls.scrollIntoView += 1;
			return into.apply(this, args);
		};
		const to = Element.prototype.scrollTo;
		Element.prototype.scrollTo = function (...args: [ScrollToOptions?]) {
			calls.scrollTo += 1;
			return to.apply(this, args);
		};
	});
	if (options.reduced) await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto(QUIZ_URL);
	await answerQuiz(page);
	await page.waitForTimeout(400);
}

/** 滑动提交并推完“批改中、分析中”，停在等待结果的状态。 */
async function submitAndGrade(page: Page) {
	await slideToSubmit(page);
	const [grading, analyzing] = gradeFrames("pass");
	await pushFrames(page, [grading, analyzing], GRADE_STREAM);
	await expect(submitThumb(page)).toHaveAttribute("aria-busy", "true");
	await page.waitForTimeout(400);
}

async function finishGrading(page: Page) {
	await pushFrames(page, gradeFrames("pass").slice(2), GRADE_STREAM);
	await endStream(page, GRADE_STREAM);
}

const centerOf = async (page: Page, selector: string) =>
	page
		.locator(selector)
		.first()
		.evaluate((el) => {
			const r = el.getBoundingClientRect();
			return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
		});

const firstVisible = (samples: MotionSample[]) =>
	samples.find((s) => s.present && s.opacity > 0.01);

const scrolls = (page: Page) =>
	page.evaluate(
		() =>
			(
				window as unknown as {
					__scrolls: { scrollIntoView: number; scrollTo: number };
				}
			).__scrolls,
	);

test("MQ rise：结果从滑块升起，≤340ms、过冲 ≤3%、回摆 ≤1；MQ-1/2/4；关闭回到滑块", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 });
	await openQuiz(page);
	const session = await cdp(page);
	const layers = await trackLayers(session);
	const layersBefore = await layers.count(page);
	await submitAndGrade(page);
	const thumb = await centerOf(page, ".slide-submit-thumb");
	const rise = await recordMotion(page, PANEL, {
		during: () => finishGrading(page),
	});
	const first = firstVisible(rise.samples);
	if (!first) throw new Error("结果表面没有出现");
	const fromOrigin = Math.hypot(first.cx - thumb.x, first.cy - thumb.y);
	const axis =
		Math.abs((rise.samples.at(-1)?.cy ?? 0) - first.cy) >=
		Math.abs((rise.samples.at(-1)?.cx ?? 0) - first.cx)
			? "y"
			: "x";
	const shape = overshoot(rise.samples, axis);
	record("MQ-4 rise first frame px from origin", fromOrigin);

	record("MQ rise settle ms", settleTime(rise.samples, first.t));
	record("MQ rise overshoot %", shape.ratio * 100);
	record("MQ rise reversals", shape.reversals);
	record("MQ-1 rise layout changes", layoutChanges(rise.samples).length);
	record("MQ-2 rise max jump px", maxJump(rise.samples).px);
	expect(fromOrigin).toBeLessThanOrEqual(8);
	expect(settleTime(rise.samples, first.t)).toBeLessThanOrEqual(MORPH_OPEN_MS);
	expect(shape.ratio).toBeLessThanOrEqual(0.03);
	expect(shape.reversals).toBeLessThanOrEqual(1);
	expect(layoutChanges(rise.samples)).toEqual([]);
	expect(maxJump(rise.samples).px).toBeLessThanOrEqual(MORPH_MAX_STEP.px);
	expect(maxJump(rise.samples).scale).toBeLessThanOrEqual(MORPH_MAX_STEP.scale);

	// MQ-5 / MQ-7：打开期间主运动 ≤1，同时运动元素 ≤12
	const running = await page.evaluate(
		() =>
			document.getAnimations().filter((a) => a.playState === "running").length,
	);
	record("MQ-7 running animations while result open", running);
	expect(running).toBeLessThanOrEqual(12);

	// 关闭：最后一帧回到滑块（滑块此时已回到起点）。
	await page.waitForTimeout(600);
	const close = await recordMotion(page, PANEL, {
		durationMs: 700,
		during: () => page.keyboard.press("Escape"),
	});
	const last = close.samples
		.filter((s) => s.present && s.opacity > 0.01)
		.at(-1);
	const target = await centerOf(page, ".slide-submit-thumb");
	if (!last) throw new Error("没有录到关闭");
	const toOrigin = Math.hypot(last.cx - target.x, last.cy - target.y);
	record("MQ-4 rise last close frame px from origin", toOrigin);

	expect(toOrigin).toBeLessThanOrEqual(8);
	// PF-5：关闭落定 500ms 后图层回到提交前。
	await page.waitForTimeout(500);
	const leftover = (await layers.count(page)) - layersBefore;
	record("PF-5 layers not reclaimed 500ms after close", Math.max(0, leftover));
	expect(leftover).toBeLessThanOrEqual(0);
	// MQ-10：全程没有滚动劫持。
	expect(await scrolls(page)).toEqual({ scrollIntoView: 0, scrollTo: 0 });
});

test("MQ-3 rise 中途关闭：反向不跳", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 });
	await openQuiz(page);
	await submitAndGrade(page);
	let reversedAt = 0;
	const rec = await recordMotion(page, PANEL, {
		durationMs: 900,
		during: async () => {
			await finishGrading(page);
			await page.locator(PANEL).waitFor();
			await page.waitForTimeout(140);
			reversedAt = await page.evaluate(() => performance.now());
			await page.keyboard.press("Escape");
		},
	});
	const ratio = reversalRatio(rec.samples, reversedAt);
	record("MQ-3 rise reverse step ratio", ratio);
	expect(ratio).toBeLessThanOrEqual(1.5);
	expect(maxJump(rec.samples).px).toBeLessThanOrEqual(MORPH_MAX_STEP.px);
});

test("MQ shake：失败时轨道轻摇 ≤300ms、回摆 ≤3，滑块回到起点", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 });
	await openQuiz(page);
	await slideToSubmit(page);
	await pushFrames(page, gradeFrames("error").slice(0, 1), GRADE_STREAM);
	await page.waitForTimeout(300);
	let failedAt = 0;
	const shake = await recordMotion(page, ".slide-submit", {
		durationMs: 800,
		during: async () => {
			failedAt = await page.evaluate(() => performance.now());
			await pushFrames(page, gradeFrames("error").slice(1), GRADE_STREAM);
			await endStream(page, GRADE_STREAM);
		},
	});
	const moving = shake.samples.filter((s) => s.t >= failedAt);
	const start = moving.find(
		(s, i) => i > 0 && Math.abs(s.cx - moving[i - 1].cx) > 0.05,
	);
	const settle = start ? settleTime(moving, start.t) : Number.POSITIVE_INFINITY;
	let reversals = 0;
	for (let i = 2; i < moving.length; i += 1) {
		const a = moving[i - 1].cx - moving[i - 2].cx;
		const b = moving[i].cx - moving[i - 1].cx;
		if (Math.abs(a) > 0.5 && Math.abs(b) > 0.5 && Math.sign(a) !== Math.sign(b))
			reversals += 1;
	}
	record("MQ shake settle ms", settle);
	record("MQ shake reversals", reversals);
	record("MQ-1 shake layout changes", layoutChanges(moving).length);
	expect(settle).toBeLessThanOrEqual(300);
	expect(reversals).toBeLessThanOrEqual(3);
	// 报错插入让面板变高一次（内容，不是动画）：严格计数照记，判定用“动画驱动”的变化。
	record(
		"MQ-1 shake animated layout changes",
		animatedLayoutChanges(moving).length,
	);
	expect(animatedLayoutChanges(moving)).toEqual([]);
	const offset = await submitThumb(page).evaluate(
		(el) => new DOMMatrix(getComputedStyle(el).transform).m41,
	);
	expect(Math.abs(offset)).toBeLessThan(1);
});

test("MQ turn：通关后翻页进入成森 ≤1000ms、无过冲；MQ-6 只在里程碑翻页", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 });
	await openQuiz(page);
	await submitAndGrade(page);
	await finishGrading(page);
	await page.locator(PANEL).waitFor();
	await page.waitForTimeout(700);
	let clickedAt = 0;
	// 量成森页的页面层本身：页面内容按需加载，出现时翻页可能已过半；旧页面不计入。
	const turn = await recordMotion(page, CANOPY_STAGE, {
		durationMs: 1400,
		during: async () => {
			clickedAt = await page.evaluate(() => performance.now());
			await page.getByRole("button", { name: "查看成森进度" }).click();
		},
	});
	const first = firstVisible(turn.samples.filter((s) => s.t >= clickedAt));
	if (!first) throw new Error("成森页没有出现");
	const settle = settleTime(turn.samples, first.t);
	const shape = overshoot(turn.samples, "x");
	record("MQ turn settle ms", settle);
	record("MQ turn overshoot %", shape.ratio * 100);
	record("MQ-1 turn layout changes", layoutChanges(turn.samples).length);
	expect(settle).toBeLessThanOrEqual(1000);
	expect(shape.ratio).toBeLessThanOrEqual(0.005);
	// 成森数据到达时页面高度变一次（内容）：严格计数照记，判定用“动画驱动”的变化。
	record(
		"MQ-1 turn animated layout changes",
		animatedLayoutChanges(turn.samples).length,
	);
	expect(animatedLayoutChanges(turn.samples)).toEqual([]);

	// MQ-6：普通换页不翻页（回到测验页是普通进入）。
	const plain = await recordMotion(page, ".forest-question-panel", {
		durationMs: 700,
		during: () => page.getByRole("link", { name: /成林/ }).first().click(),
	});
	const plainFirst = firstVisible(plain.samples);
	const widthChange = plainFirst
		? Math.max(
				...plain.samples
					.filter((s) => s.present)
					.map((s) => Math.abs(s.w / plainFirst.w - 1)),
			)
		: 0;
	record("MQ-6 plain navigation width change %", widthChange * 100);
	expect(widthChange).toBeLessThanOrEqual(0.05);
});

test("MQ-8 减少动效：rise 与 turn 都不动 transform，透明度 ≤120ms，结果相同", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 });
	await openQuiz(page, { reduced: true });
	await submitAndGrade(page);
	const rise = await recordMotion(page, PANEL, {
		during: () => finishGrading(page),
	});
	const shown = rise.samples.filter((s) => s.present);
	const moved = Math.max(
		...shown.map((s) => Math.hypot(s.cx - shown[0].cx, s.cy - shown[0].cy)),
	);
	const fadeStart = firstVisible(rise.samples);
	const opaque = rise.samples.find((s) => s.present && s.opacity >= 0.99);
	const fade = fadeStart && opaque ? opaque.t - fadeStart.t : 0;
	record("MQ-8 reduced rise movement px", moved);
	record("MQ-8 reduced rise fade ms", fade);
	expect(moved).toBeLessThanOrEqual(0.5);
	expect(fade).toBeLessThanOrEqual(120 + 34);
	await expect(page.getByRole("dialog", { name: "测验结果" })).toBeVisible();

	const turn = await recordMotion(page, CANOPY_STAGE, {
		durationMs: 700,
		during: () => page.getByRole("button", { name: "查看成森进度" }).click(),
	});
	const page2 = turn.samples.filter((s) => s.present);
	const widthChange = Math.max(
		...page2.map((s) => Math.abs(s.w / page2[0].w - 1)),
	);
	record("MQ-8 reduced turn width change %", widthChange * 100);
	expect(widthChange).toBeLessThanOrEqual(0.001);
	await expect(page).toHaveURL(/\/canopy$/);
});

async function measureRun(browser: Browser) {
	const context = await browser.newContext({
		viewport: { width: 1280, height: 800 },
	});
	const page = await context.newPage();
	await openQuiz(page);
	const session = await cdp(page);
	const layers = await trackLayers(session);
	await throttleCpu(session, RATE);

	// PF-1：按下滑块到滑块第一帧可见变化（拖动 6px）。
	const thumb = await submitThumb(page).boundingBox();
	if (!thumb) throw new Error("找不到滑块");
	const feedback = await recordMotion(page, ".slide-submit-thumb", {
		durationMs: 300,
		during: async () => {
			await page.mouse.move(
				thumb.x + thumb.width / 2,
				thumb.y + thumb.height / 2,
			);
			await page.mouse.down();
			await page.evaluate(() => {
				(window as unknown as { __downAt: number }).__downAt =
					performance.now();
			});
			await page.mouse.move(
				thumb.x + thumb.width / 2 + 6,
				thumb.y + thumb.height / 2,
			);
		},
	});
	const downAt = await page.evaluate(
		() => (window as unknown as { __downAt: number }).__downAt,
	);
	const firstMove = feedback.samples.find(
		(s, i) =>
			i > 0 && s.t >= downAt && Math.abs(s.cx - feedback.samples[0].cx) > 0.5,
	);
	record("PF-1 slide feedback ms (6x)", firstMove ? firstMove.t - downAt : 999);
	await page.mouse.up();
	await page.waitForTimeout(600);

	// PF-2：提交（键盘回车）的 Event Timing。
	await resetProbe(page);
	await submitThumb(page).focus();
	await page.keyboard.press("Enter");
	await pushFrames(page, gradeFrames("pass").slice(0, 2), GRADE_STREAM);
	await page.waitForTimeout(500);
	const probe = await readProbe(page);
	const keyEvents = probe.events.filter((e: { name: string }) =>
		/key/.test(e.name),
	);
	record(
		"PF-2 submit key event ms (6x)",
		Math.max(0, ...keyEvents.map((e: { duration: number }) => e.duration)),
	);

	// PF-3 / PF-5：结果升起期间的帧与图层。
	const before = await layers.count(page);
	let peak = before;
	const intervals = await frameIntervals(
		page,
		async () => {
			await finishGrading(page);
			for (let i = 0; i < 6; i += 1) {
				await page.waitForTimeout(80);
				peak = Math.max(peak, await layers.count(page));
			}
		},
		300,
	);
	record(
		"PF-3 long frames >50ms during rise (6x)",
		intervals.filter((d) => d > 50).length,
	);
	record(
		"PF-3 frame interval p95 ms during rise (6x)",
		percentile(intervals, 95),
	);
	record("PF-5 extra layers during rise", Math.max(0, peak - before));

	// PF-3：翻页进入成森。
	await page.waitForTimeout(500);
	const turnIntervals = await frameIntervals(
		page,
		() => page.getByRole("button", { name: "查看成森进度" }).click(),
		1100,
	);
	record(
		"PF-3 long frames >50ms during turn (6x)",
		turnIntervals.filter((d) => d > 50).length,
	);
	record(
		"PF-3 frame interval p95 ms during turn (6x)",
		percentile(turnIntervals, 95),
	);

	// PF-4：静止 5 秒，框架逐帧回调 0 次；PF-5：落定后图层回到基线附近。
	await throttleCpu(session, 1);
	await page.waitForTimeout(1500);
	await resetProbe(page);
	await page.waitForTimeout(5000);
	const idle = await readProbe(page);
	record("PF-4 idle rAF calls in 5s", idle.rafCalls);
	record(
		"PF-4 running animations offscreen",
		await page.evaluate(
			() =>
				document.getAnimations().filter((a) => {
					if (a.playState !== "running") return false;
					const target = (a.effect as KeyframeEffect | null)?.target;
					if (!(target instanceof Element)) return false;
					const r = target.getBoundingClientRect();
					return (
						r.bottom < 0 ||
						r.top > innerHeight ||
						r.right < 0 ||
						r.left > innerWidth
					);
				}).length,
		),
	);
	await context.close();
}

test("PF-1～PF-5：测验 → 提交 → 结果 → 翻页（5 次，降速 6 倍）", async ({
	browser,
}) => {
	test.setTimeout(600_000);
	for (let run = 0; run < RUNS; run += 1) await measureRun(browser);
	const med = (k: string) => median(results[k] ?? [Number.NaN]);
	const max = (k: string) => Math.max(...(results[k] ?? [Number.NaN]));
	const check = (k: string, limit: number) => {
		expect.soft(med(k), `${k} median`).toBeLessThanOrEqual(limit);
		expect.soft(max(k), `${k} max`).toBeLessThanOrEqual(limit * 1.5);
	};
	check("PF-1 slide feedback ms (6x)", 100);
	check("PF-2 submit key event ms (6x)", 200);
	check("PF-3 long frames >50ms during rise (6x)", 2);
	check("PF-3 frame interval p95 ms during rise (6x)", 34);
	check("PF-3 long frames >50ms during turn (6x)", 2);
	check("PF-3 frame interval p95 ms during turn (6x)", 34);
	check("PF-5 extra layers during rise", MORPH_EXTRA_LAYERS);
	expect.soft(max("PF-4 idle rAF calls in 5s")).toBe(0);
	expect.soft(max("PF-4 running animations offscreen")).toBe(0);
});

/** 每个用例结束就并入结果文件：某个用例失败导致 worker 重启时，前面测到的数字不丢。 */
test.afterEach(() => {
	const file = resolve(process.cwd(), "e2e/motion/m5-results.json");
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
		`${JSON.stringify({ measuredAt: new Date().toISOString(), page: QUIZ_URL, cpuThrottle: RATE, metrics: { ...previous, ...out } }, null, "\t")}\n`,
	);
});
