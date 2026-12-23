import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { installForest, QUIZ_URL } from "../support/forestFixtures";
import { installStudentMocks } from "../support/studentFixtures";

/**
 * 日常操作（docs/ui-design/12 §7.4、doc 13 MQ-13）：不挡点击，展开收起不跳。
 * 生产构建，接口用夹具。结果写到 daily-results.json。
 */
const RESULTS = resolve(import.meta.dirname, "daily-results.json");
const results: Record<string, number> = {};
const record = (key: string, value: number) => {
	results[key] = Number(value.toFixed(2));
};
test.afterEach(() => {
	const saved = existsSync(RESULTS)
		? (JSON.parse(readFileSync(RESULTS, "utf8")) as Record<string, number>)
		: {};
	writeFileSync(
		RESULTS,
		`${JSON.stringify({ ...saved, ...results }, null, "\t")}\n`,
	);
});

/** 放开点击的上限：两三帧之内（含路由、状态更新）。 */
const RELEASE_MAX_MS = 50;

/**
 * 按下 `close` 后，屏幕上 `target` 的中心多久点得到它。
 * 在页面里逐帧量，不受脚本往返时间影响。
 */
async function releaseTime(page: Page, close: string, target: string) {
	await page.evaluate(
		([target]) => {
			const w = window as unknown as { __free: Promise<number> };
			w.__free = new Promise((done) => {
				addEventListener(
					"click",
					(e) => {
						const t0 = e.timeStamp;
						const tick = () => {
							const el = document.querySelector(target) as Element;
							const r = el.getBoundingClientRect();
							const hit = document.elementFromPoint(
								r.x + r.width / 2,
								r.y + r.height / 2,
							);
							if (el.contains(hit)) done(performance.now() - t0);
							else requestAnimationFrame(tick);
						};
						requestAnimationFrame(tick);
					},
					{ capture: true, once: true },
				);
			});
		},
		[target],
	);
	await page.locator(close).first().click();
	return page.evaluate(
		() => (window as unknown as { __free: Promise<number> }).__free,
	);
}

const LEAF_TAB = '[data-nav-tab][href="/leaf"]';

for (const [name, url, open, close, target] of [
	[
		"完整画像",
		"/sprout",
		"text=查看完整画像",
		".overlay-content .ui-close-btn",
		LEAF_TAB,
	],
	[
		"AI 对话",
		"/sprout",
		".page-ai-mascot",
		'[aria-label="收起 AI 对话"]',
		LEAF_TAB,
	],
	[
		"本章目录",
		"/leaf/year_3_course_2",
		".leaf-loc-toc",
		".leaf-floating-markmap-close",
		".leaf-loc-toc",
	],
] as const)
	test(`MQ-13 关闭后立即可点：${name}`, async ({ page }) => {
		await installStudentMocks(page);
		await page.goto(url);
		await page.waitForTimeout(1200);
		await page.locator(open).first().click();
		await expect(page.locator(close).first()).toBeVisible();
		await page.waitForTimeout(600);
		const ms = await releaseTime(page, close, target);
		record(`MQ-13 release ms ${name}`, ms);
		expect(ms).toBeLessThanOrEqual(RELEASE_MAX_MS);
	});

test("MQ-13 关到一半又点开：从此刻的样子长回去，不留下看不见的浮层", async ({
	page,
}) => {
	await installStudentMocks(page);
	await page.goto("/sprout");
	await page.waitForTimeout(1200);
	const open = page.locator("text=查看完整画像").first();
	await open.scrollIntoViewIfNeeded();
	const box = await open.boundingBox();
	if (!box) throw new Error("找不到画像按钮");
	const at = [box.x + box.width / 2, box.y + box.height / 2] as const;
	await page.mouse.click(...at);
	const panel = page.locator(".overlay-content");
	await expect(panel).toBeVisible();
	await page.waitForTimeout(600);
	const full = await panel.boundingBox();
	await page.locator(".overlay-content .ui-close-btn").click();
	await page.waitForTimeout(60);
	await page.mouse.click(...at);
	await page.waitForTimeout(700);
	expect(await panel.boundingBox()).toEqual(full);
	await expect(panel).toHaveCSS("opacity", "1");
	await page.locator(".overlay-content .ui-close-btn").click();
	await expect(panel).toBeHidden();
});

