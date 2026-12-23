import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { installForest } from "../support/forestFixtures";
import {
	installStudentMocks,
	leafPayload,
	profileDashboard,
} from "../support/studentFixtures";

/**
 * 换页编排（docs/ui-design/12 §7.4，doc 13 MQ-4/MQ-11/MQ-8）。
 * 新页面是活的 DOM，自己从来处长出来；旧页面和按下的卡片是浏览器原生视图过渡拍的照片。
 * - 导航、AI 角色不参与，全程可点；
 * - 往里走：从被按下的控件（或它所在的卡片）长出，课程标题飞过去；
 * - 往回走：缩回同一处；
 * - 换标签：新内容从标签方向进来，单调、不过冲，不拍照；
 * - 日常操作不超过 320ms；
 * - 减少动效：不启用视图过渡。
 * 量法：一开始就暂停所有动画，按 16ms 一步拨时间读样式——每一帧都是确定的，
 * 不受机器快慢影响。生产构建，接口用夹具。结果写到 travel-results.json。
 */
/** 进出课程、测验的上限（ms）。 */
const TRAVEL_MAX_MS = 320;
/** 换标签的上限（ms）。 */
const TAB_MAX_MS = 260;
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
	await page.waitForTimeout(2500);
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
	/** 过渡里的伪元素（导航、AI 角色、背景不应在里面）。 */
	pseudos: string[];
	/** 全部动画里最晚结束的时刻。 */
	end: number;
	/** 过渡中指针在导航标签上点得到标签。 */
	navFree: boolean;
	/** 伪元素给原始矩形，页面元素给屏幕上的矩形（含祖先的变换）。 */
	frames: Record<string, Pose[]>;
}

/** 点下去，动画一出现就暂停，逐帧读出指定伪元素、元素的样子。 */
async function captureTravel(
	page: Page,
	act: () => Promise<void>,
	parts: string[],
): Promise<Travel> {
	await page.evaluate(() => {
		const w = window as unknown as { __moves?: Animation[] };
		w.__moves = undefined;
		const from = document.querySelector("main [data-page-stage]");
		const t0 = performance.now();
		const poll = () => {
			const stage = document.querySelector("main [data-page-stage]");
			const list = document.getAnimations().filter((a) => {
				const e = a.effect as KeyframeEffect | null;
				return (
					e?.pseudoElement?.startsWith("::view-transition") ||
					(stage !== from &&
						a.constructor.name === "Animation" &&
						e?.target &&
						stage?.contains(e.target))
				);
			});
			if (list.some((a) => (a.effect as KeyframeEffect).target === stage)) {
				for (const a of list) a.pause();
				w.__moves = list;
				return;
			}
			if (performance.now() - t0 < 4000) requestAnimationFrame(poll);
		};
		requestAnimationFrame(poll);
	});
	await act();
	await page.waitForFunction(
		() => (window as unknown as { __moves?: Animation[] }).__moves,
	);
	return page.evaluate((parts) => {
		const list = (window as unknown as { __moves: Animation[] }).__moves;
		const end = Math.max(
			...list.map((a) => Number(a.effect?.getComputedTiming().endTime ?? 0)),
		);
		const seen = (el: Element) => {
			let o = 1;
			for (let n: Element | null = el; n; n = n.parentElement)
				o *= Number(getComputedStyle(n).opacity);
			return o;
		};
		const pose = (part: string) => {
			if (part.startsWith("::")) {
				const cs = getComputedStyle(document.documentElement, part);
				const m = new DOMMatrix(cs.transform === "none" ? "" : cs.transform);
				return {
					opacity: Number(cs.opacity),
					x: m.e,
					y: m.f,
					w: (Number.parseFloat(cs.width) || 0) * m.a,
					h: (Number.parseFloat(cs.height) || 0) * m.d,
				};
			}
			const el = document.querySelector(part);
			const r = el?.getBoundingClientRect() ?? new DOMRect();
			return {
				opacity: el ? seen(el) : 0,
				x: r.x,
				y: r.y,
				w: r.width,
				h: r.height,
			};
		};
		const frames: Record<string, Pose[]> = {};
		let navFree = true;
		for (let t = 0; t <= end + 0.5; t += 16) {
			for (const a of list) a.currentTime = Math.min(t, end - 0.01);
			for (const part of parts) {
				frames[part] ??= [];
				frames[part].push({ t, ...pose(part) });
			}
			const tab = document.querySelector("[data-nav-tab]") as Element;
			const r = tab.getBoundingClientRect();
			navFree &&= tab.contains(
				document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
			);
		}
		const pseudos = [
			...new Set(
				list
					.map((a) => (a.effect as KeyframeEffect).pseudoElement)
					.filter((p): p is string => p !== null),
			),
		];
		for (const a of list) a.finish();
		return { pseudos, end, navFree, frames };
	}, parts);
}

