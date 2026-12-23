import { expect, type Page, test } from "@playwright/test";
import {
	type CanopyScenario,
	installCanopyMocks,
	LINKED,
	MATH,
} from "./support/canopyFixtures";

/**
 * 成森首屏各状态：大字句（动作 / 对象）、主按钮目标、年轮的读屏说明。
 * 设置 CANOPY_SHOTS=<目录> 时顺带截 1440 与 375 两张图（给设计评审用）。
 */
const SHOTS = process.env.CANOPY_SHOTS;

interface Case {
	name: string;
	scenario: CanopyScenario;
	say: RegExp;
	button?: { name: RegExp; href?: RegExp };
	rings?: RegExp;
}

const done = {
	chapters: [
		{ state: "passed" as const, best: 81 },
		{ state: "passed" as const, best: 86 },
		{ state: "passed" as const, best: 84 },
		{ state: "passed" as const, best: 85 },
	],
	courseStatus: {
		[MATH]: "completed" as const,
		[LINKED]: "current" as const,
	},
	otherLeaf: {
		[LINKED]: [
			{ state: "available" as const, ready: 0 },
			{ state: "locked" as const },
		],
	},
};

const CASES: Case[] = [
	{
		name: "continue",
		scenario: { remembered: "2.3" },
		say: /继续读\s*2\.3/,
		button: { name: /继续读 2\.3/, href: /section_id=2\.3/ },
		rings: /第一章已通过，第二章读到 2\.3，第三、四章未开始/,
	},
	{
		name: "read",
		scenario: {},
		say: /读\s*第二章/,
		button: { name: /读第二章/ },
		rings: /第二章在学/,
	},
	{
		name: "quiz",
		scenario: { remembered: "2.8" },
		say: /做第二章\s*测验/,
		button: { name: /做第二章测验/, href: /chapter_id=2/ },
	},
	{
		name: "retry",
		scenario: {
			chapters: [
				{ state: "passed", best: 81 },
				{
					state: "available",
					latest: 54,
					latestPassed: false,
					weak: ["2.1", "2.3"],
				},
				{ state: "locked" },
				{ state: "locked" },
			],
		},
		say: /重做第二章\s*测验/,
		button: { name: /重做第二章测验/ },
	},
	{
		name: "generating",
		scenario: {
			chapters: [
				{ state: "passed", best: 81 },
				{ state: "available", ready: 3 },
				{ state: "locked" },
				{ state: "locked" },
			],
			generating: "2",
		},
		say: /第二章\s*生成中/,
		button: { name: /查看生成进度/ },
	},
	{
		name: "generate",
		scenario: {
			chapters: [
				{ state: "passed", best: 81 },
				{ state: "available", ready: 0 },
				{ state: "locked" },
				{ state: "locked" },
			],
		},
		say: /生成第二章\s*内容/,
		button: { name: /生成第二章内容/ },
	},
	{
		name: "first",
		scenario: {
			chapters: [
				{ state: "available" },
				{ state: "locked" },
				{ state: "locked" },
				{ state: "locked" },
			],
			remembered: "1.2",
			focusCourseId: null,
		},
		say: /继续读\s*1\.2/,
	},
	{
		name: "done",
		scenario: done,
		say: /4 章\s*全部通过/,
		button: { name: /开始学链式结构/ },
		rings: /4 章全部通过/,
	},
	{
		name: "dense",
		scenario: {
			chapters: [
				{ state: "passed", best: 90 },
				{ state: "passed", best: 82 },
				{ state: "available" },
				...Array.from({ length: 5 }, () => ({ state: "locked" as const })),
			],
			remembered: "3.5",
		},
		say: /继续读\s*3\.5/,
	},
	{
		name: "one-chapter",
		scenario: { chapters: [{ state: "available" }], remembered: "1.4" },
		say: /继续读\s*1\.4/,
	},
	{
		name: "leaf-failed",
		scenario: { leafStatus: 500 },
		say: /进入\s*课程/,
		button: { name: /进入课程/ },
	},
	{
		name: "no-course",
		scenario: { courseStatus: { [MATH]: "completed" } },
		say: /还没有\s*在学的课程/,
		button: { name: /查看学习路径/ },
	},
	{
		name: "empty",
		scenario: { noCourses: true },
		say: /还没有\s*学习路径/,
		button: { name: /去萌芽/ },
	},
	{
		name: "error",
		scenario: { canopyStatus: 500 },
		say: /学习进度\s*加载失败/,
		button: { name: /重试/ },
	},
];

