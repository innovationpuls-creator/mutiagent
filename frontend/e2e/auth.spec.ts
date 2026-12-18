import { expect, type Page, test } from "@playwright/test";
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

function collectConsole(page: Page) {
	const issues: string[] = [];
	page.on("console", (message) => {
		// 首页背景是 WebGL 渐变：Chromium 的 GL 驱动性能提示（GPU stall due to ReadPixels）来自浏览器本身，不是页面问题
		const text = message.text();
		if (text.includes("GL Driver Message")) return;
		if (message.type() === "error" || message.type() === "warning") {
			issues.push(text);
		}
	});
	page.on("pageerror", (error) => issues.push(error.message));
	return issues;
}

for (const viewport of viewports) {
	test(`首页在 ${viewport.name} 下完整、无溢出、无障碍`, async ({ page }) => {
		const issues = collectConsole(page);
		await page.setViewportSize(viewport);
		await page.goto("/");
		await expect(
			page.getByRole("heading", {
				level: 1,
				name: "说出目标，一整年的课排好了。",
			}),
		).toBeVisible();
		// 主按钮在第一屏
		await expect(
			page.getByRole("link", { name: /开始学习/ }).first(),
		).toBeInViewport();
		await expect(
			page.getByRole("img", { name: "叶茂·课程学习界面" }),
		).toBeVisible();
		await page.waitForTimeout(1500);
		expect(await horizontalOverflow(page)).toBe(0);
		expect(await axeViolations(page, ".lp-root")).toEqual([]);
		await page.screenshot({
			path: `test-results/landing-${viewport.name}.png`,
		});
		expect(issues).toEqual([]);
	});

	test(`登录页在 ${viewport.name} 下“进入系统”在第一屏`, async ({ page }) => {
		const issues = collectConsole(page);
		await page.setViewportSize(viewport);
		await page.goto("/login");
		await expect(
			page.getByRole("button", { name: "进入系统" }),
		).toBeInViewport();
		await expect(
			page.getByRole("button", { name: /学习通登录|QQ 登录/ }),
		).toHaveCount(0);
		await page.waitForTimeout(1000);
		expect(await horizontalOverflow(page)).toBe(0);
		expect(await clippedText(page, ".auth-page")).toEqual([]);
		expect(await axeViolations(page, ".auth-page")).toEqual([]);
		await page.screenshot({ path: `test-results/auth-${viewport.name}.png` });

		await page.getByRole("tab", { name: "注册" }).click();
		await expect(page.getByRole("button", { name: "完成注册" })).toBeVisible();
		await page.waitForTimeout(600);
		expect(await horizontalOverflow(page)).toBe(0);
		expect(await axeViolations(page, ".auth-page")).toEqual([]);
		expect(issues).toEqual([]);
	});
}

test("首页“开始学习”直接打开注册，登录页能回到首页", async ({ page }) => {
	await page.goto("/");
	await page
		.getByRole("link", { name: /开始学习/ })
		.first()
		.click();
	await expect(page).toHaveURL(/\/login\?mode=register$/);
	await expect(page.getByRole("button", { name: "完成注册" })).toBeVisible();
	await page.getByRole("link", { name: /返回首页/ }).click();
	await expect(page).toHaveURL(/\/$/);
	await page.getByRole("link", { name: "我已有账号" }).click();
	await expect(page.getByRole("button", { name: "进入系统" })).toBeVisible();
});

test("逐步动画：点哪一步，窗口里就换成那一步", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	await page.goto("/");
	await page.locator(".lp-lesson").scrollIntoViewIfNeeded();
	await page.getByRole("button", { name: "第 5 步" }).click();
	await expect(page.getByRole("button", { name: "第 5 步" })).toHaveAttribute(
		"aria-pressed",
		"true",
	);
	await expect(
		page.getByRole("img", { name: /逐步动画.*第 5 步/ }),
	).toBeVisible();
	await expect(page.locator(".lp-lesson-frames img[data-active]")).toHaveCount(
		1,
	);
});

test("登录页的 AI 角色：输账号时看着、输密码时捂眼，打字不会被清空", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	await page.goto("/login");
	const mascot = page.locator(".auth-mascot");
	const account = page.locator("input[name=account]");
	await account.click();
	await page.keyboard.type("abc@example.com");
	await expect(account).toHaveValue("abc@example.com");
	await expect(mascot).toHaveAttribute("data-mode", "follow");
	await page.locator("input[name=password]").click();
	await page.keyboard.type("secret");
	await expect(mascot).toHaveAttribute("data-mode", "cover");
	await expect(account).toHaveValue("abc@example.com");
	await account.click();
	await expect(mascot).toHaveAttribute("data-mode", "follow");
});

test("减少动效：首页和登录页都没有在跑的动画", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	for (const path of ["/", "/login"]) {
		await page.goto(path);
		await page.waitForTimeout(800);
		const running = await page
			.locator(".lp-root")
			.evaluate(
				(root) =>
					root
						.getAnimations({ subtree: true })
						.filter((a) => a.playState === "running").length,
			);
		expect(running, path).toBe(0);
	}
});