const OLD = "::view-transition-old(travel-page)";
const PAGE = "::view-transition-group(travel-page)";
const CARD = "::view-transition-group(travel-card)";
const HERO = "::view-transition-group(travel-hero)";
/** 活着的新页面。 */
const NEW = "main [data-page-stage]";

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

async function openBranch(page: Page, slowMs = 40) {
	await installStudentMocks(page);
	await page.route("**/api/leaf/courses/*", async (route) => {
		await new Promise((r) => setTimeout(r, slowMs));
		await route.fulfill({
			json: leafPayload(route.request().url().split("/").pop() as string),
		});
	});
	await page.setViewportSize({ width: 1280, height: 800 });
	await page.goto("/branch");
	await expect(page.locator(".trail-detail button").first()).toBeVisible();
	// 等各主页面的代码取好（空闲时预取）。
	await page.waitForTimeout(2500);
}

/** 换页期间只有旧页面、卡片、标题在照片里。 */
function expectOnlyPhotos(vt: Travel) {
	expect(vt.navFree).toBe(true);
	expect(
		vt.pseudos.filter((p) => !/\(travel-(page|card|hero)\)/.test(p)),
	).toEqual([]);
}

test("MQ-4 往里走：按下的卡片长成新页面、课程标题飞到新标题处，内容不叠、导航可点", async ({
	page,
}) => {
	await openBranch(page);
	const from = await page
		.locator('[data-travel-key="course:year_3_course_2"]:visible')
		.first()
		.boundingBox();
	const card = await page
		.locator('[data-travel-card="course:year_3_course_2"]')
		.boundingBox();
	if (!from || !card) throw new Error("没有当前课程卡片");
	// 接口在等待上限之内回来：标题直接落在新页面上。
	const vt = await captureTravel(
		page,
		() => page.locator(".trail-detail button").first().click(),
		[OLD, NEW, HERO, CARD],
	);
	await expect(page).toHaveURL(/\/leaf\/year_3_course_2$/);
	expectOnlyPhotos(vt);
	record("MQ-4 enter ms", vt.end);
	expect(vt.end).toBeLessThanOrEqual(TRAVEL_MAX_MS);
	await page.waitForTimeout(400);
	const to = await page.locator(".leaf-op-course").boundingBox();
	const stageBox = await page.locator(NEW).boundingBox();
	if (!to || !stageBox) throw new Error("没有叶茂标题");
	const hero = vt.frames[HERO];
	const last = hero.at(-1) as Pose;
	const startOff = Math.hypot(hero[0].x - from.x, hero[0].y - from.y);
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
	// 卡片长成页面：照片和新页面第一帧都在卡片那里、一样宽，之后只长大。
	const photo = vt.frames[CARD];
	const live = vt.frames[NEW];
	const cardOff = Math.hypot(photo[0].x - card.x, photo[0].y - card.y);
	record("MQ-4 card photo first frame px from card", cardOff);
	expect(cardOff).toBeLessThanOrEqual(2);
	record("MQ-4 page first frame width × card", live[0].w / card.width);
	expect(Math.abs(live[0].w / card.width - 1)).toBeLessThanOrEqual(0.02);
	expect(Math.abs(live[0].x - card.x)).toBeLessThanOrEqual(2);
	const end = live.at(-1) as Pose;
	expect(
		Math.hypot(end.x - stageBox.x, end.y - stageBox.y),
	).toBeLessThanOrEqual(2);
	expect(Math.abs(end.w - stageBox.width)).toBeLessThanOrEqual(2);
	for (const box of [photo, live])
		expect(box.slice(1).every((p, i) => p.w >= box[i].w - 0.5)).toBe(true);
	const overlap = muddle(vt.frames[OLD], live);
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
	// 等各主页面的代码取好（空闲时预取）。
	await page.waitForTimeout(2500);
	const vt = await captureTravel(
		page,
		() => page.getByRole("button", { name: "返回路径" }).click(),
		[OLD, NEW, PAGE],
	);
	await expect(page).toHaveURL(/\/branch$/);
	expectOnlyPhotos(vt);
	record("MQ-4 back ms", vt.end);
	expect(vt.end).toBeLessThanOrEqual(TRAVEL_MAX_MS);
	const card = await page
		.locator('[data-travel-card="course:year_3_course_2"]')
		.boundingBox();
	if (!card) throw new Error("没有当前课程卡片");
	const box = vt.frames[PAGE];
	const last = box.at(-1) as Pose;
	record("MQ-4 shrink last frame px from card", Math.abs(last.x - card.x));
	expect(Math.abs(last.x - card.x)).toBeLessThanOrEqual(2);
	expect(Math.abs(last.w - card.width)).toBeLessThanOrEqual(2);
	expect(box.slice(1).every((p, i) => p.w <= box[i].w + 0.5)).toBe(true);
	const overlap = muddle(vt.frames[OLD], vt.frames[NEW]);
	record("MQ-4 shrink both pages legible ms", overlap);
	expect(overlap).toBeLessThanOrEqual(32);
});

