import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { type Browser, expect, type Page, test } from "@playwright/test";
import {
	contractFrames,
	endStream,
	installStreamStub,
	pushFrames,
	type StreamStub,
} from "../support/leafStream";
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
	layoutChanges,
	MORPH_CLOSE_MS,
	MORPH_EXTRA_LAYERS,
	MORPH_MAX_STEP,
	MORPH_OPEN_MS,
	type MotionSample,
	maxJump,
	median,
	overshoot,
	percentile,
	settleTime,
} from "../support/motionAnalysis";
import { installStudentMocks } from "../support/studentFixtures";

/**
 * M6 画像、路径、报告的运动质量与性能验收（docs/ui-design/13 §6 M6 行）。
 * - 对话从 AI 角色升起（rise），关闭即回到角色；
 * - 对话里保存画像后，萌芽页画像卡在原位长出（grow），不滚动；
 * - 成长报告在报告卡里原位生成（进度 + grow），不滚动、上方内容不动。
 * 生产构建；对话帧、报告帧来自网关真实输出录下的契约夹具。结果写到 e2e/motion/m6-results.json。
 */
const RUNS = 5;
const RATE = 6;
const MORPH = '[data-testid="global-ai-widget-morph"]';
const OPEN_CHAT = { name: "打开 AI 学习助手" } as const;
const SPROUT_MASCOT = "main .page-ai-mascot.sprout-mascot";

function chatTrigger(page: Page) {
	return new URL(page.url()).pathname === "/sprout"
		? page.locator(SPROUT_MASCOT)
		: page.locator(MORPH).getByRole("button", OPEN_CHAT);
}

const CHAT_STREAM: StreamStub = { name: "chat", pattern: "/api/chat/message$" };
const REPORT_STREAM: StreamStub = {
	name: "report",
	pattern: "/api/branch/canopy/report/stream$",
};
const CANOPY = {
	courses: [
		{
			id: "year_1_course_1",
			title: "编程基础",
			grade: "year_1",
			status: "current",
			description: "完成编程基础",
			prerequisite_ids: [],
		},
	],
	growth_stage: 3,
	completed_count: 3,
	active_rate: 40,
	avg_score: 85,
	quiz_attempts: 1,
	milestones: [
		{
			date: "2026.09.01",
			title: "萌芽期 - 画像建立完成",
			desc: "开始建立自己的学习路径。",
			reached: true,
		},
	],
};
/** 对话会话的最小合法形状（前端会校验这些字段）。 */
const CHAT_SESSION = {
	session_id: "m6-session",
	reply_text: null,
	messages: [],
	profile: null,
	year_learning_paths: null,
	latest_grade_year: null,
	course_knowledge: null,
};
const results: Record<string, number[]> = {};
const record = (key: string, value: number) => {
	results[key] ??= [];
	results[key].push(Number(value.toFixed(2)));
};

async function countScrolls(page: Page) {
	await page.addInitScript(() => {
		const w = window as unknown as {
			__scrolls: number;
			__scrollStacks: string[];
		};
		w.__scrolls = 0;
		w.__scrollStacks = [];
		const count = () => {
			w.__scrolls += 1;
			w.__scrollStacks.push(new Error().stack ?? "");
		};
		// 只算页面级滚动（MQ-10 滚动劫持）；对话记录框自己滚到最新一条不算。
		Element.prototype.scrollIntoView = count;
		const elementScrollTo = Element.prototype.scrollTo;
		Element.prototype.scrollTo = function (...args: [ScrollToOptions?]) {
			if (this === document.scrollingElement || this === document.body) count();
			return elementScrollTo.apply(this, args);
		};
		window.scrollTo = count;
		window.scroll = count;
	});
}
const scrolls = async (page: Page) => {
	const { n, stacks } = await page.evaluate(() => {
		const w = window as unknown as {
			__scrolls: number;
			__scrollStacks: string[];
		};
		return { n: w.__scrolls, stacks: w.__scrollStacks };
	});
	if (n > 0) console.log("页面级滚动调用栈：\n", stacks.join("\n---\n"));
	return n;
};

