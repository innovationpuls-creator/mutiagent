import { expect, test } from "@playwright/test";
import {
	axeViolations,
	clippedText,
	horizontalOverflow,
} from "./support/visual";

const viewports = [
	{ name: "mobile", width: 375, height: 812 },
	{ name: "tablet", width: 768, height: 900 },
	{ name: "desktop", width: 1280, height: 900 },
] as const;

for (const viewport of viewports) {
	test(`auth page renders cleanly at ${viewport.name}`, async ({ page }) => {
		const consoleIssues: string[] = [];
		page.on("console", (message) => {
			// 无头浏览器用软件 GL 时，驱动会报性能提示（GPU stall），与页面无关
			if (message.text().includes("GL Driver Message")) return;
			if (message.type() === "error" || message.type() === "warning") {
				consoleIssues.push(message.text());
			}
		});

		await page.setViewportSize(viewport);
		await page.goto("/");
		await expect(
			page.getByRole("heading", {
				name: "一句提问，长成一片森林。",
			}),
		).toBeVisible();
		await expect(page.getByText("one-tree")).toBeVisible();
		// 表单在第一屏里：手机上不用先滑过整屏标语才找到登录。
		await expect(
			page.getByRole("button", { name: "进入系统" }),
		).toBeInViewport();
		await expect(
			page.getByRole("button", { name: /学习通登录|QQ 登录/ }),
		).toHaveCount(0);
		// 进场走完再查版面
		await page.waitForTimeout(1200);
		expect(await horizontalOverflow(page)).toBe(0);
		expect(await clippedText(page, ".auth-page")).toEqual([]);
		expect(await axeViolations(page, ".auth-page")).toEqual([]);
		await page.screenshot({ path: `test-results/auth-${viewport.name}.png` });

		await page.getByRole("tab", { name: "注册" }).click();
		await expect(page.getByRole("button", { name: "完成注册" })).toBeVisible();
		await page.waitForTimeout(600);
		expect(await horizontalOverflow(page)).toBe(0);
		expect(await axeViolations(page, ".auth-page")).toEqual([]);
		expect(consoleIssues).toEqual([]);
	});
}

test("reduced motion disables active animations", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/");
	await expect(page.getByRole("button", { name: "进入系统" })).toBeVisible();
	const animationCount = await page
		.locator(".auth-page")
		.evaluate((element) => element.getAnimations({ subtree: true }).length);
	expect(animationCount).toBe(0);
	// 树林直接是长成后的静止画面，五个阶段全部点亮
	await expect(page.locator(".login-grove-canvas.is-ready")).toBeVisible();
	await expect(
		page.locator('.login-stages li[data-state="pending"]'),
	).toHaveCount(0);
});

test("登录页树林按五个阶段依次长成，阶段名一次只亮一个", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	await page.goto("/");
	await expect(page.locator(".login-grove-canvas.is-ready")).toBeVisible();
	const seen = await page.evaluate(async () => {
		const out: string[] = [];
		const t0 = performance.now();
		while (performance.now() - t0 < 10000) {
			const items = [
				...document.querySelectorAll<HTMLElement>(".login-stages li"),
			];
			if (items.filter((s) => s.dataset.state === "active").length > 1) {
				return ["MULTIPLE"];
			}
			const state = items.map((s) => s.dataset.state?.[0]).join("");
			if (out.at(-1) !== state) out.push(state);
			await new Promise((r) => setTimeout(r, 80));
		}
		return out;
	});
	// a = 正在长，d = 长过了，p = 还没到
	expect(seen.filter((s) => s !== "ppppp")).toEqual([
		"apppp",
		"dappp",
		"ddapp",
		"dddap",
		"dddda",
	]);
	// 树林真的画出来了：画布不是空白
	// WebGL 每帧画完就清空缓冲：在同一帧里、渲染之后读
	const painted = await page.locator(".login-grove-canvas canvas").evaluate(
		(canvas: HTMLCanvasElement) =>
			new Promise<number>((resolve) =>
				requestAnimationFrame(() => {
					const probe = document.createElement("canvas");
					probe.width = 64;
					probe.height = 64;
					const ctx = probe.getContext("2d");
					if (!ctx) return resolve(0);
					ctx.drawImage(canvas, 0, 0, 64, 64);
					const data = ctx.getImageData(0, 0, 64, 64).data;
					let opaque = 0;
					for (let i = 3; i < data.length; i += 4) if (data[i] > 200) opaque++;
					resolve(opaque);
				}),
			),
	);
	expect(painted).toBeGreaterThan(40);
});
