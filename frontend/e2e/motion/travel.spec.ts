import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import {
	installStudentMocks,
	leafPayload,
	profileDashboard,
} from "../support/studentFixtures";

/**
 * 换页编排（docs/ui-design/12 §7.4，doc 13 MQ-4/MQ-11/MQ-8）：浏览器原生视图过渡。
 * - 导航、AI 角色不参与过渡；
 * - 往里走：同一门课的标题从旧位置飞到新位置，旧内容和新内容几乎不同时出现；
 * - 换标签：新内容从标签方向进来，单调、不过冲；
 * - 新页面数据没回来时先等，过渡不落在“加载中”上；
 * - 减少动效：不启用视图过渡。
 * 量法：过渡一开始就暂停所有伪元素动画，按 16ms 一步拨时间，读伪元素的计算样式——
 * 每一帧都是确定的，不受机器快慢影响。生产构建，接口用夹具。结果写到 travel-results.json。
 */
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
	await expect(page.locator(".sprout-stage")).toBeVisible();
	await page.waitForTimeout(600);
}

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

interface Pose {
	t: number;
	opacity: number;
	x: number;
	y: number;
	w: number;
	h: number;
}
interface Travel {
	/** 过渡开始时页面里还有没有加载提示。 */
	loadingAtStart: boolean;
	/** 参与过渡的伪元素（导航、AI 角色不应在里面）。 */
	pseudos: string[];
	frames: Record<string, Pose[]>;
}

/** 点下去，过渡一开始就暂停，逐帧读出指定伪元素的样子。 */
async function captureTravel(
	page: Page,
	act: () => Promise<void>,
	parts: string[],
): Promise<Travel> {
	await page.evaluate(() => {
		const w = window as unknown as { __vt?: unknown };
		w.__vt = null;
		const t0 = performance.now();
		const poll = () => {
			const list = document
				.getAnimations()
				.filter((a) =>
					(a.effect as KeyframeEffect | null)?.pseudoElement?.startsWith(
						"::view-transition",
					),
				);
			if (list.length > 0) {
				for (const a of list) a.pause();
				w.__vt = {
					loadingAtStart:
						document.querySelector(
							"main .ui-feedback[data-variant='loading'], main [aria-busy='true']",
						) !== null,
				};
				return;
			}
			if (performance.now() - t0 < 4000) requestAnimationFrame(poll);
		};
		requestAnimationFrame(poll);
	});
	await act();
	await page.waitForFunction(
		() => (window as unknown as { __vt?: unknown }).__vt,
	);
	return page.evaluate((parts) => {
		const list = document
			.getAnimations()
			.filter((a) =>
				(a.effect as KeyframeEffect | null)?.pseudoElement?.startsWith(
					"::view-transition",
				),
			);
		const end = Math.max(
			...list.map((a) => Number(a.effect?.getComputedTiming().endTime ?? 0)),
		);
		const frames: Record<string, Pose[]> = {};
		for (let t = 0; t <= end + 0.5; t += 16) {
			for (const a of list) a.currentTime = Math.min(t, end);
			for (const part of parts) {
				const cs = getComputedStyle(document.documentElement, part);
				const m = new DOMMatrix(cs.transform === "none" ? "" : cs.transform);
				frames[part] ??= [];
				frames[part].push({
					t,
					opacity: Number(cs.opacity),
					x: m.e,
					y: m.f,
					w: Number.parseFloat(cs.width) || 0,
					h: Number.parseFloat(cs.height) || 0,
				});
			}
		}
		const pseudos = [
			...new Set(
				list.map((a) => (a.effect as KeyframeEffect).pseudoElement as string),
			),
		];
		for (const a of list) a.finish();
		const w = window as unknown as { __vt: { loadingAtStart: boolean } };
		return { loadingAtStart: w.__vt.loadingAtStart, pseudos, frames };
	}, parts);
}

const OLD = "::view-transition-old(root)";
const NEW = "::view-transition-new(root)";
const HERO = "::view-transition-group(travel-hero)";
const STAGE = "::view-transition-group(travel-stage)";
const PART = (i: number) => `::view-transition-new(travel-part-${i})`;

