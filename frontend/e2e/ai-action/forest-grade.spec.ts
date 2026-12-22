import { expect, type Page, test } from "@playwright/test";
import {
	answerQuiz,
	GRADE_STREAM,
	gradeFrames,
	installForest,
	LEAF_URL,
	QUIZ_URL,
} from "../support/forestFixtures";
import {
	chapterPayload,
	endStream,
	installLeafStream,
	pushFrames,
	serveLeaf,
	streamRequests,
} from "../support/leafStream";
import { slideToSubmit, submitThumb } from "../support/slide";
import { installStudentMocks } from "../support/studentFixtures";
import {
	axeViolations,
	clippedText,
	horizontalOverflow,
	overlaps,
	VIEWPORTS,
	watchConsole,
} from "../support/visual";

/**
 * M5 成林到成森的运行时与视觉验收（docs/ui-design/12 §11.1，13 §6）。
 * 批改帧来自后端真实输出录下的契约夹具。
 */

const track = (page: Page) => submitThumb(page).locator("xpath=..");
const dialog = (page: Page) => page.getByRole("dialog", { name: "测验结果" });

test.beforeEach(async ({ page }) => {
	await installStudentMocks(page);
	await installForest(page);
});

async function submitAndWaitForStream(page: Page) {
	await answerQuiz(page);
	await slideToSubmit(page);
	await expect.poll(() => streamRequests(page, GRADE_STREAM)).toHaveLength(1);
}

test("提交：滑块上原位显示批改步骤，结果从滑块升起，焦点规则完整", async ({
	page,
}) => {
	const errors = watchConsole(page);
	await page.goto(QUIZ_URL);
	await submitAndWaitForStream(page);
	const [grading, analyzing, done] = gradeFrames("pass");

	await pushFrames(page, [grading], GRADE_STREAM);
	await expect(track(page)).toHaveAttribute("data-state", "busy");
	await expect(track(page)).toContainText("正在批改你的答案…");
	await expect(submitThumb(page)).toHaveAttribute("aria-busy", "true");
	await pushFrames(page, [analyzing], GRADE_STREAM);
	await expect(track(page)).toContainText("正在分析学习进度…");

	await pushFrames(page, [done], GRADE_STREAM);
	await endStream(page, GRADE_STREAM);
	await expect(dialog(page)).toBeVisible();
	// 表面挂在 body 上，不在页面层里（页面层打开期间略缩）。
	expect(
		await dialog(page).evaluate((el) => el.parentElement === document.body),
	).toBe(true);
	// VS-7：焦点在表面内第一个可交互元素；Tab 不出表面；Esc 关闭；回到起点控件。
	await expect(page.getByRole("button", { name: "关闭" })).toBeFocused();
	for (let i = 0; i < 6; i += 1) {
		await page.keyboard.press("Tab");
		expect(
			await page.evaluate(() =>
				Boolean(document.activeElement?.closest('[role="dialog"]')),
			),
		).toBe(true);
	}
	await page.keyboard.press("Escape");
	await expect(dialog(page)).toBeHidden();
	await expect(submitThumb(page)).toBeFocused();
	expect(errors).toEqual([]);
});

test("批改失败：中文原因、滑块回到起点并可重试；不外露内部异常", async ({
	page,
}) => {
	await page.goto(QUIZ_URL);
	await submitAndWaitForStream(page);
	await pushFrames(page, gradeFrames("error"), GRADE_STREAM);
	await endStream(page, GRADE_STREAM);
	// 服务端 5xx 时可能已落库：页面按提交编号查询，查不到就如实说“尚未确认”。
	const alert = page
		.getByRole("alert")
		.filter({ hasText: "尚未确认本次提交是否保存" });
	await expect(alert).toBeVisible();
	await expect(page.getByText("判题模型")).toHaveCount(0);
	await expect(
		page.getByRole("button", { name: "使用原答案重试" }),
	).toBeVisible();
	await expect(track(page)).not.toHaveAttribute("data-state", "busy");
	const offset = await submitThumb(page).evaluate(
		(el) => new DOMMatrix(getComputedStyle(el).transform).m41,
	);
	expect(Math.abs(offset)).toBeLessThan(1);
});

test("拖不到 80% 不提交，松手弹回；键盘回车直接提交", async ({ page }) => {
	await page.goto(QUIZ_URL);
	await answerQuiz(page);
	const thumb = submitThumb(page);
	const t = await thumb.boundingBox();
	const r = await track(page).boundingBox();
	if (!t || !r) throw new Error("找不到提交滑块");
	await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2);
	await page.mouse.down();
	await page.mouse.move(r.x + r.width * 0.55, t.y + t.height / 2, { steps: 8 });
	await page.mouse.up();
	await page.waitForTimeout(500);
	expect(await streamRequests(page, GRADE_STREAM)).toHaveLength(0);
	await thumb.focus();
	await page.keyboard.press("Enter");
	await expect.poll(() => streamRequests(page, GRADE_STREAM)).toHaveLength(1);
});

