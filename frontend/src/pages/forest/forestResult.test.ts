import { describe, expect, it } from "vitest";
import {
	type CanopyOverview,
	type ChapterWeaknessData,
	DEFAULT_PASSING_SCORE,
} from "../../types/forest";
import {
	type ForestNextStepInput,
	type ForestQuestionResult,
	forestNextStep,
	formatClock,
	gradingSummary,
	isChapterBest,
	knownWeaknessNames,
	nextCourseTitleOf,
	orderResults,
	parseQuestionResults,
	passingScoreOf,
	pointsShort,
	worstQuestion,
} from "./forestResult";

function result(
	questionId: string,
	score = 0,
	maxScore = 0,
): ForestQuestionResult {
	return { questionId, score, maxScore, feedback: "", correct: null };
}

function weakness(
	knowledge_point_name: string,
	severity: number,
	section_id: string | null = null,
	section_title: string | null = null,
): ChapterWeaknessData {
	return {
		knowledge_point_id: knowledge_point_name,
		knowledge_point_name,
		severity,
		section_id,
		section_title,
	};
}

const stepInput: ForestNextStepInput = {
	passed: true,
	courseNodeId: "课程/A",
	chapterId: "章 1",
	chapterTitle: "变量",
	courseTitle: "编程",
	nextChapterId: null,
	nextChapter: null,
	nextCourseId: null,
	nextCourseTitle: null,
	weaknesses: [],
};

describe("解析评分数据", () => {
	it("保留原顺序并规范分数、反馈和正误", () => {
		const question_results = [
			{
				question_id: "b",
				score: 12,
				max_score: 10,
				feedback: " 正确 ",
				correct: true,
			},
			{
				question_id: "a",
				score: -1,
				max_score: 5,
				feedback: 3,
				correct: false,
			},
			{ question_id: "c", score: Number.NaN, max_score: 5, correct: "true" },
			{ question_id: "d", score: 2, max_score: Number.POSITIVE_INFINITY },
			{ question_id: "e", score: "2", max_score: -4 },
			{ question_id: "f" },
			{ question_id: "g", score: 2.5, max_score: 5 },
			{ question_id: "h", score: 2, max_score: "5" },
		];
		// c、d、e、f、h 的得分或满分不明，丢掉，不当 0 分参与排序。
		expect(parseQuestionResults({ question_results })).toEqual([
			{ ...result("b", 10, 10), feedback: "正确", correct: true },
			{ ...result("a", 0, 5), correct: false },
			result("g", 2.5, 5),
		]);
	});

	it("忽略缺少有效题目 ID 的项", () => {
		expect(
			parseQuestionResults({
				question_results: [
					null,
					false,
					1,
					"a",
					[],
					{},
					{ score: 2 },
					{ question_id: 7 },
					{ question_id: "" },
					{ question_id: " " },
					{ question_id: "valid", score: 0, max_score: 0 },
				],
			}),
		).toEqual([result("valid")]);
	});

	it("空评分和非数组的逐题结果返回空列表", () => {
		for (const grading of [null, undefined, {}, { question_results: {} }]) {
			expect(parseQuestionResults(grading)).toEqual([]);
		}
	});

	it("提取并修剪总评，忽略空白和非字符串", () => {
		expect(gradingSummary({ summary: "  已通过。\n" })).toBe("已通过。");
		for (const grading of [
			null,
			undefined,
			{},
			{ summary: 1 },
			{ summary: " \n " },
		]) {
			expect(gradingSummary(grading)).toBe("");
		}
	});
});

describe("排列题目和定位失分", () => {
	it("沿用原题号，未匹配的结果保持原序并接在最后", () => {
		const results = [result("b"), result("x"), result("a"), result("y")];
		expect(orderResults(results, ["a", "缺少结果", "b"])).toEqual([
			{ ...result("a"), index: 1 },
			{ ...result("b"), index: 3 },
			{ ...result("x"), index: 4 },
			{ ...result("y"), index: 5 },
		]);
		expect(results.map((item) => item.questionId)).toEqual([
			"b",
			"x",
			"a",
			"y",
		]);
		expect(orderResults([result("a")], [])).toEqual([
			{ ...result("a"), index: 1 },
		]);
		expect(orderResults([], ["a"])).toEqual([]);
	});

	it("选择失分最多的一题，并列时按题号取较小者", () => {
		const first = { ...result("a", 2, 6), index: 1 };
		const second = { ...result("b", 6, 10), index: 2 };
		const third = { ...result("c", 0, 2), index: 3 };
		expect(worstQuestion([third, second, first])).toBe(first);
	});

	it("没有失分或没有题目时返回空值", () => {
		expect(worstQuestion([{ ...result("a", 5, 5), index: 1 }])).toBeNull();
		expect(worstQuestion([])).toBeNull();
	});

	it("得分不明的残缺项不会被当成失分最多", () => {
		const parsed = parseQuestionResults({
			question_results: [
				{ question_id: "broken", max_score: 40 },
				{ question_id: "real", score: 10, max_score: 30 },
			],
		});
		expect(worstQuestion(orderResults(parsed, ["broken", "real"]))).toEqual({
			...result("real", 10, 30),
			index: 2,
		});
	});
});

