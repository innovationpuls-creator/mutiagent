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
			name: /大三第 3 门课程（自选课程）：锁定课程，未开放/,
		})
		.click();
	await expect(page.getByRole("status")).toHaveText(
		"「锁定课程」还未开放，先完成前面的课程。",
	);
	await expect(page).toHaveURL(/\/branch$/);

	const currentCourseButton = page.getByRole("button", {
		name: /大三第 2 门课程（自选课程）：当前课程，进行中/,
	});
	await currentCourseButton.click();
	await expect(currentCourseButton).toHaveAttribute("aria-pressed", "true");
	await currentCourseButton.click();
	await expect(page).toHaveURL(/\/leaf\/year_3_course_2$/);
	await expect(
		page.getByRole("heading", { name: "AI Agent 开发", level: 1 }),
	).toBeVisible();
});

test("leaf renders generated resources and opens AI draft", async ({
	page,
}) => {
	await installMocks(page);
	await page.goto("/leaf/year_3_course_2");

	await expect(
		page.getByRole("heading", { name: "AI Agent 开发", level: 1 }),
	).toBeVisible();
	await expect(
		page.getByRole("heading", { name: "1.1 学习目标", exact: true }),
	).toBeVisible();
	await expect(page.getByText("正文内容")).toBeVisible();
	await expect(page.getByText("视频生成失败")).toBeVisible();
	await expect(page.getByText("动画生成失败")).toBeVisible();

	await page.getByRole("button", { name: "收起章节导航" }).click();
	await expect(
		page.getByRole("button", { name: "展开章节导航" }),
	).toBeVisible();
	await page.getByRole("button", { name: "展开章节导航" }).click();

	await page.getByRole("button", { name: "章节测验" }).click();
	await expect(page).toHaveURL(/\/forest\/year_3_course_2\?chapter_id=1$/);

	await page.goto("/leaf/year_3_course_2");
	await expect(
		page.getByRole("heading", { name: "AI Agent 开发", level: 1 }),
	).toBeVisible();
	// 生成请求直接发给 AI 组件（openWithMessage），不再预填到输入框
	const generationRequest = page.waitForRequest(
		(request) =>
			request.method() === "POST" &&
			(request.postData() ?? "").includes("[LEAF_RESOURCE_GENERATION]"),
	);
	await page.getByRole("button", { name: "让 AI 生成本章内容" }).click();
	await expect(page.getByTestId("global-ai-widget-shell")).toBeVisible();
	expect((await generationRequest).postData()).toContain(
		"course_node_id: year_3_course_2",
	);
});
