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
			if (message.type() === "error" || message.type() === "warning") {
				consoleIssues.push(message.text());
			}
		});

		await page.setViewportSize(viewport);
		await page.goto("/");
		await expect(
			page.getByRole("heading", {
				name: "从一句轻声的提问，到一张自然舒展的学习地图。",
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
	// 示例直接是全部做完的终态
	await expect(page.locator('.login-step[data-state="done"]')).toHaveCount(3);
});

test("登录页示例一次只有一步在做，按顺序走完", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	await page.goto("/");
	await expect(page.locator(".login-demo")).toBeVisible();
	const seen = await page.evaluate(async () => {
		const out: string[] = [];
		const t0 = performance.now();
		while (performance.now() - t0 < 8000) {
			const steps = [...document.querySelectorAll<HTMLElement>(".login-step")];
			const active = steps.filter((s) => s.dataset.state === "active");
			if (active.length > 1) return ["MULTIPLE"];
			const state = steps.map((s) => s.dataset.state?.[0]).join("");
			if (out.at(-1) !== state) out.push(state);
			await new Promise((r) => setTimeout(r, 100));
		}
		return out;
	});
	// a = 正在做，d = 做完，p = 还没轮到
	expect(seen.slice(0, 4)).toEqual(["app", "dap", "dda", "ddd"]);
});
