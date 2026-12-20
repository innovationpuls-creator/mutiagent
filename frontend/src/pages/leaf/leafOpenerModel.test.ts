import { describe, expect, it } from "vitest";
import type {
	LeafChapterProgress,
	LeafComposedSection,
	LeafCourseResponse,
	LeafSection,
} from "../../types/leaf";
import {
	buildLeafLocator,
	buildLeafNext,
	buildLeafOpener,
	chapterQuizState,
	extractDisplayFormula,
	extractFirstParagraph,
	leafLead,
	leafSectionMarkdown,
	leafTitleText,
	leafTitleTier,
	removeParagraph,
} from "./leafOpenerModel";

function section(
	section_id: string,
	parent_section_id: string | null,
	order_index: number,
	title = section_id,
): LeafSection {
	return {
		section_id,
		parent_section_id,
		depth: parent_section_id ? 2 : 1,
		title,
		order_index,
		description: "",
		key_knowledge_points: [],
		source_textbook_id: "",
		source_textbook_title: "",
		source_section_ids: [],
		source_section_titles: [],
		source_content_chars: 0,
	};
}

function composedFor(item: LeafSection, markdown = ""): LeafComposedSection {
	return {
		section_id: item.section_id,
		parent_section_id: item.parent_section_id,
		title: item.title,
		markdown,
		blocks: [],
		generated_at: "",
	};
}

const firstChapter = section("1", null, 1, "第一章：指数与对数");
const secondChapter = section("2", null, 2, "对数函数");
const thirdChapter = section("3", null, 3, "应用");
const first = section("1.1", "1", 1, "指数");
const middle = section("1.2", "1", 2, "指数与对数运算");
const last = {
	...section("1.3", "1", 3, "对数"),
	description: "  对数的定义。  ",
};
const secondFirst = section("2.1", "2", 1, "函数的定义");
const secondLast = section("2.2", "2", 2, "函数图像");

function response(
	overrides: Partial<LeafCourseResponse> = {},
): LeafCourseResponse {
	return {
		access_state: "available",
		course: {
			course_node_id: "course",
			grade_id: "",
			course_or_chapter_theme: "",
			course_goal: "",
			status: "current",
			has_outline: true,
		},
		outline: null,
		sections: [
			secondLast,
			secondChapter,
			last,
			firstChapter,
			middle,
			secondFirst,
			first,
		],
		section_composed_markdowns: {},
		section_resource_errors: {},
		section_progress: {},
		generation_status: null,
		can_generate: false,
		first_generatable_chapter_id: null,
		locked_reason: null,
		...overrides,
	};
}

function progress(
	chapter_id: string,
	state: LeafChapterProgress["state"],
	overrides: Partial<LeafChapterProgress> = {},
): LeafChapterProgress {
	return {
		chapter_id,
		state,
		best_score: state === "passed" ? 91 : 0,
		latest_attempt_id: null,
		latest_score: null,
		latest_passed: null,
		passing_score: 70,
		weak_section_ids: [],
		...overrides,
	};
}

describe("首屏标题与简介", () => {
	it("按显示宽度分档，八个全宽字仍用大标题", () => {
		expect(leafTitleTier("指数与对数")).toBe("display");
		expect(leafTitleTier("指数与对数的运算")).toBe("display");
		expect(leafTitleTier("指数与对数的运算！")).toBe("head");
		expect(leafTitleTier("指数与对数的运算及其实际应用")).toBe("head");
	});

	it("把半角字符按半宽计算，兼顾中日韩和全角标点", () => {
		expect(leafTitleTier("指数与对数及函数")).toBe("display");
		expect(leafTitleTier("指数与对数及函 A")).toBe("display");
		expect(leafTitleTier("指数与对数及函 A1")).toBe("head");
		expect(leafTitleTier("指数と対数한글。")).toBe("display");
		expect(leafTitleTier("指数と対数한글。!")).toBe("head");
		expect(leafTitleTier("0123456789 ABC!?")).toBe("display");
	});

	it("分离章节编号，并为空标题提供编号", () => {
		expect(leafTitleText(firstChapter)).toBe("指数与对数");
		expect(leafTitleText({ ...firstChapter, title: "" })).toBe("第一章");
		expect(leafTitleText({ ...middle, title: "  指数与对数运算  " })).toBe(
			"指数与对数运算",
		);
		expect(leafTitleText({ ...middle, title: " nOnE " })).toBe("1.2");
	});

	it("过滤占位简介并保留有效简介原文", () => {
		for (const description of [
			" ",
			" NoNe ",
			"NULL",
			"本节内容等待课程 Agent 补充。",
			"本节等待课程Agent补充",
		]) {
			expect(leafLead({ ...middle, description })).toBeNull();
		}
		const quoted = "若页面显示“本节内容等待课程 Agent 补充。”，先做预习题。";
		expect(leafLead({ ...middle, description: quoted })).toBe(quoted);
		expect(leafLead({ ...middle, description: "  原文  中间空格。  " })).toBe(
			"原文  中间空格。",
		);
	});
});