async function openSprout(
	page: Page,
	options: { reduced?: boolean; path?: string } = {},
) {
	await installPerfProbe(page);
	await installStudentMocks(page);
	await installStreamStub(page, CHAT_STREAM);
	await countScrolls(page);
	await page.route("**/api/chat/start", (route) =>
		route.fulfill({
			json: CHAT_SESSION,
		}),
	);
	await page.route("**/api/chat/sessions/**", (route) =>
		route.fulfill({
			json: CHAT_SESSION,
		}),
	);
	if (options.reduced) await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto(options.path ?? "/sprout");
	if (!options.path || options.path === "/sprout") {
		await expect(page.locator(SPROUT_MASCOT)).toBeVisible();
		await expect(page.getByTestId("global-ai-widget-frame")).toHaveAttribute(
			"data-yield",
			"page-mascot",
		);
	} else {
		await expect(chatTrigger(page)).toBeVisible();
	}
	await page.waitForTimeout(500);
	// 进页时路由自己的滚动复位（ScrollRestoration）不算；从这里起计 AI 动作引起的滚动。
	await page.evaluate(() => {
		const w = window as unknown as {
			__scrolls: number;
			__scrollStacks: string[];
		};
		w.__scrolls = 0;
		w.__scrollStacks = [];
	});
}

async function openReport(page: Page) {
	await installPerfProbe(page);
	await installStudentMocks(page);
	await installStreamStub(page, REPORT_STREAM);
	await countScrolls(page);
	await page.route("**/api/branch/canopy", (route) =>
		route.fulfill({ json: CANOPY }),
	);
	await page.goto("/canopy");
	const trigger = page.getByRole("button", {
		name: "生成成长报告",
		exact: true,
	});
	await trigger.waitFor();
	await page.evaluate(() => {
		// 用户自己把报告卡滚进视野；之后程序不许再滚。
		// 用户手动滚动（原生滚动，不经被计数的 API）。
		const el = document.getElementById("growth-report");
		if (el) {
			const top = el.getBoundingClientRect().top + window.scrollY - 200;
			document.documentElement.scrollTop = top;
		}
	});
	await page.evaluate(() => {
		(window as unknown as { __scrolls: number }).__scrolls = 0;
	});
	await page.waitForTimeout(400);
	return trigger;
}

const centerOf = async (page: Page, selector: string) =>
	page
		.locator(selector)
		.first()
		.evaluate((el) => {
			const r = el.getBoundingClientRect();
			return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width };
		});

/** 变形中的帧：元素尺寸离开 AI 角色（宽度大于角色）的那些帧。 */
const growingFrames = (samples: MotionSample[], widgetWidth: number) =>
	samples.filter((s) => s.present && s.w > widgetWidth + 0.5);

function scaleOvershoot(samples: MotionSample[]) {
	const list = samples.filter((s) => s.present);
	const final = list.at(-1)?.w ?? 0;
	if (!final) return 0;
	return Math.max(0, ...list.map((s) => s.w / final - 1));
}

const firstPresent = (samples: MotionSample[]) =>
	samples.find((s) => s.present)?.t ?? 0;

