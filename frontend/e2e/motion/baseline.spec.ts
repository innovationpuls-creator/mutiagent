import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { type Page, test } from "@playwright/test";
import {
	cdp,
	frameIntervals,
	installPerfProbe,
	memorySnapshot,
	readProbe,
	resetProbe,
	throttleCpu,
	trackLayers,
} from "../support/motion";
import { median, percentile } from "../support/motionAnalysis";
import { installStudentMocks } from "../support/studentFixtures";

/**
 * M1 性能基线（验收 §5）：在框架接入之前，测量现有叶茂页的 PF 指标。
 * 只在 UPDATE_BASELINE=1 时运行并覆盖 e2e/motion/baseline.json。
 * 每项 5 次，CPU 降速 6 倍（PF-1 另测不降速）。
 */
const RUNS = 5;
const RATE = 6;
const LEAF = "/leaf/year_3_course_2";

test.skip(
	!process.env.UPDATE_BASELINE,
	"仅在 UPDATE_BASELINE=1 时重新测量基线",
);

async function openLeaf(page: Page) {
	await installPerfProbe(page);
	await installStudentMocks(page);
	await page.goto(LEAF);
	await page
		.getByRole("heading", { name: "1.1 学习目标", exact: true })
		.waitFor();
	await page.waitForTimeout(800);
}

/** 按下（不松开）到按钮第一次出现可见变化的时间。 */
async function pressFeedback(page: Page, name: string | RegExp) {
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

function summary(values: number[]) {
	return {
		median: Number(median(values).toFixed(2)),
		max: Number(Math.max(...values).toFixed(2)),
		runs: values.map((v) => Number(v.toFixed(2))),
	};
}

test("measure baseline on the current leaf page", async ({ browser }) => {
	test.setTimeout(600_000);
	const results: Record<string, number[]> = {
		"PF-1 press feedback ms (no throttle)": [],
		"PF-1 press feedback ms (6x)": [],
		"PF-2 click event duration ms (6x)": [],
		"PF-3 long frames >50ms during nav toggle (6x)": [],
		"PF-3 frame interval p95 ms during nav toggle (6x)": [],
		"PF-4 idle rAF calls in 5s": [],
		"PF-4 running animations offscreen or hidden": [],
		"PF-5 extra layers during nav toggle": [],
		"PF-5 layers not reclaimed 500ms after": [],
		"PF-7 long task total ms on leaf load (6x)": [],
		"PF-7 longest task ms on leaf load (6x)": [],
		"PF-8 heap growth MB over 3 leaf↔forest cycles": [],
		"PF-8 DOM node growth over 3 cycles": [],
	};
	const push = (k: string, v: number) => results[k].push(v);

	for (let run = 0; run < RUNS; run += 1) {
		const context = await browser.newContext({
			viewport: { width: 1280, height: 800 },
		});
		const page = await context.newPage();
		const session = await cdp(page);

		// PF-7：冷启动（新上下文、先降速再打开）加载叶茂页期间的长任务
		await throttleCpu(session, RATE);
		await openLeaf(page);
		await page.waitForTimeout(700);
		const load = await readProbe(page);
		push(
			"PF-7 long task total ms on leaf load (6x)",
			load.longTasks.reduce((a, b) => a + b, 0),
		);
		push(
			"PF-7 longest task ms on leaf load (6x)",
			Math.max(0, ...load.longTasks),
		);

		push(
			"PF-1 press feedback ms (6x)",
			await pressFeedback(page, "收起章节导航"),
		);

		await page
			.getByRole("button", { name: /章节导航/ })
			.first()
			.waitFor();
		await page.waitForTimeout(800);

		// PF-2/3/5：章节导航收起动画
		const layers = await trackLayers(session);
		const before = await layers.count(page);
		await resetProbe(page);
		let peak = before;
		const intervals = await frameIntervals(
			page,
			async () => {
				await page
					.getByRole("button", { name: /章节导航/ })
					.first()
					.click();
				for (let i = 0; i < 4; i += 1)
					peak = Math.max(peak, await layers.count(page));
			},
			1200,
		);
		await page.waitForTimeout(500);
		const after = await layers.count(page);
		const probe = await readProbe(page);
		push(
			"PF-2 click event duration ms (6x)",
			Math.max(
				0,
				...probe.events
					.filter((e) => e.name === "click" || e.name === "pointerup")
					.map((e) => e.duration),
			),
		);
		push(
			"PF-3 long frames >50ms during nav toggle (6x)",
			intervals.filter((d) => d > 50).length,
		);
		push(
			"PF-3 frame interval p95 ms during nav toggle (6x)",
			percentile(intervals, 95),
		);
		push("PF-5 extra layers during nav toggle", Math.max(0, peak - before));
		push("PF-5 layers not reclaimed 500ms after", Math.max(0, after - before));

		// PF-4：静止 5 秒
		await throttleCpu(session, 1);
		await page.waitForTimeout(1500);
		await resetProbe(page);
		await page.waitForTimeout(5000);
		push("PF-4 idle rAF calls in 5s", (await readProbe(page)).rafCalls);
		push(
			"PF-4 running animations offscreen or hidden",
			await page.evaluate(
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
			),
		);

		// PF-8：叶茂 ↔ 成林 3 个来回
		const first = await memorySnapshot(session);
		for (let i = 0; i < 3; i += 1) {
			await page.goto("/forest/year_3_course_2?chapter_id=1");
			await page.waitForTimeout(600);
			await page.goto(LEAF);
			await page
				.getByRole("heading", { name: "1.1 学习目标", exact: true })
				.waitFor();
			await page.waitForTimeout(600);
		}
		const last = await memorySnapshot(session);
		push(
			"PF-8 heap growth MB over 3 leaf↔forest cycles",
			(last.heap - first.heap) / 1024 / 1024,
		);
		push("PF-8 DOM node growth over 3 cycles", last.nodes - first.nodes);

		// PF-1（不降速）：同一上下文另开一页
		const fresh = await context.newPage();
		await openLeaf(fresh);
		push(
			"PF-1 press feedback ms (no throttle)",
			await pressFeedback(fresh, "收起章节导航"),
		);

		await context.close();
	}

	const out = Object.fromEntries(
		Object.entries(results).map(([k, v]) => [k, summary(v)]),
	);
	const file = resolve(process.cwd(), "e2e/motion/baseline.json");
	writeFileSync(
		file,
		`${JSON.stringify({ measuredAt: new Date().toISOString(), page: LEAF, cpuThrottle: RATE, runs: RUNS, metrics: out }, null, "\t")}\n`,
	);
	console.log(JSON.stringify(out, null, 2));
});
