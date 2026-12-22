import type { Page } from "@playwright/test";
import { isolateApi } from "./isolateApi";

/**
 * 成森首屏的状态夹具（数据取自混合稿的统一数据表）：
 * 当前课“数学基础与复杂度分析”，四章各 8 节；并行在学“基于数组的结构”。
 * 每个场景只描述章节进度、本机阅读位置和接口失败，页面自己推导大字句和年轮。
 */
export const CANOPY_UID = "canopy-e2e";
export const MATH = "year_1_course_2";
export const ARRAYS = "year_1_course_3";
export const LINKED = "year_1_course_4";

const CHAPTERS: Array<{ title: string; sections: string[] }> = [
	{
		title: "指数与对数运算",
		sections: [
			"指数运算",
			"指数与对数",
			"对数的换底",
			"级数求和",
			"复杂度的渐进记号",
			"主定理入门",
			"递推式",
			"本章回顾",
		],
	},
	{
		title: "计算模型",
		sections: [
			"图灵机",
			"RAM 模型",
			"基本操作计数",
			"输入规模",
			"最坏与平均情况",
			"摊还分析",
			"下界论证",
			"本章回顾",
		],
	},
	{
		title: "时间与空间复杂度",
		sections: [
			"时间复杂度",
			"空间复杂度",
			"常见量级",
			"循环分析",
			"递归分析",
			"空间换时间",
			"实测与估算",
			"本章回顾",
		],
	},
	{
		title: "递归与分治",
		sections: [
			"递归定义",
			"递归树",
			"分治框架",
			"归并排序",
			"快速排序",
			"二分查找",
			"分治的代价",
			"本章回顾",
		],
	},
];

const CN = ["一", "二", "三", "四", "五", "六", "七", "八", "九"];

export interface ChapterSpec {
	state: "locked" | "available" | "passed";
	best?: number;
	latest?: number | null;
	latestPassed?: boolean | null;
	ready?: number;
	weak?: string[];
}

export interface CanopyScenario {
	chapters?: ChapterSpec[];
	remembered?: string | null;
	generating?: string | null;
	courseStatus?: Record<string, "completed" | "current" | "locked">;
	focusCourseId?: string | null;
	noCourses?: boolean;
	canopyStatus?: number;
	leafStatus?: number;
	/** 当前课（next 课程）的章节进度：学完态时当前课已推进到链式结构。 */
	otherLeaf?: Record<string, ChapterSpec[]>;
	slowCanopy?: boolean;
}

function outlineSections(count: number) {
	return Array.from({ length: count }, (_, index) => {
		const base = CHAPTERS[index % CHAPTERS.length];
		const id = String(index + 1);
		return [
			{
				section_id: id,
				parent_section_id: null,
				title: `第${CN[index]}章：${base.title}`,
			},
			...base.sections.map((title, sub) => ({
				section_id: `${id}.${sub + 1}`,
				parent_section_id: id,
				title,
			})),
		];
	}).flat();
}

function sectionProgress(chapters: ChapterSpec[]) {
	const entries = chapters.flatMap((chapter, index) => {
		const ready =
			chapter.ready ??
			(chapter.state === "locked" ? 0 : CHAPTERS[0].sections.length);
		return Array.from({ length: ready }, (_, sub) => [
			`${index + 1}.${sub + 1}`,
			{ compose: "completed" },
		]);
	});
	return Object.fromEntries(entries);
}

function chapterProgress(chapters: ChapterSpec[]) {
	return chapters.map((chapter, index) => ({
		chapter_id: String(index + 1),
		state: chapter.state,
		best_score: chapter.best ?? 0,
		latest_attempt_id:
			chapter.latest !== undefined || chapter.best
				? `attempt-${index + 1}`
				: null,
		latest_score: chapter.latest ?? chapter.best ?? null,
		latest_passed:
			chapter.latestPassed ?? (chapter.state === "passed" ? true : null),
		passing_score: 70,
		weak_section_ids: chapter.weak ?? [],
	}));
}

export function leafFixture(
	courseId: string,
	title: string,
	chapters: ChapterSpec[],
	generating: string | null = null,
) {
	return {
		access_state: "available",
		course: {
			course_node_id: courseId,
			grade_id: "year_1",
			course_or_chapter_theme: title,
			course_goal: title,
			status: "current",
			has_outline: true,
		},
		outline: { sections: outlineSections(chapters.length) },
		sections: [],
		section_composed_markdowns: {},
		section_resource_errors: {},
		section_progress: sectionProgress(chapters),
		chapter_progress: chapterProgress(chapters),
		generation_status: generating
			? {
					course_node_id: courseId,
					chapter_section_id: generating,
					status: "running",
					message: "正在生成",
				}
			: null,
		can_generate: true,
		first_generatable_chapter_id: null,
		locked_reason: null,
	};
}

const COURSES = [
	{ id: MATH, title: "数学基础与复杂度分析", prereq: [] as string[] },
	{ id: ARRAYS, title: "基于数组的结构", prereq: [] },
	{ id: LINKED, title: "链式结构", prereq: [MATH] },
	{ id: "year_1_course_5", title: "排序算法", prereq: [MATH, ARRAYS] },
	{ id: "year_1_course_6", title: "哈希表", prereq: [ARRAYS] },
	{ id: "year_2_course_1", title: "栈、队列与接口", prereq: [LINKED] },
	{ id: "year_2_course_2", title: "二叉树与二叉搜索树", prereq: [LINKED] },
	{
		id: "year_2_course_3",
		title: "图的表示与遍历",
		prereq: ["year_2_course_1", "year_2_course_2"],
	},
];