describe("正文来源", () => {
	it("有文案块时按顺序拼接，其他块不参与", () => {
		const composed = composedFor(first, "旧版正文");
		expect(leafSectionMarkdown(null)).toBe("");
		expect(leafSectionMarkdown(composed)).toBe("旧版正文");
		expect(
			leafSectionMarkdown({
				...composed,
				blocks: [
					{ type: "markdown", markdown: "段落甲" },
					{
						type: "animation",
						brief_id: "a",
						title: "动画",
						purpose: "",
						status: "available",
						html: "<p>动画</p>",
					},
					{ type: "markdown", markdown: "段落乙" },
				],
			}),
		).toBe("段落甲\n\n段落乙");
	});
});

describe("核心概念段落", () => {
	it("优先取核心概念里的自然段，跳过粗体、列表、任务列表", () => {
		const markdown = [
			"# 课文",
			"",
			"介绍文字。",
			"",
			"## 核心概念：",
			"",
			"**1. 指数运算法则（教材定义）**",
			"",
			"- 定义",
			"- 第二项",
			"",
			"1) 有序项",
			"",
			"- [ ] 任务",
			"",
			"第一步：观察指数。",
			"比较底数。",
			"",
			"## 例题",
			"",
			"例题正文。",
		].join("\n");
		expect(extractFirstParagraph(markdown)).toBe(
			"第一步：观察指数。比较底数。",
		);
	});

	it("核心概念缺失或没有自然段时，回到全文取第一个自然段", () => {
		expect(
			extractFirstParagraph(
				"# 标题\n\n## 学习目标\n\n掌握指数。\n\n理解底数。",
			),
		).toBe("掌握指数。");
		expect(
			extractFirstParagraph(
				"介绍文字。\n\n## 核心概念\n\n- 定义\n\n## 例题\n\n例题正文。",
			),
		).toBe("介绍文字。");
	});
});

describe("自然段的边界与换行", () => {
	it("跳过代码围栏、公式、注释和其他非自然段", () => {
		const markdown = [
			"~~~~md",
			"## 核心概念",
			"",
			"围栏内的文字。",
			"~~~",
			"",
			"仍在围栏内。",
			"~~~~",
			"",
			"<!--",
			"",
			"注释里的文字。",
			"-->",
			"",
			"$$",
			"",
			"公式里的文字。",
			"$$",
			"",
			"| 表头 |",
			"",
			"> 引用",
			"",
			"<div>标签</div>",
			"",
			"![图示](chart.png)",
			"",
			"真实正文。",
		].join("\n");
		expect(extractFirstParagraph(markdown)).toBe("真实正文。");
		expect(extractFirstParagraph("```text\n\n只有围栏代码。")).toBeNull();
	});

	it("中文换行直接拼接，英文和数字交界补空格", () => {
		expect(
			extractFirstParagraph(
				"中文首行\n 中文次行\n An example\n starts at 2\n 3 次。",
			),
		).toBe("中文首行中文次行An example starts at 2 3 次。");
	});
});

describe("展示公式提取", () => {
	it("按顺序提取首个完整展示公式并保留中间换行", () => {
		const markdown = "行内 $k$\n\n$$\na^2 + b^2\n= c^2\n$$\n\n$$ x=1 $$";
		expect(extractDisplayFormula(markdown)).toBe("a^2 + b^2\n= c^2");
		expect(extractDisplayFormula("$$ x=1 $$")).toBe("x=1");
	});

	it("忽略两种代码围栏里的公式，行内公式和未闭合公式也不算", () => {
		const fenced = "```math\n$$ ignored $$\n```\n\n~~~\n$$ ignored too $$\n~~~";
		expect(extractDisplayFormula(fenced)).toBeNull();
		expect(extractDisplayFormula(`${fenced}\n\n$$ x=1 $$`)).toBe("x=1");
		expect(extractDisplayFormula("只有行内 $x=1$。")).toBeNull();
		expect(extractDisplayFormula("$$\nx=1")).toBeNull();
	});
});