/** 缩放的不动点：页面是绕着哪一点长大的。 */
function growCenter(first: Pose, last: Pose) {
	const k = first.w / last.w;
	return {
		x: (first.x - k * last.x) / (1 - k),
		y: (first.y - k * last.y) / (1 - k),
	};
}

for (const [name, open, button] of [
	["萌芽主按钮", (page: Page) => openSprout(page), ".sprout-primary"],
	[
		"成林的开始测验",
		async (page: Page) => {
			await installStudentMocks(page);
			await installForest(page);
			await page.setViewportSize({ width: 1280, height: 800 });
			await page.goto("/forest");
			await page.waitForTimeout(2500);
		},
		".quiz-chapter .button",
	],
] as const)
	test(`MQ-4 按钮点击也有来处：${name}`, async ({ page }) => {
		await open(page);
		const control = page.locator(button).first();
		await control.scrollIntoViewIfNeeded();
		const box = await control.boundingBox();
		if (!box) throw new Error("没有按钮");
		const vt = await captureTravel(page, () => control.click(), [NEW]);
		expectOnlyPhotos(vt);
		expect(vt.end).toBeLessThanOrEqual(TRAVEL_MAX_MS);
		const live = vt.frames[NEW];
		expect(live[0].w).toBeLessThan((live.at(-1) as Pose).w * 0.8);
		const center = growCenter(live[0], live.at(-1) as Pose);
		const off = Math.hypot(
			center.x - (box.x + box.width / 2),
			center.y - (box.y + box.height / 2),
		);
		record(`MQ-4 ${name} grow center px from control`, off);
		expect(off).toBeLessThanOrEqual(3);
	});