async function shoot(page: Page, name: string) {
	if (!SHOTS) return;
	for (const width of [1440, 375]) {
		await page.setViewportSize({ width, height: width > 800 ? 900 : 812 });
		await page.waitForTimeout(1000);
		await page.screenshot({ path: `${SHOTS}/${name}-${width}.png` });
	}
}

for (const item of CASES) {
	test(`成森首屏：${item.name}`, async ({ page }) => {
		await installCanopyMocks(page, item.scenario);
		await page.goto("/canopy");
		const say = page.getByRole("heading", { level: 1 });
		await expect(say).toHaveText(item.say);
		if (item.button) {
			const button = page
				.locator(".cn-cta")
				.getByRole(item.name === "error" ? "button" : "link", {
					name: item.button.name,
				});
			await expect(button).toBeVisible();
			if (item.button.href)
				await expect(button).toHaveAttribute("href", item.button.href);
		}
		if (item.rings)
			await expect(page.locator(".cn-rings svg title").first()).toHaveText(
				item.rings,
			);
		await shoot(page, item.name);
	});
}

test("成森首屏：加载中保留 aria-busy 占位", async ({ page }) => {
	await installCanopyMocks(page, { slowCanopy: true });
	await page.goto("/canopy");
	await expect(page.locator(".cn-copy[aria-busy='true']")).toBeVisible();
	await shoot(page, "loading");
});

test("成森首屏：并行在学的课可以切换聚焦", async ({ page }) => {
	await installCanopyMocks(page, { remembered: "2.3" });
	await page.goto("/canopy");
	await page
		.locator(".cn-parallel")
		.getByRole("link", { name: /基于数组的结构/ })
		.click();
	await expect(page).toHaveURL(/course=year_1_course_3/);
	await expect(page.locator(".cn-eyebrow")).toContainText("基于数组的结构");
});

async function shootReview(page: Page, name: string) {
	if (!SHOTS) return;
	for (const width of [1440, 375]) {
		await page.setViewportSize({ width, height: width > 800 ? 900 : 812 });
		const review = page.locator("#chapter-review");
		await review.scrollIntoViewIfNeeded();
		await page.waitForTimeout(400);
		await review.screenshot({ path: `${SHOTS}/${name}-${width}.png` });
	}
}

test("成森成绩区：在读态列出上一章扣分的小节，链接回叶茂重读", async ({
	page,
}) => {
	await installCanopyMocks(page, { remembered: "2.3" });
	await page.goto("/canopy");
	const review = page.locator("#chapter-review");
	await expect(review).toContainText("第一章测验扣分题（2 题）");
	await expect(review.getByRole("link", { name: "重读 1.3" })).toHaveAttribute(
		"href",
		/\/leaf\/year_1_course_2\?section_id=1\.3/,
	);
	await shootReview(page, "review-loss");
});

test("成森成绩区：学完态逐章写最高分，首屏链接能落到这里", async ({ page }) => {
	await installCanopyMocks(page, done);
	await page.goto("/canopy");
	// 角色学完时笑：两只眼睛都画在身体里，不被年轮图的样式放大
	const body = await page.locator(".cn-mascot .lp-mascot-body").boundingBox();
	const eyes = await page.locator(".cn-mascot .lp-mascot-happy").boundingBox();
	expect(eyes?.width).toBeLessThan(body?.width ?? 0);
	await page.getByRole("link", { name: "查看 4 章成绩" }).click();
	await expect(page).toHaveURL(/#chapter-review$/);
	const review = page.locator("#chapter-review");
	await expect(review).toContainText("章节测验成绩 · 通过线 70 分");
	await expect(review.getByRole("link", { name: "查看批改" })).toHaveCount(4);
	await shootReview(page, "review-scores");
});