describe("推导通过分数、作答时间和最高分", () => {
	it("通过线上的分数仍差一分，差值最低为零", () => {
		expect(pointsShort(68, 70)).toBe(3);
		expect(pointsShort(70, 70)).toBe(1);
		expect(pointsShort(70.5, 70)).toBe(0);
		expect(pointsShort(69.5, 70)).toBe(1);
		expect(pointsShort(71, 70)).toBe(0);
		expect(pointsShort(90, 70)).toBe(0);
	});

	it("保留有限非负通过线，其余使用默认值", () => {
		expect(passingScoreOf(80.5)).toBe(80.5);
		expect(passingScoreOf(0)).toBe(0);
		for (const value of [
			null,
			undefined,
			-1,
			Number.NaN,
			Number.POSITIVE_INFINITY,
		]) {
			expect(passingScoreOf(value)).toBe(DEFAULT_PASSING_SCORE);
		}
	});

	it("按本地时区显示两位小时和分钟", () => {
		expect(formatClock(new Date(2025, 0, 2, 3, 4).toISOString())).toBe("03:04");
		expect(formatClock(new Date(2025, 0, 2, 23, 59).toISOString())).toBe(
			"23:59",
		);
		// 后端读回的作答时间不带时区，按 UTC 解释，和带 Z 的同一时刻显示一致。
		const utc = "2025-01-02T03:04:00";
		expect(formatClock(utc)).toBe(formatClock(`${utc}Z`));
		expect(formatClock("2025-01-02T03:04:00+00:00")).toBe(
			formatClock(`${utc}Z`),
		);
		for (const value of [null, undefined, "", "无效日期"]) {
			expect(formatClock(value)).toBe("");
		}
	});

	it("追平或超过已知最高分时返回真", () => {
		expect(isChapterBest(82, 80)).toBe(true);
		expect(isChapterBest(80, 80)).toBe(true);
		expect(isChapterBest(0, 0)).toBe(true);
		expect(isChapterBest(79, 80)).toBe(false);
		expect(isChapterBest(100, null)).toBe(false);
		expect(isChapterBest(100, undefined)).toBe(false);
	});
});

