// 用四章课程检验聚焦状态、文案和入口。
import { describe, expect, it } from "vitest";
import type {
	ChapterProgressRow,
	CourseProgress,
} from "../../components/home/courseProgress";
import type { CanopyCourseNode } from "../../types/canopy";
import {
	type CanopyFocusInput,
	chooseFocusCourse,
	deriveCanopyFocus,
	isCourseDone,
	nextCourseAfter,
} from "./canopyFocus";

const courseId = "计算/模型 ?";
const leaf = "/leaf/%E8%AE%A1%E7%AE%97%2F%E6%A8%A1%E5%9E%8B%20%3F";
const forest = leaf.replace("/leaf/", "/forest/");
const course = (
	id: string,
	status: CanopyCourseNode["status"] = "in_progress",
	prerequisite_ids: string[] = [],
): CanopyCourseNode => ({
	id,
	title: id === courseId ? "计算理论" : id,
	status,
	prerequisite_ids,
	grade: "year_1",
	description: "",
});

function fixture(override: Partial<ChapterProgressRow> = {}): CourseProgress {
	const chapters: ChapterProgressRow[] = ["一", "二", "三", "四"].map(
		(number, index) => {
			const chapterId = String(index + 1);
			const sections = Array.from({ length: 8 }, (_, i) => ({
				id: `${chapterId}.${i + 1}`,
				label: `${chapterId}.${i + 1}`,
				title: `小节 ${i + 1}`,
				ready: index < 2,
			}));
			return {
				chapterId,
				sections,
				label: `第${number}章`,
				title: index === 1 ? "计算模型" : "章节",
				sectionsTotal: 8,
				sectionsReady: index < 2 ? 8 : 0,
				state: index === 0 ? "passed" : index === 1 ? "available" : "locked",
				bestScore: index === 0 ? 83 : 0,
				attempted: index === 0,
				latestAttemptId: index === 0 ? "attempt" : null,
				generation: "idle",
				firstUngeneratedSectionId: index < 2 ? null : sections[0].id,
			};
		},
	);
	chapters[1] = { ...chapters[1], ...override };
	return { chapters, next: { kind: "quiz", chapter: chapters[1] } };
}

function focus(override: Partial<CanopyFocusInput> = {}) {
	return deriveCanopyFocus({
		courses: [course(courseId)],
		courseId,
		courseTitle: "",
		progress: fixture(),
		quizAttempts: 6,
		records: [],
		rememberedSectionId: null,
		nextCourse: null,
		...override,
	});
}

function passedProgress(): CourseProgress {
	return {
		chapters: fixture().chapters.map((chapter, i) => ({
			...chapter,
			state: "passed",
			bestScore: 80 + i,
		})),
		next: { kind: "done" },
	};
}

it.each([
	[
		{ courses: [] as CanopyCourseNode[] },
		"no-path",
		["还没有", "学习路径"],
		"/sprout",
	],
	[{ courseId: null }, "no-course", ["还没有", "在学的课程"], "/branch"],
	[{ progress: null }, "no-outline", ["生成", "课程大纲"], leaf],
	[
		{ progress: null, progressFailed: true },
		"progress-unavailable",
		["进入", "课程"],
		leaf,
	],
] as const)("处理缺少学习数据的状态 %#", (override, kind, say, to) => {
	const result = focus(override);
	expect(result).toMatchObject({
		kind,
		say,
		tone: "warm",
		figures: [],
		secondary: null,
		chapterId: null,
		primary: { to },
	});
});

it.each([
	[
		"running",
		3,
		"generating",
		["第二章", "生成中"],
		"正在生成，已生成 3 / 8 节。",
		"查看生成进度",
		"第二章内容生成中",
	],
	[
		"error",
		2,
		"generate-failed",
		["重新生成", "第二章"],
		"上次生成没有完成，已生成 2 / 8 节。",
		"重新生成第二章",
		"已通过第一章",
	],
	[
		"idle",
		0,
		"generate",
		["生成第二章", "内容"],
		"的内容还没有生成。",
		"生成第二章内容",
		"已通过第一章",
	],
] as const)("展示内容生成状态 %s", (generation, sectionsReady, kind, say, suffix, label, status) => {
	expect(
		focus({
			progress: fixture({ generation, sectionsReady }),
			rememberedSectionId: "2.8",
		}),
	).toMatchObject({
		kind,
		say,
		tone: "warm",
		eyebrow: { course: "计算理论", status },
		lead: `第一章测验最高 83 分，已通过。第二章「计算模型」${suffix}`,
		primary: { label, to: leaf },
		secondary: {
			label: "查看第一章测验批改",
			to: `${forest}?chapter_id=1&review=1`,
		},
		figures: [
			{ key: "best", label: "第一章最高分", value: 83, unit: "分" },
			{ key: "chapters", label: "已通过", value: 1, unit: "/ 4 章" },
			{ key: "attempts", label: "测验作答", value: 6, unit: "次" },
		],
	});
});

