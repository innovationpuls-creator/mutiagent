import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

/** 验收 VS-1～VS-6 的页面内检查（docs/ui-design/13 §6），各页面的验收共用。 */

// 测试兜底把没 mock 的接口回 404（isolateApi），AI 组件的模型目录属于这类，与被测页面无关。
const UNMOCKED = /\/api\/(model-config|ai\/models\/catalog)$/;

/** VS-4：收集 console error / warning 与未捕获异常。 */
export function watchConsole(page: Page): string[] {
	const errors: string[] = [];
	page.on("console", (message) => {
		if (message.type() !== "error" && message.type() !== "warning") return;
		const url = message.location().url;
		if (UNMOCKED.test(url) && message.text().includes("404")) return;
		// 全站背景是 WebGL 渐变：Chromium 的 GL 驱动性能提示（GPU stall due to ReadPixels）来自浏览器本身，不是页面问题
		if (message.text().includes("GL Driver Message")) return;
		errors.push(`${message.text()} ${url}`);
	});
	page.on("pageerror", (error) => errors.push(error.message));
	return errors;
}

/** VS-1：横向溢出的像素数（≤ 0 为通过）。 */
export const horizontalOverflow = (page: Page) =>
	page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

/** VS-2：被截断且没有省略号的叶子文本。 */
export const clippedText = (page: Page, root: string) =>
	page.evaluate(
		(selector) =>
			[...document.querySelectorAll(`${selector} *`)]
				.filter(
					(el) => el.children.length === 0 && (el.textContent ?? "").trim(),
				)
				.filter((el) => {
					const cs = getComputedStyle(el);
					// 只给读屏的隐藏文字（1px 裁切）不算溢出。
					const r = el.getBoundingClientRect();
					if (r.width <= 1 && r.height <= 1) return false;
					return (
						el.scrollWidth > el.clientWidth + 1 &&
						cs.textOverflow !== "ellipsis" &&
						cs.overflowX !== "visible"
					);
				})
				.map((el) => el.textContent?.slice(0, 20)),
		root,
	);

/** VS-3：可交互元素两两相交（面积 > 0.25px²）的名单。 */
export const overlaps = (page: Page, selector: string) =>
	page.evaluate((query) => {
		const rects = [...document.querySelectorAll(query)]
			.map((el) => ({
				name:
					el.getAttribute("aria-label") ??
					el.textContent?.trim().slice(0, 12) ??
					"",
				r: el.getBoundingClientRect(),
			}))
			.filter(({ r }) => r.width > 0 && r.height > 0);
		const hits: string[] = [];
		for (let i = 0; i < rects.length; i += 1)
			for (let j = i + 1; j < rects.length; j += 1) {
				const a = rects[i].r;
				const b = rects[j].r;
				const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
				const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
				if (w > 0.5 && h > 0.5)
					hits.push(`${rects[i].name} × ${rects[j].name}`);
			}
		return hits;
	}, selector);

/** VS-6：axe 的 WCAG 2 A/AA 违规（范围限定在被测区域）。 */
export async function axeViolations(page: Page, include: string) {
	const axe = await new AxeBuilder({ page })
		.include(include)
		.withTags(["wcag2a", "wcag2aa"])
		.analyze();
	return axe.violations.map(
		(v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
	);
}

export const VIEWPORTS = [
	{ name: "desktop", width: 1280, height: 800 },
	{ name: "tablet", width: 768, height: 1024 },
	{ name: "mobile", width: 375, height: 812 },
] as const;