/** 两页同时看得清（都超过 0.35 不透明）的最长一段，毫秒。 */
function muddle(old: Pose[], next: Pose[]) {
	let run = 0;
	let worst = 0;
	old.forEach((o, i) => {
		run = o.opacity > 0.35 && next[i].opacity > 0.35 ? run + 16 : 0;
		worst = Math.max(worst, run);
	});
	return worst;
}

async function openBranch(page: Page) {
	await installStudentMocks(page);
	// 叶茂接口慢一点：过渡要等新页面数据回来，而不是落在“加载中”上。
	await page.route("**/api/leaf/courses/*", async (route) => {
		await new Promise((r) => setTimeout(r, 250));
		await route.fulfill({
			json: leafPayload(route.request().url().split("/").pop() as string),
		});
	});
	await page.setViewportSize({ width: 1280, height: 800 });
	await page.goto("/branch");
	await expect(page.locator(".trail-detail button").first()).toBeVisible();
	await page.waitForTimeout(600);
}

test("MQ-4 往里走：卡片长成新页面、课程标题飞到新标题处，内容不叠、导航不动、等数据就绪", async ({
	page,
}) => {
	await openBranch(page);
	const title = page.locator(
		'[data-travel-key="course:year_3_course_2"]:visible',
	);
	const from = await title.first().boundingBox();
	if (!from) throw new Error("没有当前课程标题");
	const card = await page
		.locator('[data-travel-card="course:year_3_course_2"]')
		.boundingBox();
	if (!card) throw new Error("没有当前课程卡片");
	const vt = await captureTravel(
		page,
		() => page.locator(".trail-detail button").first().click(),
		[OLD, NEW, HERO, STAGE],
	);
	await expect(page).toHaveURL(/\/leaf\/year_3_course_2$/);
	const stageBox = await page.locator("main [data-page-stage]").boundingBox();
	if (!stageBox) throw new Error("没有页面层");
	const to = await page.locator(".leaf-op-course").boundingBox();
	if (!to) throw new Error("没有叶茂标题");
	expect(vt.loadingAtStart).toBe(false);
	expect(vt.pseudos.some((p) => /app-nav|app-tabs|app-ai/.test(p))).toBe(false);
	const hero = vt.frames[HERO];
	const first = hero[0];
	const last = hero.at(-1) as Pose;
	const startOff = Math.hypot(first.x - from.x, first.y - from.y);
	const endOff = Math.hypot(last.x - to.x, last.y - to.y);
	record("MQ-4 hero first frame px from card title", startOff);
	record("MQ-4 hero last frame px from page title", endOff);
	expect(startOff).toBeLessThanOrEqual(2);
	expect(endOff).toBeLessThanOrEqual(2);
	// 一路朝目标走，不绕、不过冲：到目标的距离逐帧不增加。
	const dist = hero.map((p) => Math.hypot(p.x - to.x, p.y - to.y));
	const reversals = dist.slice(1).filter((d, i) => d > dist[i] + 0.5).length;
	record("MQ-4 hero reversals", reversals);
	expect(reversals).toBe(0);
	const settle = (hero.find((p) => Math.hypot(p.x - to.x, p.y - to.y) < 1)?.t ??
		Number.POSITIVE_INFINITY) as number;
	record("MQ-4 hero settle ms", settle);
	expect(settle).toBeLessThanOrEqual(720);
	// 不太快：换页是整片空间在变，落定不短于 500ms。
	expect(settle).toBeGreaterThanOrEqual(500);
	// 卡片长成页面：容器第一帧就是卡片，最后一帧就是新页面，中途只长大、不缩。
	const box = vt.frames[STAGE];
	const g0 = box[0];
	const gEnd = box.at(-1) as Pose;
	const cardOff = Math.hypot(g0.x - card.x, g0.y - card.y);
	record("MQ-4 container first frame px from card", cardOff);
	record("MQ-4 container first frame width × card", g0.w / card.width);
	expect(cardOff).toBeLessThanOrEqual(2);
	expect(Math.abs(g0.w / card.width - 1)).toBeLessThanOrEqual(0.02);
	const pageOff = Math.hypot(gEnd.x - stageBox.x, gEnd.y - stageBox.y);
	record("MQ-4 container last frame px from page", pageOff);
	expect(pageOff).toBeLessThanOrEqual(2);
	expect(Math.abs(gEnd.w - stageBox.width)).toBeLessThanOrEqual(2);
	expect(box.slice(1).every((p, i) => p.w >= box[i].w - 0.5)).toBe(true);
	const overlap = muddle(vt.frames[OLD], vt.frames[NEW]);
	record("MQ-4 both pages legible ms", overlap);
	expect(overlap).toBeLessThanOrEqual(32);
});