test("MQ rise：对话由 AI 角色长成（第一帧就是角色的位置和大小），收起缩回角色；打开 ≤340ms、收起 ≤200ms、过冲 ≤3%；MQ-1/2/7", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 });
	await openSprout(page);
	const widget = await centerOf(page, SPROUT_MASCOT);
	const rise = await recordMotion(page, MORPH, {
		durationMs: 900,
		during: () => chatTrigger(page).click(),
	});
	const dialog = growingFrames(rise.samples, widget.w);
	const first = dialog[0];
	if (!first) throw new Error("对话框没有出现");
	// 物理上的起点：开始长大的那一帧，位置和大小都还是 AI 角色。
	const fromOrigin = Math.hypot(first.cx - widget.x, first.cy - widget.y);
	const startSize = first.w / widget.w;
	const final = dialog.at(-1);
	const axis =
		Math.abs((final?.cy ?? 0) - first.cy) >=
		Math.abs((final?.cx ?? 0) - first.cx)
			? "y"
			: "x";
	const shape = overshoot(dialog, axis);
	record("MQ-4 chat rise first frame px from AI", fromOrigin);
	record("MQ-4 chat rise first frame size × AI", startSize);
	record("MQ chat rise settle ms", settleTime(dialog, first.t));
	record("MQ chat rise overshoot %", shape.ratio * 100);
	record("MQ chat rise reversals", shape.reversals);
	record("MQ-1 chat rise layout changes", layoutChanges(dialog).length);
	record("MQ-2 chat rise max jump px", maxJump(dialog).px);
	record("MQ-2 chat rise max scale jump", maxJump(dialog).scale);
	expect(fromOrigin).toBeLessThanOrEqual(8);
	expect(startSize).toBeLessThanOrEqual(1.2);
	expect(settleTime(dialog, first.t)).toBeLessThanOrEqual(MORPH_OPEN_MS);
	expect(shape.ratio).toBeLessThanOrEqual(0.03);
	expect(shape.reversals).toBeLessThanOrEqual(1);
	expect(layoutChanges(dialog)).toEqual([]);
	expect(maxJump(dialog).px).toBeLessThanOrEqual(MORPH_MAX_STEP.px);
	expect(maxJump(dialog).scale).toBeLessThanOrEqual(MORPH_MAX_STEP.scale);

	const running = await page.evaluate(
		() =>
			document.getAnimations().filter((a) => a.playState === "running").length,
	);
	record("MQ-7 running animations while chat open", running);
	expect(running).toBeLessThanOrEqual(12);
	// 展开期间页面层进入 wait（略缩），收起后恢复。
	const stageScale = () =>
		page
			.locator('[data-page-stage="/sprout"]')
			.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a);
	await expect.poll(stageScale).toBeLessThan(1);

	// 收起：一路缩回 AI 角色，最后一帧就在角色处、和角色一样大，中间对话框一直在（不消失）。
	const fall = await recordMotion(page, MORPH, {
		durationMs: 900,
		during: () => page.getByRole("button", { name: "收起 AI 对话" }).click(),
	});
	const shrinking = growingFrames(fall.samples, widget.w);
	const last = shrinking.at(-1);
	if (!last) throw new Error("对话框没有缩回 AI 角色");
	const toOrigin = Math.hypot(last.cx - widget.x, last.cy - widget.y);
	const endSize = last.w / widget.w;
	const gaps = fall.samples
		.slice(0, fall.samples.indexOf(last) + 1)
		.filter((s) => !s.present).length;
	record("MQ-4 chat collapse last frame px from AI", toOrigin);
	record("MQ-4 chat collapse last frame size × AI", endSize);
	record("MQ-2 chat collapse max jump px", maxJump(shrinking).px);
	record("MQ-2 chat collapse max scale jump", maxJump(shrinking).scale);
	// 从开始缩小前的最后一帧算起，不含录制开始到按下之间的等待。
	const open = shrinking[0].w;
	const leaving = shrinking.findIndex((s) => Math.abs(s.w / open - 1) > 0.002);
	const collapse = settleTime(shrinking, shrinking[leaving - 1]?.t ?? 0);
	record("MQ chat collapse settle ms", collapse);
	expect(collapse).toBeLessThanOrEqual(MORPH_CLOSE_MS);
	expect(toOrigin).toBeLessThanOrEqual(8);
	expect(endSize).toBeLessThanOrEqual(1.2);
	expect(gaps).toBe(0);
	expect(maxJump(shrinking).px).toBeLessThanOrEqual(MORPH_MAX_STEP.px);
	expect(maxJump(shrinking).scale).toBeLessThanOrEqual(MORPH_MAX_STEP.scale);
	await expect(page.locator(SPROUT_MASCOT)).toBeVisible();
	await expect(page.locator(SPROUT_MASCOT)).toHaveCSS("opacity", "1");
	await expect(page.locator(SPROUT_MASCOT)).toBeFocused();
	await expect.poll(stageScale).toBe(1);
	expect(await scrolls(page)).toBe(0);
});

