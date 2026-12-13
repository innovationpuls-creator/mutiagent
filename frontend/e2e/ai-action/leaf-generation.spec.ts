import AxeBuilder from "@axe-core/playwright";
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

/**
 * 叶茂“原位生成”的运行时验收（docs/ui-design/13 RT / VS）。
 * 帧来自网关契约夹具，页面只认契约，不认测试里临时编的形状。
 */

// 测试兜底把没 mock 的接口回 404（isolateApi），AI 组件的模型目录属于这类，与叶茂页无关。
const UNMOCKED = /\/api\/(model-config|ai\/models\/catalog)$/;

function watchConsole(page: Page) {
	const errors: string[] = [];
	page.on("console", (message) => {
		if (message.type() !== "error" && message.type() !== "warning") return;
		const url = message.location().url;
		if (UNMOCKED.test(url) && message.text().includes("404")) return;
		errors.push(`${message.text()} ${url}`);
	});
	page.on("pageerror", (error) => errors.push(error.message));
	return errors;
}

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
	await expect(page.getByText("AI 正在生成这一节")).toBeVisible();
	await expect(ring(page, "1.1", 0)).toHaveAttribute("data-state", "growing");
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
	await expect(ring(page, "1.1", 0)).toHaveAttribute("data-state", "ready");

	// 真人不会在按下“生成”的 400ms 内再点“暂停”（那是双击保护的窗口）。
	await page.waitForTimeout(450);
	await page.getByRole("button", { name: "暂停生成" }).click();
	await expect.poll(() => streamAborts(page)).toBe(1);
	await expect(page.getByRole("button", { name: "继续生成" })).toBeVisible();
	await expect(
		page.getByText("这一节已暂停，已完成的部分都保存好了"),
	).toBeVisible();
	await expect(ring(page, "1.1", 0)).toHaveAttribute("data-state", "ready");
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
	await expect(ring(page, "1.1", 0)).toHaveAttribute("data-state", "ready");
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

for (const viewport of [
	{ name: "desktop", width: 1280, height: 800 },
	{ name: "tablet", width: 768, height: 1024 },
	{ name: "mobile", width: 375, height: 812 },
]) {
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
		await expect(page.getByText("正在找合适的教学视频")).toBeVisible();
		await page.waitForTimeout(600);

		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - window.innerWidth,
		);
		expect(overflow).toBeLessThanOrEqual(0);

		// VS-2：文字没有被截断溢出（设了省略号的除外）
		const clipped = await page.evaluate(() =>
			[...document.querySelectorAll(".leaf-page *")]
				.filter(
					(el) => el.children.length === 0 && (el.textContent ?? "").trim(),
				)
				.filter((el) => {
					const cs = getComputedStyle(el);
					return (
						el.scrollWidth > el.clientWidth + 1 &&
						cs.textOverflow !== "ellipsis" &&
						cs.overflowX !== "visible"
					);
				})
				.map((el) => el.textContent?.slice(0, 20)),
		);
		expect(clipped).toEqual([]);

		// VS-3：可交互元素两两不重叠
		const overlaps = await page.evaluate(() => {
			const rects = [
				...document.querySelectorAll(
					".leaf-page button, .leaf-page a, .leaf-page textarea",
				),
			]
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
		});
		expect(overlaps).toEqual([]);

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

		const axe = await new AxeBuilder({ page })
			.include(".leaf-page")
			.withTags(["wcag2a", "wcag2aa"])
			.analyze();
		expect(
			axe.violations.map(
				(v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
			),
		).toEqual([]);
		await page.screenshot({
			path: testInfo.outputPath(`leaf-growing-${viewport.name}.png`),
			fullPage: false,
		});
		expect(errors).toEqual([]);
	});
}