test("MQ-4 往回走：课程页缩回它在路径上的那张卡片，列表等页面淡去才回来", async ({
	page,
}) => {
	await installStudentMocks(page);
	await page.setViewportSize({ width: 1280, height: 800 });
	await page.goto("/leaf/year_3_course_2");
	await expect(page.locator(".leaf-op-course")).toBeVisible();
	await page.waitForTimeout(600);
	const vt = await captureTravel(
		page,
		() => page.getByRole("button", { name: "返回路径" }).click(),
		[OLD, NEW, STAGE],
	);
	await expect(page).toHaveURL(/\/branch$/);
	const card = await page
		.locator('[data-travel-card="course:year_3_course_2"]')
		.boundingBox();
	if (!card) throw new Error("没有当前课程卡片");
	const box = vt.frames[STAGE];
	const last = box.at(-1) as Pose;
	const off = Math.hypot(last.x - card.x, last.y - card.y);
	record("MQ-4 shrink last frame px from card", off);
	expect(off).toBeLessThanOrEqual(2);
	expect(Math.abs(last.w - card.width)).toBeLessThanOrEqual(2);
	expect(box.slice(1).every((p, i) => p.w <= box[i].w + 0.5)).toBe(true);
	const overlap = muddle(vt.frames[OLD], vt.frames[NEW]);
	record("MQ-4 shrink both pages legible ms", overlap);
	expect(overlap).toBeLessThanOrEqual(32);
});

test("MQ-11 换标签：新内容从标签方向进来、单调不过冲；旧内容反向退出；高亮块只横向移动", async ({
	page,
}) => {
	await openSprout(page);
	await page.locator(".sprout-quiet").scrollIntoViewIfNeeded();
	const indicator = await page.evaluate(() => {
		const el = document.querySelector("[data-nav-indicator]");
		const w = window as unknown as { __ind: number[][] };
		w.__ind = [];
		const t0 = performance.now();
		const tick = () => {
			const r = el?.getBoundingClientRect();
			const bar = el?.parentElement?.getBoundingClientRect();
			if (r && bar) w.__ind.push([r.x - bar.x, r.y - bar.y]);
			if (performance.now() - t0 < 900) requestAnimationFrame(tick);
		};
		requestAnimationFrame(tick);
		return Boolean(el);
	});
	expect(indicator).toBe(true);
	const vt = await captureTravel(
		page,
		() => page.locator('a[data-nav-tab][href="/leaf"]').click(),
		[OLD, NEW, PART(0), PART(1)],
	);
	await expect(page).toHaveURL(/\/leaf$/);
	// 新页面的几块依次落位：第二块比第一块晚出现。
	const shown = (part: string) =>
		(vt.frames[part].find((p) => p.opacity > 0.05) as Pose).t;
	const stagger = shown(PART(1)) - shown(PART(0));
	record("MQ-11 part stagger ms", stagger);
	expect(stagger).toBeGreaterThanOrEqual(48);
	expect(vt.pseudos.some((p) => /app-nav|app-tabs|app-ai/.test(p))).toBe(false);
	const next = vt.frames[NEW];
	const old = vt.frames[OLD];
	// 叶茂在萌芽右边：新内容从右边进来，旧内容往左退。
	const firstSeen = next.find((p) => p.opacity > 0.01) as Pose;
	record("MQ-11 tab enter first offset px", firstSeen.x);
	expect(firstSeen.x).toBeGreaterThan(20);
	expect((old.at(-1) as Pose).x).toBeLessThan(-10);
	const xs = next.map((p) => p.x);
	const reversals = xs.slice(1).filter((x, i) => x > xs[i] + 0.1).length;
	const undershoot = Math.min(...xs);
	record("MQ-11 tab enter reversals", reversals);
	expect(reversals).toBe(0);
	expect(undershoot).toBeGreaterThanOrEqual(-0.1);
	const overlap = muddle(old, next);
	record("MQ-11 both pages legible ms", overlap);
	expect(overlap).toBeLessThanOrEqual(32);
	await page.waitForTimeout(700);
	const path = await page.evaluate(
		() => (window as unknown as { __ind: number[][] }).__ind,
	);
	const ys = path.map(([, y]) => y);
	const drift = Math.max(...ys) - Math.min(...ys);
	record("MQ-11 nav indicator vertical drift px", drift);
	expect(drift).toBeLessThanOrEqual(1);
	expect(path.at(-1)?.[0]).toBeGreaterThan(path[0][0]);
});