test("MQ-8 减少动效：对话只淡入，不位移，≤120ms", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 });
	await openSprout(page, { reduced: true });
	const widget = await centerOf(page, SPROUT_MASCOT);
	const rise = await recordMotion(page, MORPH, {
		durationMs: 600,
		during: () => chatTrigger(page).click(),
	});
	const dialog = growingFrames(rise.samples, widget.w);
	const moved = Math.max(
		0,
		...dialog.map((s) => Math.hypot(s.cx - dialog[0].cx, s.cy - dialog[0].cy)),
	);
	const shown = dialog.find((s) => s.opacity > 0.01);
	const opaque = dialog.find((s) => s.opacity >= 0.99);
	if (!shown || !opaque) throw new Error("没有采到对话显示及完全不透明的帧");
	const fade = opaque.t - shown.t;
	record("MQ-8 reduced chat rise movement px", moved);
	record("MQ-8 reduced chat rise fade ms", fade);
	expect(moved).toBeLessThanOrEqual(0.5);
	expect(fade).toBeLessThanOrEqual(120 + 34);
});

async function sendProfileTurn(page: Page) {
	await chatTrigger(page).click();
	const input = page.getByRole("textbox", { name: "发送给 AI 的消息" });
	await input.fill("我现在大三，软件工程专业");
	await page.getByRole("button", { name: "发送消息" }).click();
	// 等这一轮的对话流真正打开，再收起对话框。
	await page.waitForFunction(() => {
		const s = (
			window as unknown as {
				__streams: Record<string, { openedFor: number }>;
			}
		).__streams.chat;
		return s.openedFor > 0;
	});
}

test("画像：对话里保存画像后，画像卡在原位长出，不滚动、不跳", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 });
	await openSprout(page);
	await sendProfileTurn(page);
	await page.getByRole("button", { name: "收起 AI 对话" }).click();
	// 收起要先缩回 AI 角色、页面层再从 wait 恢复：等页面层回到原大小再量画像卡的位置。
	await expect(page.locator(SPROUT_MASCOT)).toBeVisible();
	await expect
		.poll(() =>
			page
				.locator('[data-page-stage="/sprout"]')
				.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a),
		)
		.toBe(1);
	const slot = await centerOf(page, ".hero-profile-slot");
	const grow = await recordMotion(page, ".hero-profile-grow", {
		durationMs: 1200,
		during: async () => {
			await pushFrames(
				page,
				contractFrames("chat-profile-saved", ""),
				CHAT_STREAM,
			);
			await endStream(page, CHAT_STREAM);
		},
	});
	const start = firstPresent(grow.samples);
	const list = grow.samples.filter((s) => s.present);
	if (list.length === 0) throw new Error("画像卡没有原位长出");
	const settled = list.at(-1);
	const drift = settled
		? Math.hypot(settled.cx - slot.x, settled.cy - slot.y)
		: 0;
	record("MQ profile grow settle ms", settleTime(grow.samples, start));
	record(
		"MQ profile grow scale overshoot %",
		scaleOvershoot(grow.samples) * 100,
	);
	record("MQ-1 profile grow layout changes", layoutChanges(list).length);
	record("MQ-2 profile grow max jump px", maxJump(list).px);
	record("MQ profile card drift px", drift);
	expect(settleTime(grow.samples, start)).toBeLessThanOrEqual(700);
	expect(scaleOvershoot(grow.samples)).toBeLessThanOrEqual(0.04);
	expect(layoutChanges(list)).toEqual([]);
	expect(maxJump(list).px).toBeLessThanOrEqual(40);
	expect(drift).toBeLessThanOrEqual(1);
	expect(await scrolls(page)).toBe(0);
});