it("优先重做未通过的测验，并按有效小节给出重读建议", () => {
	const chapterId = "2/?";
	const result = focus({
		progress: fixture({ chapterId }),
		rememberedSectionId: "2.8",
		records: [
			{
				chapter_id: chapterId,
				state: "available",
				best_score: 74,
				latest_attempt_id: "quiz",
				latest_score: 60,
				latest_passed: false,
				passing_score: 75,
				weak_section_ids: ["2.3", "9.9", "2.1", "2.2"],
			},
		],
	});
	expect(result).toMatchObject({
		kind: "retry-quiz",
		tone: "cool",
		say: ["重做第二章", "测验"],
		eyebrow: { status: "第二章测验未通过" },
		lead: "第二章测验上次 60 分，没有通过（通过线 75 分）。建议先重读 2.3 小节 3、2.1 小节 1 等 3 节。",
		leadShort: "第二章测验上次 60 分，没有通过（通过线 75 分）。",
		legend: [
			{ state: "done", label: "第一章 · 已通过" },
			{ state: "current", label: "第二章 · 测验未通过" },
			{ state: "future", label: "第三、四章 · 未开始" },
		],
		primary: { label: "重做第二章测验", to: `${forest}?chapter_id=2%2F%3F` },
		secondary: {
			label: "查看第二章测验批改",
			to: `${forest}?chapter_id=2%2F%3F&review=1`,
		},
		figures: [
			{ key: "latest", label: "第二章上次得分", value: 60, unit: "分" },
			{ key: "chapters", value: 1 },
			{ key: "passing", value: 75 },
		],
	});
});

it.each([
	"2.8",
	"3.1",
])("本章内容全部生成且阅读位置为 %s 时进入测验", (rememberedSectionId) => {
	const result = focus({ rememberedSectionId });
	expect(result).toMatchObject({
		kind: "quiz",
		say: ["做第二章", "测验"],
		lead: "第一章测验最高 83 分，已通过。第二章「计算模型」8 节内容都已生成，可以做章节测验。",
		primary: { label: "做第二章测验", to: `${forest}?chapter_id=2` },
	});
	expect(result.figures[2]).toMatchObject(
		rememberedSectionId === "2.8"
			? { key: "reading", value: 8 }
			: { key: "attempts", value: 6 },
	);
});

it("恢复本机阅读位置，合并未开始章节，保留两门并行课程", () => {
	const progress = fixture();
	const rememberedSectionId = "2.3/?";
	progress.chapters[1].sections[2].id = rememberedSectionId;
	expect(
		focus({
			progress,
			rememberedSectionId,
			courses: [
				course("并行一"),
				course(courseId),
				course("锁定", "locked"),
				course("并行二"),
				course("并行三"),
			],
		}),
	).toMatchObject({
		kind: "continue",
		say: ["继续读", "2.3"],
		chapterId: "2",
		lead: "第一章测验最高 83 分，已通过。第二章「计算模型」读到 2.3 小节 3。",
		primary: { label: "继续读 2.3", to: `${leaf}?section_id=2.3%2F%3F` },
		figures: [
			{ key: "best" },
			{ key: "chapters" },
			{
				key: "reading",
				label: "第二章上次读到",
				value: 3,
				text: "2.3",
				unit: "",
			},
		],
		ringsTitle: "计算理论：第一章已通过，第二章读到 2.3，第三、四章未开始",
		legend: [
			{ state: "done", label: "第一章 · 已通过" },
			{ state: "current", label: "第二章 · 读到 2.3" },
			{ state: "future", label: "第三、四章 · 未开始" },
		],
		parallel: [
			{ id: "并行一", title: "并行一" },
			{ id: "并行二", title: "并行二" },
		],
	});
});

it.each([
	null,
	"1.8",
	"9.9",
])("阅读记录为 %s 时显示本章入口", (rememberedSectionId) => {
	const progress = fixture();
	progress.chapters[0].state = "locked";
	expect(focus({ rememberedSectionId, progress })).toMatchObject({
		kind: "read",
		say: ["读", "第二章"],
		lead: "第二章「计算模型」共 8 节。",
		primary: { label: "读第二章", to: leaf },
		secondary: null,
		figures: [
			{ key: "chapters", value: 0 },
			{ key: "attempts", value: 6 },
		],
	});
});

it("最后一节有记录但内容未全部生成时继续阅读", () => {
	expect(
		focus({
			progress: fixture({ sectionsReady: 7 }),
			rememberedSectionId: "2.8",
		}).kind,
	).toBe("continue");
});

it("合并已通过的章节图例", () => {
	const progress = fixture({ state: "passed" });
	progress.chapters[2].state = "available";
	expect(focus({ progress }).legend).toEqual([
		{ state: "done", label: "第一、二章 · 已通过" },
		{ state: "current", label: "第三章 · 在学" },
		{ state: "future", label: "第四章 · 未开始" },
	]);
});