test("通关后“查看成森进度”进入成森，成长树只长一次新叶", async ({ page }) => {
	await page.goto(QUIZ_URL);
	await submitAndWaitForStream(page);
	await pushFrames(page, gradeFrames("pass"), GRADE_STREAM);
	await endStream(page, GRADE_STREAM);
	await expect(dialog(page)).toBeVisible();
	await page.evaluate(() =>
		localStorage.setItem("onetree.canopy.seen-stage:e2e-user", "1"),
	);
	await page.getByRole("button", { name: "查看成森进度" }).click();
	await expect(page).toHaveURL(/\/canopy$/);
	const tree = page.getByRole("img", { name: "成森成长阶段 2" });
	await expect(tree).toBeVisible();
	await expect(tree.locator(".tree-stage.is-new")).toHaveCount(1);
	await page.reload();
	await expect(tree.locator(".tree-stage.is-new")).toHaveCount(0);
});

test("叶茂「章节测验」进入测验页（页面从按钮升起）", async ({ page }) => {
	await installLeafStream(page);
	await serveLeaf(page, () => chapterPayload({ composed: ["1.1", "1.2"] }));
	await page.goto(LEAF_URL.replace("1.1", "1.2"));
	await page
		.locator(".leaf-next")
		.getByRole("button", { name: /第一章测验/ })
		.click();
	await expect(page).toHaveURL(/\/forest\//);
	await expect(submitThumb(page)).toBeVisible();
});

for (const viewport of VIEWPORTS) {
	test(`VS 测验、提交中与结果：无障碍、无溢出、无遮挡（${viewport.name}）`, async ({
		page,
	}, testInfo) => {
		await page.setViewportSize({
			width: viewport.width,
			height: viewport.height,
		});
		const errors = watchConsole(page);
		await page.goto(QUIZ_URL);
		await answerQuiz(page);
		const states: Array<[string, string]> = [];
		const check = async (name: string, root: string) => {
			await page.waitForTimeout(600);
			expect(await horizontalOverflow(page), name).toBeLessThanOrEqual(0);
			expect(await clippedText(page, root), name).toEqual([]);
			expect(
				await overlaps(page, `${root} button, ${root} a, ${root} textarea`),
				name,
			).toEqual([]);
			expect(await axeViolations(page, root), name).toEqual([]);
			await page.screenshot({
				path: testInfo.outputPath(`forest-${name}-${viewport.name}.png`),
			});
			states.push([name, root]);
		};
		await check("idle", ".forest-question-panel");

		await slideToSubmit(page);
		await pushFrames(page, gradeFrames("pass").slice(0, 1), GRADE_STREAM);
		await expect(track(page)).toContainText("正在批改你的答案…");
		await check("grading", ".forest-question-panel");

		await pushFrames(page, gradeFrames("pass").slice(1), GRADE_STREAM);
		await endStream(page, GRADE_STREAM);
		await expect(dialog(page)).toBeVisible();
		await check("result", ".forest-overlay-panel");

		expect(states).toHaveLength(3);
		expect(errors).toEqual([]);
	});
}

test("深墨面板上的题干：列表、小标题、加粗、表格、引用都用浅色字", async ({
	page,
}) => {
	await installForest(page, {
		prompt:
			"已知 f(x)。\n\n### 要求\n\n1. 求**定义域**\n\n- 说明理由\n\n> 提示\n\n| x | y |\n|---|---|\n| 1 | 2 |",
	});
	await page.goto(QUIZ_URL);
	const prompt = page.locator(".forest-question-prompt");
	await expect(prompt.locator("table")).toBeVisible();
	// 深墨底约 L=0.15；浅色字的 OKLCH 亮度都在 0.7 以上（对比度 ≥4.5:1）。
	const lightness = await prompt
		.locator("p, li, h3, strong, th, td, blockquote")
		.evaluateAll((nodes) =>
			nodes.map((node) => ({
				tag: node.tagName,
				l: Number(
					/oklch\(([\d.]+)/.exec(getComputedStyle(node).color)?.[1] ?? 0,
				),
			})),
		);
	expect(lightness.length).toBeGreaterThan(7);
	expect(lightness.filter((item) => item.l < 0.7)).toEqual([]);
});
