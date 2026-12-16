import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { recordMotion } from "../support/motion";
import {
	MORPH_MAX_SCALE_STEP,
	type MotionSample,
	maxJump,
	overshoot,
	settleTime,
} from "../support/motionAnalysis";
import {
	installStudentMocks,
	profileDashboard,
} from "../support/studentFixtures";

/**
 * 换页的物理逻辑（docs/ui-design/12 §7.4，doc 13 MQ-2/MQ-4/MQ-11）：
 * - 页面里的控件把人带过去：外壳从控件（或 data-nav-from 指定的卡片）的矩形长成新页面；
 * - 导航标签：新页面从标签所在的方向滑进来，高亮块只横向移动；
 * - 减少动效：只淡入。
 * 生产构建，接口用夹具。结果写到 e2e/motion/travel-results.json。
 */
const SHELL = ".page-travel-shell";
const STAGE = "main [data-page-stage]";
const COURSES = [
	["year_1_course_1", "数据结构接口：栈、队列、列表与集合"],
	["year_1_course_2", "数学基础与复杂度分析"],
	["year_1_course_3", "基于数组的结构"],
	["year_1_course_4", "链表"],
].map(([course_node_id, course_or_chapter_theme]) => ({
	grade_id: "year_1",
	course_node_id,
	course_or_chapter_theme,
	course_goal: `掌握${course_or_chapter_theme}`,
	time_arrangement: {
		semester_scope: "上学期",
		duration: "3周",
		pace_reason: "",
	},
	prerequisite_node_ids: [],
	chapter_nodes: [],
	core_knowledge_points: [],
	key_points: [],
	difficult_points: [],
	learning_sequence: [],
	knowledge_relations: [],
	downstream_resource_direction_ids: [],
	acceptance_criteria: [],
}));
const results: Record<string, number> = {};
const record = (key: string, value: number) => {
	results[key] = Number(value.toFixed(2));
};

async function openSprout(page: Page, reduced = false) {
	await installStudentMocks(page);
	await page.route("**/api/profile/dashboard", (route) =>
		route.fulfill({
			json: {
				...profileDashboard,
				todayLearning: {
					title: "今日学习",
					description: "测试",
					source: "学习路径智能体",
					currentLearningCourse: {
						...COURSES[1],
						progress_state: "in_progress",
						next_action: "开始本课程第一项学习任务",
						current_focus: "正在学习 数学基础与复杂度分析",
					},
					currentCourseDetail: null,
					currentCourseOutline: null,
					gradeCourses: COURSES,
					followingCourses: [],
				},
			},
		}),
	);
	if (reduced) await page.emulateMedia({ reducedMotion: "reduce" });
	await page.setViewportSize({ width: 1280, height: 800 });
	await page.goto("/sprout");
	await expect(page.locator(".year-path")).toBeVisible();
	await page.waitForTimeout(600);
}

const visible = (samples: MotionSample[]) =>
	samples.filter((s) => s.present && s.opacity > 0.01);

// 每个用例结束就合并写入：失败的用例会重启进程，只在最后写会丢掉前面量到的数。
const RESULTS = resolve(import.meta.dirname, "travel-results.json");
test.afterEach(() => {
	const saved = existsSync(RESULTS)
		? (JSON.parse(readFileSync(RESULTS, "utf8")) as Record<string, number>)
		: {};
	writeFileSync(
		RESULTS,
		`${JSON.stringify({ ...saved, ...results }, null, "\t")}\n`,
	);
});