describe("正文段落删除", () => {
	it("核心概念标题紧邻正文时，提取和删除都保留标题边界", () => {
		const markdown = "导读。\n\n## 核心概念\n核心正文。\n## 例题\n";
		expect(extractFirstParagraph(markdown)).toBe("核心正文。");
		expect(removeParagraph(markdown, "核心正文。")).toBe(
			"导读。\n\n## 核心概念\n\n## 例题\n",
		);
	});

	it("按相同规则删除首个匹配段落，并合并删除位置的空行", () => {
		const markdown =
			"# 课文\r\n\r\n \r\nHello\r\nworld\r\n\r\n\r\nHello world\r\n";
		expect(removeParagraph(markdown, "Hello world")).toBe(
			"# 课文\r\n\r\nHello world\r\n",
		);
		expect(removeParagraph("删除我\n\n留下我", "删除我")).toBe("留下我");
		expect(removeParagraph("删除我", "删除我")).toBe("");
	});

	it("找不到自然段时原样返回 Markdown", () => {
		const markdown = "```md\n\n保留代码\n\n```\n\n- 保留列表\n\n";
		expect(removeParagraph(markdown, "保留代码")).toBe(markdown);
		expect(removeParagraph(markdown, "别处的正文")).toBe(markdown);
	});
});

describe("首屏模型", () => {
	it("组装首屏数据，要点去空白、去重、去标题，保留前三条", () => {
		const item = {
			...middle,
			key_knowledge_points: [
				" ",
				" 指数与对数运算 ",
				"底数",
				" 底数 ",
				"指数 ",
				" 真数",
				"换底公式",
			],
		};
		expect(
			buildLeafOpener(item, composedFor(item, "概念正文。\n\n$$ x=1 $$")),
		).toEqual({
			heading: "1.2 指数与对数运算",
			number: "1.2",
			title: "指数与对数运算",
			titleTier: "display",
			lead: null,
			firstParagraph: "概念正文。",
			formula: "x=1",
			keyPoints: ["底数", "指数", "真数"],
		});
		expect(buildLeafOpener(firstChapter, null).number).toBeNull();
	});
});

describe("本章小节定位", () => {
	it("按顺序计算位置与相邻小节，当前刻度优先于就绪", () => {
		const course = response({
			section_composed_markdowns: { "1.2": composedFor(middle) },
			section_progress: {
				"1.1": {
					markdown: null,
					video: null,
					animation: null,
					compose: "completed",
				},
			},
		});
		expect(buildLeafLocator(course, middle)).toEqual({
			chapterId: "1",
			chapterLabel: "第一章",
			index: 2,
			total: 3,
			ticks: [
				{ sectionId: "1.1", label: "1.1", title: "指数", state: "ready" },
				{
					sectionId: "1.2",
					label: "1.2",
					title: "指数与对数运算",
					state: "current",
				},
				{ sectionId: "1.3", label: "1.3", title: "对数", state: "empty" },
			],
			previous: first,
			next: last,
		});
		expect(buildLeafLocator(course, first)?.ticks[1].state).toBe("ready");
		expect(buildLeafLocator(course, first)?.previous).toBeNull();
		expect(buildLeafLocator(course, last)?.next).toBeNull();
	});

	it("章及不在目录里的小节没有定位", () => {
		expect(buildLeafLocator(response(), firstChapter)).toBeNull();
		expect(buildLeafLocator(response(), section("1.4", "1", 4))).toBeNull();
	});
});

describe("章节测验状态", () => {
	it("缺省视为未解锁，取顺序最早的未通过前置章", () => {
		expect(chapterQuizState(response(), "1")).toEqual({
			kind: "locked",
			chapterId: "1",
			chapterLabel: "第一章",
			blockingChapterLabel: null,
		});
		const sections = [...response().sections, thirdChapter];
		expect(chapterQuizState(response({ sections }), "3")).toMatchObject({
			kind: "locked",
			blockingChapterLabel: "第一章",
		});
		expect(
			chapterQuizState(
				response({
					sections,
					chapter_progress: [progress("1", "passed"), progress("3", "locked")],
				}),
				"3",
			),
		).toMatchObject({
			kind: "locked",
			blockingChapterLabel: "第二章",
		});
	});
});

describe("可作答与已通过的测验", () => {
	it("旧进度缺少通过分数时使用七十分", () => {
		const legacy = progress("1", "available");
		Reflect.deleteProperty(legacy, "passing_score");
		expect(
			chapterQuizState(response({ chapter_progress: [legacy] }), "1"),
		).toMatchObject({ kind: "available", passingScore: 70 });
	});

	it("可作答时保留最近分数与通过状态，已通过时返回最高分", () => {
		const course = response({
			chapter_progress: [
				progress("1", "passed"),
				progress("2", "available", {
					latest_score: 72,
					latest_passed: false,
					passing_score: 72,
				}),
			],
		});
		expect(chapterQuizState(course, "2")).toEqual({
			kind: "available",
			chapterId: "2",
			chapterLabel: "第二章",
			latestScore: 72,
			latestPassed: false,
			passingScore: 72,
		});
		expect(chapterQuizState(course, "1")).toEqual({
			kind: "passed",
			chapterId: "1",
			chapterLabel: "第一章",
			bestScore: 91,
			passingScore: 70,
		});
	});
});

