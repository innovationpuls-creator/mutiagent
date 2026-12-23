import { expect, type Page, test } from "@playwright/test";
import {
	COURSE,
	chapterPayload,
	contractFrames,
	endStream,
	installLeafStream,
	pushFrames,
	serveLeaf,
	streamAborts,
	streamRequests,
} from "../support/leafStream";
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
 * 叶茂“原位生成”的运行时验收（docs/ui-design/13 RT / VS）。
 * 帧来自网关契约夹具，页面只认契约，不认测试里临时编的形状。
 */

const ring = (page: Page, sectionId: string, step: number) =>
	page
		.locator(
			`[data-ai-anchor="leaf-section-${sectionId}"] .leaf-progress-segment`,
		)
		.nth(step);

test.beforeEach(async ({ page }) => {
	await installStudentMocks(page);
	await installLeafStream(page);
});

test("RT-1 生成：原位生长、逐节刷新、完成播报一次", async ({ page }) => {
	const errors = watchConsole(page);
	let snapshot = chapterPayload();
	const leafCalls = await serveLeaf(page, () => snapshot);
	await page.goto(`/leaf/${COURSE}?section_id=1.1`);

	await page.getByRole("button", { name: "让 AI 生成本章内容" }).click();
	await expect(page.getByRole("button", { name: "暂停生成" })).toBeVisible();
	expect(await streamRequests(page)).toHaveLength(1);

	const frames = contractFrames("leaf-chapter-generate", COURSE);
	const firstCompose = frames.findIndex(
		(f) =>
			f.data.section_id === "1.1" &&
			f.data.phase === "compose" &&
			f.data.status === "completed",
	);
	// 先推到 1.1 文案在写：正文出现生长面板，导航环第一段在呼吸。
	const markdownRunning = frames.findIndex(
		(f) => f.data.section_id === "1.1" && f.data.phase === "markdown",
	);
	await pushFrames(page, frames.slice(0, markdownRunning + 1));
	await expect(page.getByText(/^正在生成 1\.1 · \d\/4 步$/)).toBeVisible();
	await page.getByRole("button", { name: "本章目录" }).click();
	await expect(ring(page, "1.1", 0)).toHaveAttribute("data-state", "growing");
	await page.getByRole("button", { name: "收起章节导航" }).click();
	await expect(page.locator(".leaf-gen-status")).toHaveText("生成中 · 0/2 节");

	// 推到 1.1 拼装完成：只这一次静默刷新数据，内容就地出现。
	snapshot = chapterPayload({ composed: ["1.1"] });
	const before = leafCalls();
	await pushFrames(page, frames.slice(markdownRunning + 1, firstCompose + 1));
	await expect(page.getByText("正文内容")).toBeVisible();
	await expect.poll(leafCalls).toBe(before + 1);
	await expect(page.getByTestId("leaf-announcer")).toHaveText(
		"1.1 学习目标 已生成",
	);

	snapshot = chapterPayload({ composed: ["1.1", "1.2"] });
	await pushFrames(page, frames.slice(firstCompose + 1));
	await endStream(page);
	await expect(page.getByTestId("leaf-announcer")).toHaveText(
		"本章内容已全部生成",
	);
	await expect(
		page.getByRole("button", { name: "按侧重点重新生成" }),
	).toBeVisible();
	expect(errors).toEqual([]);
});

test("RT-5/RT-7 暂停即停、已完成的保留；刷新后如实显示已暂停并可继续", async ({
	page,
}) => {
	let snapshot = chapterPayload();
	await serveLeaf(page, () => snapshot);
	await page.goto(`/leaf/${COURSE}?section_id=1.1`);
	await page.getByRole("button", { name: "让 AI 生成本章内容" }).click();

	const frames = contractFrames("leaf-chapter-generate", COURSE);
	const markdownDone = frames.findIndex(
		(f) =>
			f.data.section_id === "1.1" &&
			f.data.phase === "markdown" &&
			f.data.status === "completed",
	);
	await pushFrames(page, frames.slice(0, markdownDone + 1));
	await page.getByRole("button", { name: "本章目录" }).click();
	await expect(ring(page, "1.1", 0)).toHaveAttribute("data-state", "ready");
	await page.getByRole("button", { name: "收起章节导航" }).click();

	// 真人不会在按下“生成”的 400ms 内再点“暂停”（那是双击保护的窗口）。
	await page.waitForTimeout(450);
	await page.getByRole("button", { name: "暂停生成" }).click();
	await expect.poll(() => streamAborts(page)).toBe(1);
	await expect(page.getByRole("button", { name: "继续生成" })).toBeVisible();
	await expect(page.getByText(/^已暂停 · 已完成 \d\/4 步$/)).toBeVisible();
	await page.getByRole("button", { name: "本章目录" }).click();
	await expect(ring(page, "1.1", 0)).toHaveAttribute("data-state", "ready");
	await page.getByRole("button", { name: "收起章节导航" }).click();
	await expect(page.getByTestId("leaf-announcer")).toHaveText(
		"已暂停生成，已完成的部分都保存好了",
	);

	// 刷新：服务器检查点里 1.1 文案已完成 → 页面显示已暂停，不假装还在生成。
	snapshot = chapterPayload({
		progress: {
			"1.1": {
				markdown: "completed",
				video: null,
				animation: null,
				compose: null,
			},
		},
	});
	await page.reload();
	await expect(page.locator(".leaf-gen-status")).toHaveText("已暂停 · 0/2 节");
	await page.getByRole("button", { name: "本章目录" }).click();
	await expect(ring(page, "1.1", 0)).toHaveAttribute("data-state", "ready");
	await page.getByRole("button", { name: "收起章节导航" }).click();
	await page.getByRole("button", { name: "继续生成" }).click();
	const requests = await streamRequests(page);
	expect(JSON.parse(requests.at(-1)?.body ?? "{}")).toEqual({
		mode: "generate",
	});
});