it.each([
	true,
	false,
])("重测未通过时仍展示学完态和各章最高分平均，存在下一门：%s", (hasNext) => {
	const completed = course(courseId, "completed");
	const courses = hasNext
		? [completed, course("后续/课", "in_progress", [courseId])]
		: [completed, course("后续/课", "locked", [courseId])];
	expect(
		focus({
			progress: passedProgress(),
			courses,
			hasChapterReview: true,
			records: [
				{
					chapter_id: "1",
					state: "passed",
					best_score: 80,
					latest_attempt_id: "attempt",
					latest_score: 60,
					latest_passed: false,
					passing_score: 75,
					weak_section_ids: [],
				},
			],
		}),
	).toMatchObject({
		kind: "done",
		tone: "gold",
		say: ["4 章", "全部通过"],
		chapterId: null,
		eyebrow: { status: "已学完" },
		lead: `4 章均已通过，各章最高分平均 82 分。${hasNext ? "下一门：后续/课。" : ""}`,
		primary: hasNext
			? { label: "开始学后续/课", to: "/leaf/%E5%90%8E%E7%BB%AD%2F%E8%AF%BE" }
			: { label: "查看学习路径", to: "/branch" },
		secondary: { label: "查看 4 章成绩", to: "#chapter-review" },
		figures: [
			{ key: "chapters", value: 4 },
			{ key: "avg", value: 82 },
			{ key: "courses", value: 1, unit: `/ ${courses.length} 门课` },
		],
		ringsTitle: "计算理论：4 章全部通过",
		legend: [{ state: "done", label: "4 章已通过 · 各章最高分平均 82 分" }],
	});
});

it("优先采用总览标为在学的指定下一门课程", () => {
	expect(
		focus({
			progress: passedProgress(),
			courses: [
				course(courseId, "completed"),
				course("other", "in_progress"),
				{ ...course("next", "in_progress"), title: "下一门" },
			],
			nextCourse: { id: "next", title: "下一门" },
		}).primary,
	).toEqual({ label: "开始学下一门", to: "/leaf/next" });
});

it("下一门按总览在学状态选择，不从先修关系推断解锁", () => {
	const courses = [
		course("已学完", "completed"),
		course("锁定", "locked", [courseId, "已学完"]),
		course("缺少先修", "in_progress", ["missing"]),
		course("在学", "in_progress", [courseId]),
		course("另一门"),
	];
	expect(nextCourseAfter(courses, courseId)).toEqual({
		id: "缺少先修",
		title: "缺少先修",
	});
	expect(
		nextCourseAfter(courses.slice(0, 2), courseId, {
			id: "锁定",
			title: "锁定",
		}),
	).toBeNull();
	expect(
		nextCourseAfter(
			[course(courseId), course("等待", "locked", ["missing"])],
			courseId,
		),
	).toBeNull();
});

describe("课程选择", () => {
	it.each([
		[fixture(), false, "other", "current"],
		[null, true, "other", "current"],
		[null, false, "other", "check-focus"],
		[null, false, courseId, "current"],
		[null, false, null, "current"],
	] as const)("根据章节和本机记录挑选聚焦课程 %#", (currentProgress, currentHasMemory, focusCourseId, expected) => {
		expect(
			chooseFocusCourse({
				currentId: courseId,
				currentProgress,
				currentHasMemory,
				focusCourseId,
			}),
		).toBe(expected);
	});

	it("只有非空且全部通过的课程算学完", () => {
		expect(isCourseDone(null)).toBe(false);
		expect(isCourseDone({ chapters: [], next: { kind: "done" } })).toBe(false);
		expect(isCourseDone(fixture())).toBe(false);
		expect(isCourseDone(passedProgress())).toBe(true);
	});
});

it("页面没有成绩区时学完态不给成绩链接", () => {
	expect(focus({ progress: passedProgress() }).secondary).toBeNull();
});

it("当前课生成过内容或做过测验时不回看上一门课", () => {
	const started = fixture({ sectionsReady: 1 });
	expect(
		chooseFocusCourse({
			currentId: "b",
			currentProgress: started,
			currentHasMemory: false,
			focusCourseId: "a",
		}),
	).toBe("current");
});

it("只有一章的课学完时，不说“各章”和“平均”", () => {
	const progress = passedProgress();
	const result = focus({
		progress: { ...progress, chapters: progress.chapters.slice(0, 1) },
		courses: [course(courseId, "completed")],
		hasChapterReview: true,
	});
	expect(result.say).toEqual(["这门课", "已学完"]);
	expect(result.lead).toBe("这门课的测验已通过，最高 80 分。");
	expect(result.secondary?.label).toBe("查看测验成绩");
	expect(result.legend).toEqual([
		{ state: "done", label: "1 章已通过 · 最高 80 分" },
	]);
});