describe("页尾下一步", () => {
	it("有下一节时优先继续读，保留未就绪状态和两条有序次要链接", () => {
		const chapter_progress = [progress("1", "available")];
		expect(buildLeafNext(response({ chapter_progress }), middle)).toEqual({
			eyebrow: "下一节 · 1.3",
			say: "继续读 1.3 对数",
			lead: "对数的定义。",
			nextReady: false,
			primary: {
				label: "继续读 1.3",
				action: { kind: "read", sectionId: "1.3" },
			},
			secondary: [
				{ label: "做第一章测验", action: { kind: "quiz", chapterId: "1" } },
				{
					label: "上一节 1.1 指数",
					action: { kind: "read", sectionId: "1.1" },
				},
			],
		});
		const ready = response({
			section_composed_markdowns: { "1.3": composedFor(last) },
		});
		expect(buildLeafNext(ready, middle).nextReady).toBe(true);
	});
});

describe("末节可做测验", () => {
	it("末节可做测验时引导首次作答，次要链接只有上一节", () => {
		const course = response({ chapter_progress: [progress("1", "available")] });
		expect(buildLeafNext(course, last)).toEqual({
			eyebrow: "本章最后一节",
			say: "做第一章测验",
			lead: "通过后解锁第二章",
			nextReady: null,
			primary: {
				label: "做第一章测验",
				action: { kind: "quiz", chapterId: "1" },
			},
			secondary: [
				{
					label: "上一节 1.2 指数与对数运算",
					action: { kind: "read", sectionId: "1.2" },
				},
			],
		});
	});

	it("上次未通过时显示最近分数和严格高于的门槛", () => {
		const chapter_progress = [
			progress("1", "available", {
				latest_score: 65,
				latest_passed: false,
				passing_score: 65,
			}),
		];
		expect(buildLeafNext(response({ chapter_progress }), last).lead).toBe(
			"最近一次 65 分，高于 65 分算通过",
		);
	});

	it("最后一章首次作答前显示课程完成提示", () => {
		const chapter_progress = [
			progress("1", "passed"),
			progress("2", "available"),
		];
		expect(
			buildLeafNext(response({ chapter_progress }), secondLast),
		).toMatchObject({
			say: "做第二章测验",
			lead: "通过后这门课完成",
			primary: { action: { kind: "quiz", chapterId: "2" } },
		});
	});
});

describe("通过后继续读", () => {
	it("已通过时去下一章的第一节，并依序保留重做测验与上一节", () => {
		const chapter_progress = [progress("1", "passed")];
		expect(buildLeafNext(response({ chapter_progress }), last)).toMatchObject({
			say: "第一章已完成",
			lead: "第一章测验最高 91 分，已通过",
			primary: {
				label: "读第二章 2.1",
				action: { kind: "read", sectionId: "2.1" },
			},
			secondary: [
				{ label: "重做第一章测验", action: { kind: "quiz", chapterId: "1" } },
				{
					label: "上一节 1.2 指数与对数运算",
					action: { kind: "read", sectionId: "1.2" },
				},
			],
		});
	});

	it("下一章没有小节时直接读章", () => {
		const course = response({
			sections: [secondChapter, last, firstChapter],
			chapter_progress: [progress("1", "passed")],
		});
		expect(buildLeafNext(course, last).primary).toEqual({
			label: "读第二章",
			action: { kind: "read", sectionId: "2" },
		});
	});
});

describe("通过后查看成森", () => {
	it("全部章都通过时去成森，即使还有下一章", () => {
		const chapter_progress = [progress("2", "passed"), progress("1", "passed")];
		expect(buildLeafNext(response({ chapter_progress }), last)).toMatchObject({
			say: "这门课的章节测验都已通过",
			lead: "第一章测验最高 91 分，已通过",
			primary: { label: "去成森查看", action: { kind: "canopy" } },
		});
	});

	it("本章已通过且无下一章、但仍有章未通过时去成森", () => {
		const chapter_progress = [progress("2", "passed")];
		expect(
			buildLeafNext(response({ chapter_progress }), secondLast),
		).toMatchObject({
			say: "第二章已完成",
			primary: { label: "去成森查看", action: { kind: "canopy" } },
		});
	});
});

describe("末节测验未解锁", () => {
	it("未解锁时提示前置测验，无前置章时省略说明", () => {
		expect(buildLeafNext(response(), secondLast)).toEqual({
			eyebrow: "本章最后一节",
			say: "第二章测验未解锁",
			lead: "先通过第一章测验",
			nextReady: null,
			primary: null,
			secondary: [
				{
					label: "上一节 2.1 函数的定义",
					action: { kind: "read", sectionId: "2.1" },
				},
			],
		});
		expect(buildLeafNext(response(), last).lead).toBeNull();
	});
});