test("MQ-8 减少动效：换页不启用视图过渡，页面直接换好", async ({ page }) => {
	await openSprout(page, true);
	const count = await page.evaluate(() => {
		const w = window as unknown as { __vtCount: number };
		w.__vtCount = 0;
		const native = document.startViewTransition?.bind(document);
		if (native)
			document.startViewTransition = ((arg: never) => {
				w.__vtCount += 1;
				return native(arg);
			}) as typeof document.startViewTransition;
		return w.__vtCount;
	});
	expect(count).toBe(0);
	await page.getByRole("link", { name: "繁枝 学习路径" }).click();
	await expect(page).toHaveURL(/\/branch$/);
	const used = await page.evaluate(
		() => (window as unknown as { __vtCount: number }).__vtCount,
	);
	record("MQ-8 reduced view transitions", used);
	expect(used).toBe(0);
});

test("PF 换页：4 倍降速下，卡片长成页面的过程中不掉帧", async ({ page }) => {
	await openBranch(page);
	const cdp = await page.context().newCDPSession(page);
	await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
	// 用 startViewTransition 的 ready / finished 标出过渡区间，只记区间内的帧间隔。
	// 不在每帧里读 document.getAnimations()：4 倍降速下这个量法本身就要花掉几毫秒，会算进被测的帧里。
	await page.evaluate(() => {
		const w = window as unknown as {
			__frames: number[];
			__vt: { ready: number; done: number };
			__lt: number[];
		};
		w.__frames = [];
		w.__vt = { ready: 0, done: 0 };
		w.__lt = [];
		const native = document.startViewTransition.bind(document);
		document.startViewTransition = ((arg: never) => {
			const vt = native(arg);
			vt.ready.then(() => {
				w.__vt.ready = performance.now();
			});
			vt.finished.then(() => {
				w.__vt.done = performance.now();
			});
			return vt;
		}) as typeof document.startViewTransition;
		const tick = (t: number) => {
			w.__frames.push(t);
			if (!w.__vt.done) requestAnimationFrame(tick);
		};
		requestAnimationFrame(tick);
		new PerformanceObserver((list) => {
			for (const e of list.getEntries()) w.__lt.push(e.duration);
		}).observe({ type: "longtask" });
	});
	await page.locator(".trail-detail button").first().click();
	await expect(page).toHaveURL(/\/leaf\/year_3_course_2$/);
	await page.waitForTimeout(1500);
	await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
	const r = await page.evaluate(() => {
		const w = window as unknown as {
			__frames: number[];
			__vt: { ready: number; done: number };
			__lt: number[];
		};
		const inside = w.__frames.filter(
			(t) => t >= w.__vt.ready && t <= w.__vt.done,
		);
		const g = inside
			.slice(1)
			.map((t, k) => t - inside[k])
			.sort((a, b) => a - b);
		return {
			frames: g.length,
			p95: g[Math.floor(g.length * 0.95)] ?? 0,
			max: g.at(-1) ?? 0,
			longest: Math.max(0, ...w.__lt),
		};
	});

	record("PF travel 4x frame p95 ms", r.p95);
	record("PF travel 4x frame max ms", r.max);
	record("PF travel 4x longest task ms", r.longest);
	expect(r.frames).toBeGreaterThan(20);
	// 过渡跑在合成线程：主线程上没有长任务，最长一帧不超过 50ms（量法本身每帧读一次动画列表）。
	expect(r.longest).toBe(0);
	expect(r.max).toBeLessThanOrEqual(50);
});