/** 点一下 `press`，逐帧记下 `watch` 的位置和宽度（不可见的帧不记）。 */
async function boxesWhile(page: Page, press: string, watch: string, ms = 500) {
	await page.evaluate(
		([watch, ms]) => {
			const w = window as unknown as { __boxes: Promise<number[][]> };
			w.__boxes = new Promise((done) => {
				addEventListener(
					"click",
					(e) => {
						const out: number[][] = [];
						const tick = () => {
							const t = performance.now() - e.timeStamp;
							const el = document.querySelector(watch as string);
							if (el?.checkVisibility()) {
								const r = el.getBoundingClientRect();
								out.push([t, r.x, r.y, r.width]);
							}
							if (t < (ms as number)) requestAnimationFrame(tick);
							else done(out);
						};
						requestAnimationFrame(tick);
					},
					{ capture: true, once: true },
				);
			});
		},
		[watch, ms] as const,
	);
	await page.locator(press).first().click();
	return page.evaluate(
		() => (window as unknown as { __boxes: Promise<number[][]> }).__boxes,
	);
}

const spread = (values: number[]) => Math.max(...values) - Math.min(...values);

for (const [name, width] of [
	["桌面", 1280],
	["手机", 390],
] as const)
	test(`MQ-13 助教面板展开、收起途中位置和宽度不变：${name}`, async ({
		page,
	}) => {
		await installStudentMocks(page);
		await installForest(page);
		await page.setViewportSize({ width, height: 844 });
		await page.goto(QUIZ_URL);
		await page.waitForTimeout(1500);
		const summary = ".forest-ai-disclosure > summary";
		for (const step of ["展开", "收起"]) {
			const boxes = await boxesWhile(page, summary, ".forest-ai-panel");
			expect(boxes.length).toBeGreaterThan(2);
			const change = Math.max(
				spread(boxes.map(([, x]) => x)),
				spread(boxes.map(([, , , w]) => w)),
			);
			record(`MQ-13 ${name}助教${step} width/x change px`, change);
			expect(change).toBeLessThanOrEqual(1);
		}
		await expect(page.locator(".forest-ai-panel")).toBeHidden();
	});

test("MQ-13 目录章节收起、展开：下一章马上开始平滑让位，不先空等再跳", async ({
	page,
}) => {
	await installStudentMocks(page);
	await page.goto("/leaf/year_3_course_2");
	await page.waitForTimeout(1200);
	await page.locator(".leaf-loc-toc").click();
	await page.waitForTimeout(700);
	await page.evaluate(() => {
		const next = [...document.querySelectorAll(".leaf-markmap-card")].find(
			(el) => el.textContent?.includes("资源编排"),
		);
		next?.setAttribute("data-probe", "");
	});
	for (const step of ["收起", "展开"]) {
		const boxes = await boxesWhile(
			page,
			".leaf-markmap-child-toggle",
			"[data-probe]",
		);
		const ys = boxes.map(([, , y]) => y);
		const total = Math.abs((ys.at(-1) as number) - ys[0]);
		const start = boxes.find(
			([, , y]) => Math.abs(y - ys[0]) > 0.5,
		) as number[];
		const steps = ys.slice(1).map((y, i) => Math.abs(y - ys[i]));
		const settled = boxes.find(
			([, , y]) => Math.abs(y - (ys.at(-1) as number)) < 0.5,
		) as number[];
		record(`MQ-13 目录${step} starts ms`, start[0]);
		record(`MQ-13 目录${step} settles ms`, settled[0]);
		record(`MQ-13 目录${step} max step share`, Math.max(...steps) / total);
		expect(total).toBeGreaterThan(10);
		expect(start[0]).toBeLessThanOrEqual(80);
		expect(settled[0]).toBeLessThanOrEqual(300);
		// 一帧走完一大半就是“跳”。
		expect(Math.max(...steps) / total).toBeLessThanOrEqual(0.5);
	}
});
