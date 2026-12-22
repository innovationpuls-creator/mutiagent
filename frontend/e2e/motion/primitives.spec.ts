import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { installStudentMocks } from "../support/studentFixtures";

/**
 * 常见交互的动效原语（docs/ui-design/12 §7.6，doc 13 MQ-12）：展开收起、进度条、加载提示。
 * 在生产构建的真实样式下，往页面里放一个最小的元素来量：不依赖某一页的数据。
 */
const results: Record<string, number> = {};
const record = (key: string, value: number) => {
	results[key] = Number(value.toFixed(2));
};
const RESULTS = resolve(import.meta.dirname, "primitives-results.json");
test.afterEach(() => {
	const saved = existsSync(RESULTS)
		? (JSON.parse(readFileSync(RESULTS, "utf8")) as Record<string, number>)
		: {};
	writeFileSync(
		RESULTS,
		`${JSON.stringify({ ...saved, ...results }, null, "\t")}\n`,
	);
});

async function open(page: Page, reduced = false) {
	await installStudentMocks(page);
	if (reduced) await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/sprout");
	await expect(page.locator("main [data-page-stage]")).toBeVisible();
	await page.waitForTimeout(400);
}

/** 每帧读一次，直到 ms 毫秒。 */
async function frames<T>(page: Page, ms: number, read: string): Promise<T[]> {
	return page.evaluate(
		async ([ms, read]) => {
			const fn = new Function(`return (${read})`) as () => unknown;
			const out: unknown[] = [];
			const t0 = performance.now();
			while (performance.now() - t0 < (ms as number)) {
				out.push(fn());
				await new Promise((r) => requestAnimationFrame(r));
			}
			return out;
		},
		[ms, read] as const,
	) as Promise<T[]>;
}

const DETAILS = `document.querySelector("#probe-details")`;
// 放进去的探针在顶栏下面：直接点摘要元素本身（和用户点击走同一条原生切换路径）。
const toggle = (page: Page) =>
	page.evaluate(() =>
		document.querySelector<HTMLElement>("#probe-details summary")?.click(),
	);
const content = `Number(getComputedStyle(${DETAILS}, "::details-content").opacity)`;

test("MQ-12 展开收起：内容淡入落位、收起先淡出再隐藏，箭头跟着转", async ({
	page,
}) => {
	await open(page);
	await page.evaluate(() => {
		const d = document.createElement("details");
		d.id = "probe-details";
		d.innerHTML = "<summary>查看依据</summary><p>依据正文</p>";
		document.querySelector("main")?.prepend(d);
	});
	await toggle(page);
	const opening = await frames<number>(page, 400, content);
	record("MQ-12 details open first opacity", opening[0]);
	expect(opening[0]).toBeLessThan(0.5);
	expect(opening.at(-1)).toBe(1);
	expect(opening.slice(1).every((o, i) => o >= opening[i] - 0.01)).toBe(true);
	const arrow = await page.evaluate(
		() =>
			getComputedStyle(
				document.querySelector("#probe-details summary") as Element,
				"::after",
			).transform,
	);
	expect(arrow).not.toBe("none");
	await toggle(page);
	const closing = await frames<number>(page, 400, content);
	// 收起不是硬切：第一帧还看得见，随后淡掉，淡完才真正合上。
	// 合上以后伪元素不再播放动画，不透明度回到 1，所以看最低值和 open，不看最后一帧。
	record("MQ-12 details close first opacity", closing[0]);
	expect(closing[0]).toBeGreaterThan(0.5);
	expect(Math.min(...closing)).toBeLessThan(0.35);
	expect(
		await page.evaluate(
			() => document.querySelector<HTMLDetailsElement>("#probe-details")?.open,
		),
	).toBe(false);
});

test("MQ-12 进度条：第一次出现从空长到当前值，数值变化时平滑过去", async ({
	page,
}) => {
	await open(page);
	await page.evaluate(() => {
		const track = document.createElement("div");
		track.style.inlineSize = "200px";
		track.style.blockSize = "8px";
		track.innerHTML =
			'<div id="probe-fill" class="motion-fill" style="--fill: 0.6; block-size: 100%; background: currentColor"></div>';
		document.querySelector("main")?.prepend(track);
	});
	const scale = `new DOMMatrix(getComputedStyle(document.querySelector("#probe-fill")).transform).a`;
	const growing = await frames<number>(page, 1000, scale);
	record("MQ-12 fill first scale", growing[0]);
	expect(growing[0]).toBeLessThan(0.2);
	expect(growing.at(-1)).toBeCloseTo(0.6, 2);
	expect(growing.slice(1).every((s, i) => s >= growing[i] - 0.001)).toBe(true);
	await page.evaluate(() =>
		document
			.querySelector<HTMLElement>("#probe-fill")
			?.style.setProperty("--fill", "0.9"),
	);
	const moving = await frames<number>(page, 1000, scale);
	expect(moving[0]).toBeLessThan(0.85);
	expect(moving.at(-1)).toBeCloseTo(0.9, 2);
});

test("MQ-12 加载提示：240ms 内不出现，之后淡入", async ({ page }) => {
	await open(page);
	await page.evaluate(() => {
		const s = document.createElement("section");
		s.id = "probe-loading";
		s.className = "ui-feedback";
		s.dataset.variant = "loading";
		s.textContent = "正在加载";
		document.querySelector("main")?.prepend(s);
	});
	const o = await frames<number>(
		page,
		700,
		`Number(getComputedStyle(document.querySelector("#probe-loading")).opacity)`,
	);
	const early = Math.max(...o.slice(0, 10));
	record("MQ-12 loading opacity within 160ms", early);
	expect(early).toBeLessThan(0.05);
	expect(o.at(-1)).toBe(1);
});

test("MQ-8 减少动效：展开、进度条直接就位，加载提示立即可见", async ({
	page,
}) => {
	await open(page, true);
	await page.evaluate(() => {
		const d = document.createElement("details");
		d.id = "probe-details";
		d.innerHTML = "<summary>查看依据</summary><p>依据正文</p>";
		const s = document.createElement("section");
		s.id = "probe-loading";
		s.className = "ui-feedback";
		s.dataset.variant = "loading";
		document.querySelector("main")?.prepend(d, s);
	});
	await toggle(page);
	const first = await frames<number>(page, 50, content);
	expect(first[0]).toBe(1);
	const loading = await page.evaluate(() =>
		Number(
			getComputedStyle(document.querySelector("#probe-loading") as Element)
				.opacity,
		),
	);
	record("MQ-8 reduced loading opacity", loading);
	expect(loading).toBe(1);
});