test("MQ-11 换标签：新内容从标签方向进来、单调不过冲、不拍照；高亮块只横向移动", async ({
	page,
}) => {
	await openSprout(page);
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
		[NEW],
	);
	await expect(page).toHaveURL(/\/leaf$/);
	expectOnlyPhotos(vt);
	expect(vt.pseudos).toEqual([]);
	record("MQ-11 tab enter ms", vt.end);
	expect(vt.end).toBeLessThanOrEqual(TAB_MAX_MS);
	// 叶茂在萌芽右边：新内容从右边进来。
	const next = vt.frames[NEW];
	record("MQ-11 tab enter first offset px", next[0].x);
	expect(next[0].x).toBeGreaterThan(20);
	const xs = next.map((p) => p.x);
	const reversals = xs.slice(1).filter((x, i) => x > xs[i] + 0.1).length;
	record("MQ-11 tab enter reversals", reversals);
	expect(reversals).toBe(0);
	expect(Math.min(...xs)).toBeGreaterThanOrEqual(-0.1);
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

test("MQ-11 换标签有层次：靠后的一块多移一点，跟着停稳；数据晚到也是淡入", async ({
	page,
}) => {
	await openSprout(page);
	await page.evaluate(() => {
		const w = window as unknown as { __part: Promise<number[][]> };
		w.__part = new Promise((done) => {
			addEventListener("pointerdown", () => {
				const out: number[][] = [];
				const t0 = performance.now();
				const tick = () => {
					const el = document.querySelector("main .student-course-layout");
					if (el) {
						const cs = getComputedStyle(el);
						out.push([
							Number.parseFloat(cs.translate) || 0,
							Number(cs.opacity),
						]);
					}
					if (performance.now() - t0 < 700) requestAnimationFrame(tick);
					else done(out);
				};
				requestAnimationFrame(tick);
			});
		});
	});
	await page.locator('a[data-nav-tab][href="/leaf"]').click();
	const part = await page.evaluate(
		() => (window as unknown as { __part: Promise<number[][]> }).__part,
	);
	const xs = part.map(([x]) => x);
	record("MQ-11 part extra shift px", xs[0]);
	expect(xs[0]).toBeGreaterThanOrEqual(8);
	expect(xs.slice(1).every((x, i) => x <= xs[i] + 0.1)).toBe(true);
	expect(part.at(-1)).toEqual([0, 1]);
});

test("MQ-11 连点导航：每一下都点得到标签，停在最后点的那一页，高亮块跟着", async ({
	page,
}) => {
	await openSprout(page);
	const boxes: Record<string, { x: number; y: number }> = {};
	for (const path of ["/branch", "/leaf", "/forest", "/canopy"]) {
		const b = await page
			.locator(`a[data-nav-tab][href="${path}"]`)
			.boundingBox();
		if (!b) throw new Error(`没有标签 ${path}`);
		boxes[path] = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
	}
	await page.evaluate(() => {
		const w = window as unknown as { __hits: (string | null)[] };
		w.__hits = [];
		document.addEventListener(
			"click",
			(e) =>
				w.__hits.push(
					(e.target as Element).closest("a")?.getAttribute("href") ?? null,
				),
			true,
		);
	});
	const order = ["/branch", "/canopy", "/leaf", "/forest", "/branch", "/leaf"];
	for (const path of order) {
		await page.mouse.click(boxes[path].x, boxes[path].y);
		await page.waitForTimeout(60);
	}
	await expect(page).toHaveURL(/\/leaf$/);
	await page.waitForTimeout(500);
	const after = await page.evaluate(() => ({
		hits: (window as unknown as { __hits: (string | null)[] }).__hits,
		stage: document
			.querySelector("main [data-page-stage]")
			?.getAttribute("data-page-stage"),
		entering: document.documentElement.dataset.pageEntering,
		opacity: getComputedStyle(
			document.querySelector("main [data-page-stage]") as Element,
		).opacity,
		indicator: document
			.querySelector("[data-nav-indicator]")
			?.getBoundingClientRect().x,
		tab: document
			.querySelector('a[data-nav-tab][href="/leaf"]')
			?.getBoundingClientRect(),
	}));
	expect(after.hits).toEqual(order);
	expect(after).toMatchObject({ stage: "/leaf", opacity: "1" });
	expect(after.entering).toBeUndefined();
	const tab = after.tab as DOMRect;
	expect(after.indicator).toBeGreaterThanOrEqual(tab.x - 1);
	expect(after.indicator).toBeLessThanOrEqual(tab.x + tab.width);
});

test("换页等数据不超过 120ms：接口更慢时先进页面、显示占位", async ({
	page,
}) => {
	await openBranch(page, 1500);
	await page.evaluate(() => {
		const w = window as unknown as { __arrived?: number; __pressed: number };
		addEventListener("pointerdown", (e) => {
			w.__pressed = e.timeStamp;
		});
		const tick = () => {
			const stage = document.querySelector<HTMLElement>(
				"main [data-page-stage]",
			);
			if (
				stage?.dataset.pageStage?.startsWith("/leaf/") &&
				Number(getComputedStyle(stage).opacity) > 0.5
			)
				w.__arrived = performance.now() - w.__pressed;
			else requestAnimationFrame(tick);
		};
		requestAnimationFrame(tick);
	});
	await page.locator(".trail-detail button").first().click();
	const ms = await (
		await page.waitForFunction(
			() => (window as unknown as { __arrived?: number }).__arrived,
		)
	).jsonValue();
	record("slow page visible ms", ms as number);
	expect(ms).toBeLessThanOrEqual(450);
	await expect(page.locator(".leaf-op-course")).toBeVisible();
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
	// 过渡从 550ms 缩到 300ms，区间里本来就只有 18 帧；15 帧以下才是掉帧。
	expect(r.frames).toBeGreaterThanOrEqual(15);
	// 过渡跑在合成线程：主线程上没有长任务，最长一帧不超过 50ms（量法本身每帧读一次动画列表）。
	expect(r.longest).toBe(0);
	expect(r.max).toBeLessThanOrEqual(50);
});