test("路径：对话里生成新路径后，繁枝课程在原位长出，再提示从哪里开始", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 });
	await openSprout(page, { path: "/branch" });
	await expect(page.getByText("当前课程").first()).toBeVisible();
	await sendProfileTurn(page);
	await page.getByRole("button", { name: "收起 AI 对话" }).click();
	// 收起对话后背后的页面从 98.5% 复原：等页面层的缩放完全回到 1 再记位置，否则记下的是缩小中的位置。
	const puck = '.trail-stop[data-status="current"] .trail-puck';
	await expect
		.poll(
			() =>
				page
					.locator("main [data-page-stage]")
					.evaluate((el) => getComputedStyle(el).transform),
			{ timeout: 5000 },
		)
		.toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
	const card = await centerOf(page, puck);
	const grow = await recordMotion(
		page,
		'.trail-path[data-grown] .trail-stop[data-status="current"]',
		{
			durationMs: 1200,
			during: async () => {
				await pushFrames(
					page,
					contractFrames("chat-path-generated", ""),
					CHAT_STREAM,
				);
				await endStream(page, CHAT_STREAM);
			},
		},
	);
	const start = firstPresent(grow.samples);
	const list = grow.samples.filter((s) => s.present);
	if (list.length === 0) throw new Error("课程没有原位长出");
	const after = await centerOf(page, puck);
	const drift = Math.hypot(after.x - card.x, after.y - card.y);
	console.log("DRIFT", JSON.stringify({ card, after }));
	record("MQ path grow settle ms", settleTime(grow.samples, start));
	record("MQ path grow scale overshoot %", scaleOvershoot(grow.samples) * 100);
	record("MQ-1 path grow layout changes", layoutChanges(list).length);
	record("MQ-2 path grow max jump px", maxJump(list).px);
	record("MQ path card drift px", drift);
	expect(settleTime(grow.samples, start)).toBeLessThanOrEqual(700);
	expect(scaleOvershoot(grow.samples)).toBeLessThanOrEqual(0.04);
	expect(layoutChanges(list)).toEqual([]);
	expect(maxJump(list).px).toBeLessThanOrEqual(40);
	expect(drift).toBeLessThanOrEqual(1);
	await expect(page.getByText("点击此处，开启第一章学习")).toBeVisible();
	expect(await scrolls(page)).toBe(0);
});

test("报告：在报告卡里原位生成，按钮不动、不滚动，正文原位长出", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 });
	const trigger = await openReport(page);
	const before = await trigger.boundingBox();
	const scrollBefore = await page.evaluate(() => window.scrollY);
	await trigger.click();
	const frames = contractFrames("canopy-report-pass", "");
	await pushFrames(page, frames.slice(0, -1), REPORT_STREAM);
	await expect(
		page.getByRole("region", { name: "AI 成长报告" }).getByRole("status"),
	).toBeVisible();
	const during = await page
		.locator(".canopy-report-trigger")
		.first()
		.boundingBox();
	const shift = Math.abs((during?.y ?? 0) - (before?.y ?? 0));
	const scrolled = (await page.evaluate(() => window.scrollY)) - scrollBefore;
	record("MQ-10 report page scroll px while generating", Math.abs(scrolled));
	record("MQ-10 report trigger shift px while generating", shift);
	expect(shift).toBeLessThanOrEqual(1);

	const grow = await recordMotion(page, ".growth-report-body", {
		durationMs: 1200,
		during: async () => {
			await pushFrames(page, frames.slice(-1), REPORT_STREAM);
			await endStream(page, REPORT_STREAM);
		},
	});
	const start = firstPresent(grow.samples);
	const list = grow.samples.filter((s) => s.present);
	if (list.length === 0) throw new Error("报告正文没有出现");
	record("MQ report grow settle ms", settleTime(grow.samples, start));
	record(
		"MQ report grow scale overshoot %",
		scaleOvershoot(grow.samples) * 100,
	);
	record("MQ-2 report grow max jump px", maxJump(list).px);
	expect(settleTime(grow.samples, start)).toBeLessThanOrEqual(700);
	expect(scaleOvershoot(grow.samples)).toBeLessThanOrEqual(0.04);
	expect(maxJump(list).px).toBeLessThanOrEqual(40);
	expect(await scrolls(page)).toBe(0);
});