export function canopyFixture(scenario: CanopyScenario) {
	const status = scenario.courseStatus ?? {
		[MATH]: "current",
		[ARRAYS]: "current",
	};
	return {
		courses: scenario.noCourses
			? []
			: COURSES.map((course) => ({
					id: course.id,
					title: course.title,
					grade: course.id.slice(0, 6),
					status: status[course.id] ?? "locked",
					description: course.title,
					prerequisite_ids: course.prereq,
				})),
		growth_stage: 3,
		completed_count: 1,
		active_rate: 25,
		avg_score: 81,
		quiz_attempts: 2,
		milestones: [],
		focus_course_id:
			scenario.focusCourseId === undefined ? MATH : scenario.focusCourseId,
	};
}

const TITLES = Object.fromEntries(
	COURSES.map((course) => [course.id, course.title]),
);

/** 装上成森页需要的全部接口；画像接口不 mock（404），当前课退回总览里第一门在学的课。 */
export async function installCanopyMocks(page: Page, scenario: CanopyScenario) {
	await isolateApi(page);
	await page.addInitScript(
		({ uid, remembered, course }) => {
			localStorage.setItem(
				"mutiagent-auth",
				JSON.stringify({
					token: "canopy-e2e",
					user: { uid, username: "走查同学", role: "student", is_active: true },
				}),
			);
			if (remembered)
				localStorage.setItem(`onetree:reading:${uid}:${course}`, remembered);
		},
		{ uid: CANOPY_UID, remembered: scenario.remembered ?? null, course: MATH },
	);
	await page.route("**/api/branch/canopy", async (route) => {
		if (scenario.slowCanopy) return;
		if (scenario.canopyStatus)
			return route.fulfill({
				status: scenario.canopyStatus,
				json: { detail: "服务暂时不可用" },
			});
		return route.fulfill({ json: canopyFixture(scenario) });
	});
	await page.route("**/api/forest/courses/*/chapters/*/quiz", (route) => {
		const parts = new URL(route.request().url()).pathname.split("/");
		return route.fulfill({
			json: forestSessionFixture(
				decodeURIComponent(parts[4]),
				decodeURIComponent(parts[6]),
			),
		});
	});
	await page.route("**/api/leaf/courses/*", (route) => {
		const id = decodeURIComponent(route.request().url().split("/").pop() ?? "");
		if (scenario.leafStatus)
			return route.fulfill({
				status: scenario.leafStatus,
				json: { detail: "叶茂暂时不可用" },
			});
		const chapters =
			scenario.otherLeaf?.[id] ??
			(id === MATH
				? (scenario.chapters ?? MAIN_CHAPTERS)
				: [
						{ state: "available" as const, ready: 8 },
						{ state: "locked" as const },
					]);
		return route.fulfill({
			json: leafFixture(
				id,
				TITLES[id] ?? id,
				chapters,
				id === MATH ? (scenario.generating ?? null) : null,
			),
		});
	});
}

/** 成林测验会话：最近一次作答有两题扣分，失分知识点落在两个小节。 */
export function forestSessionFixture(courseId: string, chapterId: string) {
	const sections = CHAPTERS[(Number(chapterId) - 1) % CHAPTERS.length].sections;
	return {
		course: { course_node_id: courseId },
		chapter: { section_id: chapterId },
		quiz: {
			quiz_id: "quiz-1",
			questions: ["q1", "q2", "q3"].map((id) => ({ question_id: id })),
		},
		latest_attempt: {
			attempt_id: `attempt-${chapterId}`,
			quiz_id: "quiz-1",
			score: 81,
			passed: true,
			answers: {},
			grading_result: {
				question_results: [
					{ question_id: "q1", score: 30, max_score: 30, feedback: "正确。" },
					{
						question_id: "q2",
						score: 23,
						max_score: 35,
						feedback: "换底时漏了分母，结果差了一个常数倍。",
					},
					{
						question_id: "q3",
						score: 28,
						max_score: 35,
						feedback: "主定理的三种情形判断错了一处。",
					},
				],
			},
			created_at: "2026-12-01T00:00:00Z",
		},
		progress: { state: "passed" },
		passing_score: 70,
		weaknesses: [
			{
				knowledge_point_id: "k1",
				knowledge_point_name: "换底公式",
				severity: 2,
				section_id: `${chapterId}.3`,
				section_title: sections[2],
			},
			{
				knowledge_point_id: "k2",
				knowledge_point_name: "主定理情形",
				severity: 1,
				section_id: `${chapterId}.6`,
				section_title: sections[5],
			},
		],
	};
}

/** 主状态：第一章 81 分通过，第二章全部生成、在读。 */
export const MAIN_CHAPTERS: ChapterSpec[] = [
	{ state: "passed", best: 81 },
	{ state: "available" },
	{ state: "locked" },
	{ state: "locked" },
];