describe("推导下一步", () => {
	it("优先前往下一章，显示小节数并编码路径参数", () => {
		expect(
			forestNextStep({
				...stepInput,
				nextChapterId: "章?2",
				nextChapter: { section_id: "章?2", title: "循环", section_count: 2 },
				nextCourseId: "进阶",
			}),
		).toEqual({
			kind: "next-chapter",
			say: "开始循环",
			detail: "本章共 2 节",
			actionLabel: "开始下一章",
			actionTo: "/leaf/%E8%AF%BE%E7%A8%8B%2FA?section_id=%E7%AB%A0%3F2",
		});
	});

	it("没有章节摘要时使用默认文案，小节数非正时只显示标题", () => {
		expect(forestNextStep({ ...stepInput, nextChapterId: "2" })).toMatchObject({
			kind: "next-chapter",
			say: "开始下一章",
			detail: "",
		});
		for (const section_count of [0, -1]) {
			expect(
				forestNextStep({
					...stepInput,
					nextChapterId: "2",
					nextChapter: { section_id: "2", title: "循环", section_count },
				}),
			).toMatchObject({ say: "开始循环", detail: "" });
		}
	});

	it("没有下一章时前往下一门课，课程 ID 会编码", () => {
		const input = { ...stepInput, nextCourseId: "进阶/#" };
		expect(forestNextStep({ ...input, nextCourseTitle: "进阶编程" })).toEqual({
			kind: "next-course",
			say: "开始下一门课：进阶编程",
			detail: "",
			actionLabel: "开始下一门课",
			actionTo: "/leaf/%E8%BF%9B%E9%98%B6%2F%23",
		});
		expect(forestNextStep(input).say).toBe("开始下一门课");
	});

	it("没有后续章节或课程时显示通过文案", () => {
		expect(forestNextStep(stepInput)).toEqual({
			kind: "course-done",
			say: "编程章节测验已全部通过",
			detail: "",
			actionLabel: "查看成森进度",
			actionTo: "/canopy",
		});
		expect(forestNextStep({ ...stepInput, courseTitle: "" }).say).toBe(
			"本课程章节测验已全部通过",
		);
	});

	it("小节号是 1.2 这类编号时写在标题前，标题已带编号不重复", () => {
		const base = { ...stepInput, passed: false };
		const say = (section_id: string, section_title: string | null) =>
			forestNextStep({
				...base,
				weaknesses: [weakness("换底", 3, section_id, section_title)],
			}).say;
		expect(say("1.2", "指数与对数")).toBe("复习 1.2 指数与对数");
		expect(say("1.2", "1.2 指数与对数")).toBe("复习 1.2 指数与对数");
		expect(say("1.2", null)).toBe("复习 1.2 换底");
		expect(say("sec-a", "指数与对数")).toBe("复习 指数与对数");
	});

	it("未通过时按严重程度选小节，并列保留原序", () => {
		const weaknesses = [
			weakness("赋值", 1, "赋值", "赋值小节"),
			weakness("数据类型", 9),
			weakness("作用域", 5, "范围&1", "变量作用域"),
			weakness("声明", 5, "声明"),
		];
		const original = [...weaknesses];
		const input = {
			...stepInput,
			passed: false,
			nextChapterId: "2",
			weaknesses,
		};
		expect(forestNextStep(input)).toEqual({
			kind: "review-section",
			say: "复习 变量作用域",
			detail: "",
			actionLabel: "去复习",
			actionTo:
				"/leaf/%E8%AF%BE%E7%A8%8B%2FA?section_id=%E8%8C%83%E5%9B%B4%261",
		});
		expect(weaknesses).toEqual(original);
		expect(
			forestNextStep({
				...input,
				weaknesses: [weakness("作用域", 5, "范围", "")],
			}).say,
		).toBe("复习 作用域");
	});

	it("没有小节时取最严重的具名知识点并跳到本章", () => {
		expect(
			forestNextStep({
				...stepInput,
				passed: false,
				weaknesses: [
					weakness("赋值", 1),
					weakness(" ", 10),
					weakness("声明", 5, ""),
				],
			}),
		).toEqual({
			kind: "review-point",
			say: "复习 声明",
			detail: "",
			actionLabel: "去复习",
			actionTo: "/leaf/%E8%AF%BE%E7%A8%8B%2FA?section_id=%E7%AB%A0%201",
		});
	});

	it("没有可定位的薄弱项时复习本章", () => {
		const input = { ...stepInput, passed: false };
		expect(forestNextStep({ ...input, weaknesses: [weakness("", 1)] })).toEqual(
			{
				kind: "review-chapter",
				say: "复习变量",
				detail: "",
				actionLabel: "去复习",
				actionTo: "/leaf/%E8%AF%BE%E7%A8%8B%2FA?section_id=%E7%AB%A0%201",
			},
		);
		expect(forestNextStep({ ...input, chapterTitle: "" }).say).toBe("复习本章");
	});
});

describe("提取知识点和课程名称", () => {
	it("按严重程度去重并跳过空白知识点，并列保留原序", () => {
		const weaknesses = [
			weakness("赋值", 1),
			weakness("声明", 3),
			weakness(" ", 9),
			weakness("作用域", 3),
			weakness(" 赋值 ", 5),
			weakness("", 8),
		];
		expect(knownWeaknessNames(weaknesses)).toEqual(["赋值", "声明", "作用域"]);
		expect(knownWeaknessNames([])).toEqual([]);
	});

	it("按课程 ID 匹配标题，缺少概览、ID 或课程时返回空值", () => {
		const course = {
			id: "a",
			title: "编程",
			grade: "",
			status: "",
			description: "",
		};
		const overview: CanopyOverview = {
			courses: [course, { ...course, id: "b", title: "进阶编程" }],
			growth_stage: 0,
			completed_count: 0,
			active_rate: 0,
			avg_score: 0,
			quiz_attempts: 0,
		};
		expect(nextCourseTitleOf(overview, "b")).toBe("进阶编程");
		expect(nextCourseTitleOf(overview, "missing")).toBeNull();
		expect(nextCourseTitleOf(overview, null)).toBeNull();
		expect(nextCourseTitleOf({ ...overview, courses: [] }, "a")).toBeNull();
		expect(nextCourseTitleOf(null, "a")).toBeNull();
		expect(nextCourseTitleOf(undefined, "a")).toBeNull();
	});
});