async function measureRun(browser: Browser) {
	const context = await browser.newContext({
		viewport: { width: 1280, height: 800 },
	});
	const page = await context.newPage();
	await openSprout(page);
	const session = await cdp(page);
	const layers = await trackLayers(session);
	const base = await layers.count(page);
	await throttleCpu(session, RATE);

	// PF-2：打开对话这一下的 Event Timing。
	await resetProbe(page);
	let peak = base;
	const riseIntervals = await frameIntervals(
		page,
		async () => {
			await chatTrigger(page).click();
			for (let i = 0; i < 6; i += 1) {
				await page.waitForTimeout(80);
				peak = Math.max(peak, await layers.count(page));
			}
		},
		300,
	);
	const probe = await readProbe(page);
	record(
		"PF-2 open chat click event ms (6x)",
		Math.max(
			0,
			...probe.events
				.filter((e: { name: string }) => /click|pointer/.test(e.name))
				.map((e: { duration: number }) => e.duration),
		),
	);
	record(
		"PF-3 long frames >50ms during chat rise (6x)",
		riseIntervals.filter((d) => d > 50).length,
	);
	record(
		"PF-3 frame interval p95 ms during chat rise (6x)",
		percentile(riseIntervals, 95),
	);
	record("PF-5 extra layers during chat rise", Math.max(0, peak - base));

	// PF-5：收起 500ms 后图层回到打开前。
	await throttleCpu(session, 1);
	await page.getByRole("button", { name: "收起 AI 对话" }).click();
	await page.waitForTimeout(800);
	record(
		"PF-5 layers not reclaimed after chat close",
		Math.max(0, (await layers.count(page)) - base),
	);

	// PF-4：静止 5 秒，框架逐帧回调 0 次。
	await page.waitForTimeout(1000);
	await resetProbe(page);
	await page.waitForTimeout(5000);
	record(
		"PF-4 idle rAF calls in 5s (sprout)",
		(await readProbe(page)).rafCalls,
	);
	await context.close();
}

async function measureReportRun(browser: Browser) {
	const context = await browser.newContext({
		viewport: { width: 1280, height: 800 },
	});
	const page = await context.newPage();
	const trigger = await openReport(page);
	const session = await cdp(page);
	await throttleCpu(session, RATE);
	const frames = contractFrames("canopy-report-pass", "");
	await trigger.click();
	const intervals = await frameIntervals(
		page,
		async () => {
			await pushFrames(page, frames, REPORT_STREAM);
			await endStream(page, REPORT_STREAM);
		},
		900,
	);
	record(
		"PF-3 long frames >50ms during report (6x)",
		intervals.filter((d) => d > 50).length,
	);
	record(
		"PF-3 frame interval p95 ms during report (6x)",
		percentile(intervals, 95),
	);
	await throttleCpu(session, 1);
	// 送达后的笑脸会停留一段时间，回到平静后才开始量空闲帧。
	await expect(
		page.locator(`${MORPH} .eyes:not([data-hover-face])`),
	).toHaveAttribute("data-mood", "idle");
	await page.waitForTimeout(500);
	await resetProbe(page);
	await page.waitForTimeout(5000);
	record(
		"PF-4 idle rAF calls in 5s (canopy)",
		(await readProbe(page)).rafCalls,
	);
	await context.close();
}

test("PF-2～PF-5：打开对话、生成报告（5 次，降速 6 倍）", async ({
	browser,
}) => {
	test.setTimeout(600_000);
	for (let run = 0; run < RUNS; run += 1) {
		await measureRun(browser);
		await measureReportRun(browser);
	}
	const med = (k: string) => median(results[k] ?? [Number.NaN]);
	const max = (k: string) => Math.max(...(results[k] ?? [Number.NaN]));
	const check = (k: string, limit: number) => {
		expect.soft(med(k), `${k} median`).toBeLessThanOrEqual(limit);
		expect.soft(max(k), `${k} max`).toBeLessThanOrEqual(limit * 1.5);
	};
	check("PF-2 open chat click event ms (6x)", 200);
	check("PF-3 long frames >50ms during chat rise (6x)", 2);
	check("PF-3 frame interval p95 ms during chat rise (6x)", 34);
	check("PF-3 long frames >50ms during report (6x)", 2);
	check("PF-3 frame interval p95 ms during report (6x)", 34);
	check("PF-5 extra layers during chat rise", MORPH_EXTRA_LAYERS);
	expect.soft(max("PF-5 layers not reclaimed after chat close")).toBe(0);
	expect.soft(max("PF-4 idle rAF calls in 5s (sprout)")).toBe(0);
	expect.soft(max("PF-4 idle rAF calls in 5s (canopy)")).toBe(0);
});

/** 每个用例结束就并入结果文件：某个用例失败导致 worker 重启时，前面测到的数字不丢。 */
test.afterEach(() => {
	const file = resolve(process.cwd(), "e2e/motion/m6-results.json");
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
		`${JSON.stringify({ measuredAt: new Date().toISOString(), pages: ["/sprout", "/canopy"], cpuThrottle: RATE, metrics: { ...previous, ...out } }, null, "\t")}\n`,
	);
});