test("RT-6 连点只发一次请求", async ({ page }) => {
	await serveLeaf(page, () => chapterPayload());
	await page.goto(`/leaf/${COURSE}?section_id=1.1`);
	const button = page.getByRole("button", { name: "让 AI 生成本章内容" });
	await button.dblclick();
	await expect(page.getByRole("button", { name: "暂停生成" })).toBeVisible();
	expect(await streamRequests(page)).toHaveLength(1);
});

test("RT-9 部分失败：失败的小节可重试，已完成的保持原样", async ({ page }) => {
	let snapshot = chapterPayload();
	await serveLeaf(page, () => snapshot);
	await page.goto(`/leaf/${COURSE}?section_id=1.2`);
	await page.getByRole("button", { name: "让 AI 生成本章内容" }).click();
	snapshot = chapterPayload({
		composed: ["1.1"],
		progress: {
			"1.2": {
				markdown: "failed",
				video: null,
				animation: null,
				compose: null,
			},
		},
	});
	await pushFrames(page, contractFrames("leaf-chapter-partial", COURSE));
	await endStream(page);
	await expect(
		page.getByRole("button", { name: "重试未完成的小节" }),
	).toBeVisible();
	await expect(page.locator(".leaf-gen-status")).toContainText("部分完成");
	await expect(page.getByTestId("leaf-announcer")).toContainText(
		"有小节没有完成",
	);
});

test("RT-10 终止错误给出下一步：授权过期 → 去模型设置", async ({ page }) => {
	await serveLeaf(page, () => chapterPayload());
	await page.goto(`/leaf/${COURSE}?section_id=1.1`);
	await page.getByRole("button", { name: "让 AI 生成本章内容" }).click();
	await pushFrames(page, contractFrames("leaf-chapter-oauth-expired", COURSE));
	await endStream(page);
	const alert = page.getByRole("alert");
	await expect(alert).toBeVisible();
	await alert.getByRole("button", { name: "去模型设置" }).click();
	await expect(page).toHaveURL(/\/settings\/models$/);
});

test("needs_focus：网关要求侧重点时，就地打开输入框并聚焦", async ({
	page,
}) => {
	await serveLeaf(page, () => chapterPayload({ composed: ["1.1", "1.2"] }));
	await page.goto(`/leaf/${COURSE}?section_id=1.1`);
	await page.getByRole("button", { name: "按侧重点重新生成" }).click();
	const field = page.getByLabel("下一版需要侧重哪里？");
	await expect(field).toBeFocused();
	await field.press("Escape");
	await expect(field).toBeHidden();
	await expect(
		page.getByRole("button", { name: "按侧重点重新生成" }),
	).toBeFocused();
});

for (const viewport of VIEWPORTS) {
	test(`VS 生成中的页面：无障碍、无横向溢出、无遮挡（${viewport.name}）`, async ({
		page,
	}, testInfo) => {
		await page.setViewportSize({
			width: viewport.width,
			height: viewport.height,
		});
		const errors = watchConsole(page);
		await serveLeaf(page, () => chapterPayload());
		await page.goto(`/leaf/${COURSE}?section_id=1.1`);
		await page.getByRole("button", { name: "让 AI 生成本章内容" }).click();
		const frames = contractFrames("leaf-chapter-generate", COURSE);
		const videoRunning = frames.findIndex(
			(f) => f.data.section_id === "1.1" && f.data.phase === "video",
		);
		await pushFrames(page, frames.slice(0, videoRunning + 1));
		await expect(page.getByText("正在找视频")).toBeVisible();
		await page.waitForTimeout(600);

		expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
		expect(await clippedText(page, ".leaf-page")).toEqual([]);
		expect(
			await overlaps(
				page,
				".leaf-page button, .leaf-page a, .leaf-page textarea",
			),
		).toEqual([]);

		const pause = page.getByRole("button", { name: "暂停生成" });
		const box = await pause.boundingBox();
		expect(box).not.toBeNull();
		if (box) {
			const hit = await page.evaluate(
				({ x, y }) =>
					document.elementFromPoint(x, y)?.closest("button")?.textContent ?? "",
				{ x: box.x + box.width / 2, y: box.y + box.height / 2 },
			);
			expect(hit).toContain("暂停生成");
			expect(box.height).toBeGreaterThanOrEqual(viewport.width < 768 ? 36 : 32);
		}

		expect(await axeViolations(page, ".leaf-page")).toEqual([]);
		await page.screenshot({
			path: testInfo.outputPath(`leaf-growing-${viewport.name}.png`),
			fullPage: false,
		});
		expect(errors).toEqual([]);
	});
}