test("MQ-4 换页：路径卡片自己长成繁枝页，第一帧就是卡片，连续、不过冲、≤ 550ms", async ({
	page,
}) => {
	await openSprout(page);
	const strip = page.locator(".year-path");
	await strip.scrollIntoViewIfNeeded();
	const box = await strip.boundingBox();
	if (!box) throw new Error("没有路径卡片");
	const rec = await recordMotion(page, SHELL, {
		during: () => page.getByRole("link", { name: "查看完整路径" }).click(),
		durationMs: 900,
	});
	await expect(page).toHaveURL(/\/branch$/);
	const frames = rec.samples.filter((s) => s.present);
	expect(frames.length).toBeGreaterThan(5);
	const first = frames[0];
	const fromCard = Math.hypot(
		first.cx - (box.x + box.width / 2),
		first.cy - (box.y + box.height / 2),
	);
	record("MQ-4 page morph first frame px from card", fromCard);
	record("MQ-4 page morph first frame width × card", first.w / box.width);
	expect(fromCard).toBeLessThanOrEqual(8);
	expect(first.w / box.width).toBeLessThanOrEqual(1.2);
	// 中途不消失：外壳从出现到移除每一帧都在。
	const firstIndex = rec.samples.indexOf(first);
	const lastIndex = rec.samples.findLastIndex((s) => s.present);
	expect(
		rec.samples.slice(firstIndex, lastIndex + 1).every((s) => s.present),
	).toBe(true);
	const last = frames.at(-1) as MotionSample;
	record("MQ-4 page morph last frame width × viewport", last.w / 1280);
	expect(last.w / 1280).toBeGreaterThan(0.95);
	const jump = maxJump(frames);
	record("MQ-2 page morph max jump px", jump.px);
	record("MQ-2 page morph max scale jump", jump.scale);
	expect(jump.px).toBeLessThanOrEqual(40);
	expect(jump.scale).toBeLessThanOrEqual(MORPH_MAX_SCALE_STEP);
	const growth = frames.slice(1).every((s, i) => s.w >= frames[i].w - 0.5);
	expect(growth).toBe(true);
	const settle = settleTime(frames, first.t);
	record("MQ page morph settle ms", settle);
	expect(settle).toBeLessThanOrEqual(550);
	// 变形结束后外壳、照片都撤掉，新页面完全不透明、没有残留变换。
	await expect(page.locator("[data-page-travel]")).toHaveCount(0);
	const stage = await page.locator(STAGE).evaluate((el) => ({
		opacity: getComputedStyle(el).opacity,
		transform: getComputedStyle(el).transform,
	}));
	expect(stage).toEqual({ opacity: "1", transform: "none" });
});

test("MQ-11 换标签：新页面从标签方向滑入，不过冲；高亮块只横向移动", async ({
	page,
}) => {
	await openSprout(page);
	// 先滚下去：以前高亮块按页面坐标量，换页滚回顶部时会斜着飞回导航。
	await page.locator(".year-path").scrollIntoViewIfNeeded();
	const indicator = await page.evaluate(() => {
		const el = document.querySelector("[data-nav-indicator]");
		const w = window as unknown as { __ind: number[][] };
		w.__ind = [];
		const t0 = performance.now();
		const tick = () => {
			// 相对标签栏量：导航自己滚动后会收紧几像素，那不是高亮块在飞。
			const r = el?.getBoundingClientRect();
			const bar = el?.parentElement?.getBoundingClientRect();
			if (r && bar) w.__ind.push([r.x - bar.x, r.y - bar.y]);
			if (performance.now() - t0 < 900) requestAnimationFrame(tick);
		};
		requestAnimationFrame(tick);
		return Boolean(el);
	});
	expect(indicator).toBe(true);
	const rec = await recordMotion(page, STAGE, {
		during: () => page.locator('a[data-nav-tab][href="/leaf"]').click(),
		durationMs: 900,
	});
	await expect(page).toHaveURL(/\/leaf$/);
	const path = await page.evaluate(
		() => (window as unknown as { __ind: number[][] }).__ind,
	);
	const ys = path.map(([, y]) => y);
	const drift = Math.max(...ys) - Math.min(...ys);
	record("MQ-11 nav indicator vertical drift px", drift);
	expect(drift).toBeLessThanOrEqual(1);
	expect(path.at(-1)?.[0]).toBeGreaterThan(path[0][0]);
	// 新页面：第一帧在右边（叶茂在萌芽右侧），一路向左回到原位，不过冲。
	const all = visible(rec.samples);
	const rest = all.at(-1) as MotionSample;
	// 换页前录到的是旧页面（就在原位）；从新页面第一次出现在右侧算起。
	const enter = all.findIndex((s) => s.cx - rest.cx > 1);
	expect(enter).toBeGreaterThanOrEqual(0);
	const frames = all.slice(enter);
	const firstOffset = frames[0].cx - rest.cx;
	record("MQ-11 tab slide first offset px", firstOffset);
	expect(firstOffset).toBeGreaterThan(30);
	const back = overshoot(frames, "x");
	record("MQ-11 tab slide reversals", back.reversals);
	expect(back.reversals).toBe(0);
	expect(maxJump(frames).px).toBeLessThanOrEqual(40);
});

test("MQ-8 减少动效：换页只淡入，没有外壳、没有位移", async ({ page }) => {
	await openSprout(page, true);
	const rec = await recordMotion(page, STAGE, {
		during: () => page.getByRole("link", { name: "查看完整路径" }).click(),
		durationMs: 600,
	});
	await expect(page).toHaveURL(/\/branch$/);
	await expect(page.locator(SHELL)).toHaveCount(0);
	const frames = visible(rec.samples).filter((s) => s.t > rec.startedAt);
	const xs = frames.map((s) => s.cx);
	const moved = Math.max(...xs) - Math.min(...xs);
	record("MQ-8 reduced travel movement px", moved);
	expect(moved).toBeLessThanOrEqual(1);
});
