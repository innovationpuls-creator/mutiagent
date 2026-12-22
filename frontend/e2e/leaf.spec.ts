import { expect, test } from "@playwright/test";
import { installStudentMocks as installMocks } from "./support/studentFixtures";

test("branch opens current courses and explains locked courses", async ({
	page,
}) => {
	await installMocks(page);
	await page.goto("/branch");

	await expect(page.getByRole("heading", { name: "你的路径" })).toBeVisible();
	await page
		.getByRole("button", {
			name: /大三第 3 门课程（为你规划）：锁定课程，未开放/,
		})
		.click();
	await expect(page.getByRole("status")).toHaveText("学完「当前课程」后解锁");
	await expect(page).toHaveURL(/\/branch$/);

	const currentCourseButton = page.getByRole("button", {
		name: /大三第 2 门课程（为你规划）：当前课程，进行中/,
	});
	await currentCourseButton.click();
	await expect(currentCourseButton).toHaveAttribute("aria-pressed", "true");
	await currentCourseButton.click();
	await expect(page).toHaveURL(/\/leaf\/year_3_course_2$/);
	await expect(
		page.locator(".leaf-op-course").filter({ hasText: "AI Agent 开发" }),
	).toBeVisible();
});

test("leaf renders generated resources and regenerates in place with a focus", async ({
	page,
}) => {
	await installMocks(page);
	await page.goto("/leaf/year_3_course_2");

	await expect(
		page.locator(".leaf-op-course").filter({ hasText: "AI Agent 开发" }),
	).toBeVisible();
	await expect(
		page.getByRole("heading", { name: "1.1 学习目标", exact: true }),
	).toBeVisible();
	await expect(page.getByText("正文内容")).toBeVisible();
	await expect(page.getByText(/这一节暂时没有找到合适的视频/)).toBeVisible();
	await expect(page.getByText("动画生成失败")).toBeVisible();
	// 页尾：本章最后一节读完去做测验，按钮从页尾这块出发转场
	const next = page.getByRole("complementary", { name: "读完这一节" });
	await expect(next.getByRole("heading", { level: 2 })).toBeVisible();
	await expect(
		next.locator('button[data-nav-from=".leaf-next"]').first(),
	).toBeVisible();

	await page.getByRole("button", { name: "本章目录" }).click();
	await page.getByRole("button", { name: "收起章节导航" }).click();
	await expect(page.getByRole("button", { name: "本章目录" })).toBeVisible();
	await page.getByRole("button", { name: "本章目录" }).click();

	await page.getByRole("button", { name: "收起章节导航" }).click();
	await page.getByRole("button", { name: "第一章测验 ›" }).click();
	await expect(page).toHaveURL(/\/forest\/year_3_course_2\?chapter_id=1$/);

	await page.goto("/leaf/year_3_course_2");
	await expect(
		page.locator(".leaf-op-course").filter({ hasText: "AI Agent 开发" }),
	).toBeVisible();
	// 已生成的章节：重新生成前先问侧重点，然后直接请求章节生成接口（不再绕道聊天）
	const generationRequest = page.waitForRequest(
		(request) =>
			request.method() === "POST" &&
			/\/api\/leaf\/courses\/year_3_course_2\/chapters\/1\/generate$/.test(
				request.url(),
			),
	);
	await page.getByRole("button", { name: "按侧重点重新生成" }).click();
	await page.getByLabel("下一版需要侧重哪里？").fill("多一些代码例子");
	await page.getByRole("button", { name: "开始重新生成" }).click();
	expect((await generationRequest).postDataJSON()).toEqual({
		mode: "regenerate",
		focus: "多一些代码例子",
	});
});

test("leaf nav selection block sits on the section being read and slides to a new pick", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await installMocks(page);
	await page.goto("/leaf/year_3_course_2");
	await page.getByRole("button", { name: "本章目录" }).click();
	const block = page.locator(".leaf-markmap-current");
	const running = page.locator('.leaf-markmap-card[data-status="running"]');
	await expect(block).toBeVisible();
	// 导航打开时各行有进场动画：底块必须在动画结束后仍和那一行重合（曾经停在目录顶上）
	const near = async () => {
		const [a, b] = await Promise.all([
			block.boundingBox(),
			running.boundingBox(),
		]);
		return Math.abs((a?.y ?? 0) - (b?.y ?? 1e6)) <= 2;
	};
	await expect.poll(near).toBe(true);
	const cards = page.locator(".leaf-markmap-card");
	const target = cards.nth((await cards.count()) - 1);
	await target.click();
	await page.getByRole("button", { name: "本章目录" }).click();
	await expect(target).toHaveAttribute("data-status", "running");
	await expect.poll(near).toBe(true);
});

test("nav selection block sits on the current tab after a full page load, then slides on a new pick", async ({
	page,
}) => {
	await installMocks(page);
	await page.setViewportSize({ width: 1440, height: 900 });
	const offset = () =>
		page.locator("[data-nav-indicator]").evaluate((block) => {
			const bar = block.parentElement;
			if (!bar) return null;
			return Math.round(
				block.getBoundingClientRect().left - bar.getBoundingClientRect().left,
			);
		});
	const tabLeft = (href: string) =>
		page.locator(`a[data-nav-tab][href="${href}"]`).evaluate((a) => {
			const bar = a.parentElement as HTMLElement;
			return Math.round(
				a.getBoundingClientRect().left - bar.getBoundingClientRect().left,
			);
		});
	// 直接打开第二个标签所在的页面：高亮块必须落在“繁枝”，不能停在第一个“萌芽”上。
	await page.goto("/branch");
	await expect(page.getByRole("heading", { name: "你的路径" })).toBeVisible();
	await expect.poll(offset).toBe(await tabLeft("/branch"));
	await page.locator('a[data-nav-tab][href="/canopy"]').click();
	await expect(page).toHaveURL(/\/canopy$/);
	await expect(page.locator(".cn-stage")).toBeVisible();
	await expect.poll(offset, { timeout: 3000 }).toBe(await tabLeft("/canopy"));
});
