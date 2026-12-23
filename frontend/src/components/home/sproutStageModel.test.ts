import { expect, it } from "vitest";
import { STAGE_COUNT } from "../../pages/canopy/canopyLayout";
import type { CanopyCourseNode, CanopyOverview } from "../../types/canopy";
import type { CourseNode } from "../../types/chat";
import type { LeafChapterProgress, LeafCourseResponse } from "../../types/leaf";
import type { ProfileDashboardData, TodayLearning } from "../../types/profile";
import {
	buildSproutFoot,
	buildSproutQuiet,
	buildSproutStage,
	type SproutAction,
	type SproutNodeMark,
	type SproutStage,
	type SproutStageInput,
	toSproutCourse,
} from "./sproutStageModel";

const courseId = "math/1 ?";
const leafUrl = "/leaf/math%2F1%20%3F";
const forestUrl = "/forest/math%2F1%20%3F";
const longTitle = "对数换底公式的推导及其应用";
const timeArrangement = {
	semester_scope: "上学期",
	duration: "",
	pace_reason: "",
} as const;

function courseNode(
	id: string,
	name: string,
	prerequisites: string[] = [],
): CourseNode {
	return {
		course_node_id: id,
		course_or_chapter_theme: name,
		grade_id: "year_1",
		time_arrangement: timeArrangement,
		course_goal: "",
		prerequisite_node_ids: prerequisites,
		chapter_nodes: [],
		core_knowledge_points: [],
		key_points: [],
		difficult_points: [],
		learning_sequence: [],
		knowledge_relations: [],
		downstream_resource_direction_ids: [],
		acceptance_criteria: [],
	};
}

const earlier = courseNode("intro", "数学导论");
const current = courseNode(courseId, " 高等数学 ");
const following = courseNode("next/2", " 线性代数 ", ["intro", courseId]);
const currentLearningCourse = {
	...current,
	current_focus: "",
	progress_state: "in_progress",
	next_action: "",
} as const;

function dashboard(
	learning: Partial<TodayLearning> = {},
): ProfileDashboardData {
	return {
		hasCompleteProfile: true,
		profile: {
			currentGrade: " 大一 ",
			major: " 软件工程 ",
			shortTermGoal: " 学好数学 ",
			learningStage: "",
			hasClearGoal: "",
			learningMethodPreference: "",
			learningPacePreference: "",
			contentPreference: [],
			needGuidance: "",
			knowledgeFoundation: "",
			strengths: "",
			weaknesses: "",
			experience: "",
			longTermGoal: "",
			weeklyAvailableTime: "",
			constraints: "",
		},
		profileCompleteness: 100,
		profileSummaryText: "",
		todayLearning: {
			title: "",
			description: "",
			source: "",
			currentLearningCourse,
			currentCourseDetail: current,
			currentCourseOutline: null,
			gradeCourses: [earlier, current, following],
			followingCourses: [following],
			...learning,
		},
	};
}

function section(id: string, title: string) {
	return {
		section_id: id,
		title,
		parent_section_id: id.includes(".") ? id.split(".")[0] : null,
	};
}

function record(
	id: string,
	overrides: Partial<LeafChapterProgress> = {},
): LeafChapterProgress {
	return {
		chapter_id: id,
		state: "available",
		best_score: 0,
		latest_attempt_id: null,
		latest_score: null,
		latest_passed: null,
		passing_score: 70,
		weak_section_ids: [],
		...overrides,
	};
}

function leaf(
	ready: string[] = [],
	overrides: Partial<LeafCourseResponse> = {},
): LeafCourseResponse {
	const completed = {
		markdown: "completed",
		video: "completed",
		animation: "completed",
		compose: "completed",
	} as const;
	return {
		chapter_progress: [record("1")],
		access_state: "available",
		course: {
			course_node_id: courseId,
			grade_id: "year_1",
			course_or_chapter_theme: "高等数学",
			course_goal: "",
			status: "current",
			has_outline: true,
		},
		outline: {
			sections: [
				section("1", "第一章：指数与对数运算"),
				section("1.1", "指数"),
				section("1.2", longTitle),
				section("2", "第二章：函数"),
				section("2.1", "函数定义"),
			],
		},
		sections: [],
		section_composed_markdowns: {},
		section_resource_errors: {},
		section_progress: Object.fromEntries(ready.map((id) => [id, completed])),
		generation_status: null,
		can_generate: true,
		first_generatable_chapter_id: null,
		locked_reason: null,
		...overrides,
	};
}

function stage(
	response: LeafCourseResponse | null,
	input: Partial<SproutStageInput> = {},
) {
	return buildSproutStage({
		dashboard: dashboard(),
		course: response ? toSproutCourse(response) : null,
		rememberedSectionId: null,
		...input,
	});
}

function link(label: string, to: string): SproutAction {
	return { kind: "link", label, to };
}

type Node = [title: string, note: string, mark: SproutNodeMark];
type Expected = Pick<
	SproutStage,
	"kind" | "tone" | "say" | "lead" | "primary" | "secondary"
> & {
	path: [Node, Node, Node] | null;
};

// 检查完整路径，包括三个节点的位置、文案和状态。
function expectStage(actual: SproutStage, { path, ...content }: Expected) {
	expect(actual).toMatchObject(content);
	expect(actual.primary).toEqual(content.primary);
	expect(actual.secondary).toEqual(content.secondary);
	expect(actual.mood).toBe(content.tone === "gold" ? "happy" : "follow");
	const keys = ["上一步", "现在", "下一步"];
	expect(actual.path).toEqual(
		path?.map(([title, note, mark], index) => ({
			key: keys[index],
			title,
			note,
			mark,
		})) ?? null,
	);
}

const earlierNode: Node = ["数学导论", "已学完", "done"];
const laterQuiz: Node = ["第一章测验", "内容全部生成后开始", "todo"];
const laterChapter: Node = ["第二章 函数", "测验通过后解锁", "todo"];
const fullOutline = { kind: "outline", label: "查看完整大纲" } as const;

it("no-profile 优先于已有课程及测验进度", () => {
	const actual = stage(leaf(["1.1", "1.2"]), {
		dashboard: { ...dashboard(), hasCompleteProfile: undefined },
	});
	expectStage(actual, {
		kind: "no-profile",
		tone: "warm",
		say: "完善学习画像。",
		lead: "回答几个问题后生成学习路径。",
		primary: { kind: "open-ai", label: "完善学习画像" },
		secondary: null,
		path: [
			["注册账号", "已完成", "done"],
			["学习画像", "回答几个问题", "now"],
			["学习路径", "画像完成后生成", "todo"],
		],
	});
	expect(actual.courseId).toBe(courseId);
	expect(actual.eyebrow).toEqual({
		lead: "学习画像未完成",
		course: null,
		tail: null,
	});
});

it("no-course 直接生成学习路径", () => {
	const actual = stage(null, {
		dashboard: dashboard({ currentLearningCourse: null }),
	});
	expectStage(actual, {
		kind: "no-course",
		tone: "warm",
		say: "生成学习路径。",
		lead: "先出一份课程草案，你确认后生成学习路径。",
		primary: {
			kind: "start-path",
			label: "生成学习路径",
			message: "帮我生成学习路径，先给我一份课程草案",
		},
		secondary: null,
		path: [
			["学习画像", "已完成", "done"],
			["学习路径", "先确认课程草案", "now"],
			["第一门课", "路径生成后开始", "todo"],
		],
	});
	expect(actual.courseId).toBeNull();
});

it("year-done 优先于课程锁定，并显示学年课程门数", () => {
	const completed = {
		...currentLearningCourse,
		progress_state: "completed",
	} as const;
	expectStage(
		stage(leaf([], { access_state: "locked" }), {
			dashboard: dashboard({ currentLearningCourse: completed }),
		}),
		{
			kind: "year-done",
			tone: "gold",
			say: "本学年课程已完成。",
			lead: "本学年 3 门课程已全部学完。",
			primary: link("查看成长记录", "/canopy"),
			secondary: link("查看学习路径", "/branch"),
			path: null,
		},
	);
	expect(
		stage(null, {
			dashboard: dashboard({
				currentLearningCourse: completed,
				gradeCourses: [],
			}),
		}).lead,
	).toBe("本学年课程已全部学完。");
});

it("locked 使用修剪后的锁定原因，空白时使用默认原因", () => {
	expectStage(
		stage(
			leaf([], {
				access_state: "locked",
				outline: null,
				locked_reason: " 先学数学导论。 ",
			}),
		),
		{
			kind: "locked",
			tone: "warm",
			say: "当前课程未解锁。",
			lead: "先学数学导论。",
			primary: link("查看学习路径", "/branch"),
			secondary: null,
			path: null,
		},
	);
	expect(
		stage(leaf([], { access_state: "locked", locked_reason: " " })).lead,
	).toBe("先修课程完成后解锁。");
});

it("outline 适用于缺少响应或大纲", () => {
	const expected: Expected = {
		kind: "outline",
		tone: "warm",
		say: "开始学这门课。",
		lead: "进入课程后先生成课程大纲，再逐节生成讲解。",
		primary: link("开始学习", leafUrl),
		secondary: link("查看学习路径", "/branch"),
		path: [
			earlierNode,
			["课程大纲", "进入课程后生成", "now"],
			["第一章", "大纲生成后开始", "todo"],
		],
	};
	expectStage(stage(null), expected);
	expectStage(stage(leaf([], { outline: null })), expected);
	expect(
		stage(null, { dashboard: dashboard({ gradeCourses: [current] }) })
			.path?.[0],
	).toEqual({
		key: "上一步",
		title: "学习路径",
		note: "已生成",
		mark: "done",
	});
});

it("start 从本章第一节开始，忽略其他章节的记忆", () => {
	expectStage(stage(leaf(), { rememberedSectionId: "2.1" }), {
		kind: "start",
		tone: "warm",
		say: "开始学第一章。",
		lead: "第一章 指数与对数运算，共 2 节，进入后逐节生成讲解。",
		primary: link("开始学习", `${leafUrl}?section_id=1.1`),
		secondary: fullOutline,
		path: [earlierNode, ["第一章内容", "已生成 0 / 2 节", "now"], laterQuiz],
	});
});

it("continue 优先恢复本章记忆，包括尚未生成内容时", () => {
	expectStage(stage(leaf(), { rememberedSectionId: "1.2" }), {
		kind: "continue",
		tone: "warm",
		say: "继续读 1.2。",
		lead: `1.2 ${longTitle}，第一章已生成 0 / 2 节。`,
		primary: link("继续读", `${leafUrl}?section_id=1.2`),
		secondary: fullOutline,
		path: [earlierNode, ["第一章内容", "已生成 0 / 2 节", "now"], laterQuiz],
	});
	expect(stage(leaf(["1.1"]), { rememberedSectionId: "1.1" }).say).toBe(
		"继续读 1.1 指数。",
	);
	expect(stage(leaf(["1.1"]), { rememberedSectionId: "2.1" }).primary).toEqual(
		link("继续读", `${leafUrl}?section_id=1.2`),
	);
});

function generation(status: "running" | "error") {
	return {
		course_node_id: courseId,
		chapter_section_id: "1",
		status,
		message: "",
	};
}

it("generating 优先于测验，使用继续阅读的目标", () => {
	expectStage(
		stage(leaf(["1.1", "1.2"], { generation_status: generation("running") })),
		{
			kind: "generating",
			tone: "warm",
			say: "第一章生成中。",
			lead: "已生成 2 / 2 节，可以先读已生成的小节。",
			primary: link("进入课程", `${leafUrl}?section_id=1.1`),
			secondary: fullOutline,
			path: [earlierNode, ["第一章内容", "已生成 2 / 2 节", "now"], laterQuiz],
		},
	);
});

it("generate-error 指向首个未生成小节", () => {
	expectStage(
		stage(leaf(["1.1"], { generation_status: generation("error") }), {
			rememberedSectionId: "1.1",
		}),
		{
			kind: "generate-error",
			tone: "warm",
			say: "第一章生成失败。",
			lead: "已生成 1 / 2 节。进入课程后可以重新生成。",
			primary: link("重新生成", `${leafUrl}?section_id=1.2`),
			secondary: fullOutline,
			path: [earlierNode, ["第一章内容", "已生成 1 / 2 节", "now"], laterQuiz],
		},
	);
	expect(
		stage(leaf(["1.1", "1.2"], { generation_status: generation("error") }))
			.primary,
	).toEqual(link("重新生成", leafUrl));
});

it("quiz 显示题数、总分和自定义通过分数，回到记忆小节", () => {
	const actual = stage(
		leaf(["1.1", "1.2"], {
			chapter_progress: [record("1", { passing_score: 75 })],
		}),
		{
			quizSize: { questions: 4, points: 100 },
			rememberedSectionId: "1.2",
		},
	);
	expectStage(actual, {
		kind: "quiz",
		tone: "warm",
		say: "做第一章测验。",
		lead: "第一章 2 节已生成，测验共 4 题 100 分，超过 75 分通过。通过后解锁第二章。",
		primary: link("开始测验", `${forestUrl}?chapter_id=1`),
		secondary: link(`回看 1.2 ${longTitle}`, `${leafUrl}?section_id=1.2`),
		path: [
			["第一章内容", "2 / 2 节已生成", "done"],
			["第一章测验", "4 题，100 分", "now"],
			laterChapter,
		],
	});
	expect(actual.eyebrow).toEqual({
		lead: "当前课程",
		course: "高等数学",
		tail: "第一章",
	});
});

it("quiz 最后一章且题量未知时显示通过条件", () => {
	const response = leaf(["2.1"], {
		chapter_progress: [
			record("1", { state: "passed", best_score: 94 }),
			record("2"),
		],
	});
	expectStage(stage(response, { rememberedSectionId: "1.1", quizSize: null }), {
		kind: "quiz",
		tone: "warm",
		say: "做第二章测验。",
		lead: "第二章 1 节已生成，测验超过 70 分通过。通过后这门课学完。",
		primary: link("开始测验", `${forestUrl}?chapter_id=2`),
		secondary: link("回看第二章", `${leafUrl}?section_id=2.1`),
		path: [
			["第二章内容", "1 / 1 节已生成", "done"],
			["第二章测验", "超过 70 分通过", "now"],
			["线性代数", "这门课学完后开始", "todo"],
		],
	});
	expect(
		stage(response, { dashboard: dashboard({ followingCourses: [] }) })
			.path?.[2],
	).toEqual({
		key: "下一步",
		title: "学完这门课",
		note: "最后一章测验通过后",
		mark: "todo",
	});
	expect(
		stage(leaf([], { chapter_progress: response.chapter_progress })).path?.[0],
	).toEqual({
		key: "上一步",
		title: "第一章测验",
		note: "最高 94 分，已通过",
		mark: "done",
	});
});

function failed(weakIds: string[], latestScore: number | null = 75) {
	return record("1", {
		latest_attempt_id: "a1",
		latest_passed: false,
		latest_score: latestScore,
		best_score: 90,
		passing_score: 75,
		weak_section_ids: weakIds,
	});
}

it("review 取第一个本章薄弱小节，优先显示最近一次测验结果", () => {
	const actual = stage(
		leaf([], {
			chapter_progress: [failed(["2.1", "1.2", "1.1"])],
			generation_status: generation("running"),
		}),
	);
	expectStage(actual, {
		kind: "review",
		tone: "cool",
		say: "复习 1.2。",
		lead: `第一章测验最近一次 75 分，未通过（需超过 75 分）。错题集中在 1.2 ${longTitle}。`,
		primary: link("复习 1.2", `${leafUrl}?section_id=1.2`),
		secondary: link("查看上次批改", `${forestUrl}?chapter_id=1`),
		path: [
			["第一章测验", "最近一次 75 分，未通过", "miss"],
			["复习 1.2", longTitle, "now"],
			["重新测验", "通过后解锁第二章", "todo"],
		],
	});
	expect(actual.eyebrow).toEqual({
		lead: "测验未通过",
		course: "高等数学",
		tail: "第一章",
	});
	expect(stage(leaf([], { chapter_progress: [failed(["1.1"])] })).say).toBe(
		"复习 1.1 指数。",
	);
});

it("retry 在薄弱小节都不属于本章时出现，兼容缺少最近分数的记录", () => {
	const retryRecord = { ...failed(["2.1", "unknown"], null), best_score: 62 };
	expectStage(
		stage(leaf(["1.1", "1.2"], { chapter_progress: [retryRecord] })),
		{
			kind: "retry",
			tone: "cool",
			say: "重做第一章测验。",
			lead: "第一章测验最近一次未通过（需超过 75 分）。可以先查看上次批改。",
			primary: link("重新测验", `${forestUrl}?chapter_id=1`),
			secondary: link("回看第一章", `${leafUrl}?section_id=1.1`),
			path: [
				["第一章测验", "最近一次未通过", "miss"],
				["重新测验", "需超过 75 分", "now"],
				laterChapter,
			],
		},
	);
	expect(
		stage(
			leaf(["1.1", "1.2"], {
				chapter_progress: [{ ...retryRecord, latest_attempt_id: "" }],
			}),
		).kind,
	).toBe("quiz");
});

it("course-done 显示四舍五入的章均分及下一门课的先修信息", () => {
	const response = leaf([], {
		chapter_progress: [
			record("1", { state: "passed", best_score: 90 }),
			record("2", { state: "passed", best_score: 95 }),
		],
	});
	const actual = stage(response, { lit: { done: 2, total: 5 } });
	expectStage(actual, {
		kind: "course-done",
		tone: "gold",
		say: "这门课已完成。",
		lead: "2 章测验全部通过，平均 93 分。下一门：线性代数。",
		primary: link("开始下一门", "/leaf/next%2F2"),
		secondary: link("查看成长记录", "/canopy"),
		path: [
			["第二章测验", "最高 95 分，已通过", "done"],
			["开始下一门", "已学完 2 / 5 门", "now"],
			["线性代数", "先修课程已完成", "todo"],
		],
	});
	expect(actual.eyebrow).toEqual({
		lead: "已完成",
		course: "高等数学",
		tail: "2 / 2 章",
	});
	const laterPrerequisite = courseNode("later", "概率论");
	const unmet = dashboard({
		gradeCourses: [earlier, current, laterPrerequisite, following],
		followingCourses: [
			{ ...following, prerequisite_node_ids: ["intro", courseId, "later"] },
		],
	});
	expect(stage(response, { dashboard: unmet }).path?.[2].note).toBe(
		"先修课程完成后开始",
	);
	const last = stage(response, {
		dashboard: dashboard({ followingCourses: [] }),
	});
	expect(last.primary).toEqual(link("查看学习路径", "/branch"));
	expect(last.path?.[1].note).toBe("这门课已学完");
	expect(last.path?.[2]).toEqual({
		key: "下一步",
		title: "学习路径",
		note: "查看后面的课程",
		mark: "todo",
	});
});

it("toSproutCourse 按章索引原始测验记录，并保留访问状态", () => {
	const first = failed(["1.1"], 0);
	const second = record("2");
	const response = leaf([], {
		chapter_progress: [first, second],
		access_state: "locked",
		locked_reason: "先修未完成",
	});
	const model = toSproutCourse(response);
	expect(model.records).toEqual({ "1": first, "2": second });
	expect(model.progress?.next.kind).toBe("generate");
	expect(model.accessState).toBe("locked");
	expect(model.lockedReason).toBe("先修未完成");
	const actual = stage(leaf([], { chapter_progress: [first] }));
	expect(actual.lead).toContain("最近一次 0 分");
	expect(
		toSproutCourse(leaf([], { outline: null, chapter_progress: undefined })),
	).toEqual({
		progress: null,
		records: {},
		accessState: "available",
		lockedReason: null,
	});
});

function canopy(
	growthStage: number,
	statuses: CanopyCourseNode["status"][] = [],
): CanopyOverview {
	return {
		growthStage,
		completedCount: 15,
		activeRate: 0,
		avgScore: 0,
		quizAttempts: 0,
		focusCourseId: null,
		milestones: [],
		courses: statuses.map((status, index) => ({
			id: String(index),
			title: "",
			grade: "year_1",
			status,
			description: "",
			prerequisite_ids: [],
		})),
	};
}

it("buildSproutFoot 校验成长阶段，课程完成门数独立于通过章数", () => {
	expect(buildSproutFoot(null)).toEqual({ stage: null, lit: null });
	expect(buildSproutFoot(canopy(0))).toEqual({ stage: null, lit: null });
	expect(buildSproutFoot(canopy(STAGE_COUNT + 1)).stage).toBeNull();
	expect(buildSproutFoot(canopy(1.5)).stage).toBeNull();
	expect(buildSproutFoot(canopy(1))).toEqual({
		stage: { label: "种子", index: 1, count: STAGE_COUNT },
		lit: null,
	});
	expect(
		buildSproutFoot(
			canopy(STAGE_COUNT, ["completed", "in_progress", "locked"]),
		),
	).toEqual({
		stage: { label: "成森", index: STAGE_COUNT, count: STAGE_COUNT },
		lit: { done: 1, total: 3 },
	});
});

it("buildSproutQuiet 修剪画像字段并隐藏暂未确认，最多显示两门课", () => {
	const data = dashboard({ followingCourses: [following, earlier] });
	expect(buildSproutQuiet(data, stage(leaf(["1.1"])))).toEqual({
		profileLine: "大一 · 软件工程",
		goal: "学好数学",
		facts: [
			{ key: "当前课程", value: "高等数学", note: "第一章已生成 1 / 2 节" },
			{ key: "下一门", value: "线性代数", note: "当前课程完成后开始" },
		],
	});
	const unknown = dashboard({
		currentLearningCourse: null,
		followingCourses: [],
	});
	unknown.profile = {
		...unknown.profile,
		currentGrade: " 暂未确认 ",
		major: " ",
		shortTermGoal: " 暂未确认 ",
	};
	expect(
		buildSproutQuiet(unknown, stage(null, { dashboard: unknown })),
	).toEqual({ profileLine: null, goal: null, facts: [] });
	expect(
		buildSproutQuiet(
			{ ...unknown, profile: { ...unknown.profile, major: " 数学 " } },
			stage(null),
		).profileLine,
	).toBe("数学");
});

it("buildSproutQuiet 使用当前状态的短描述", () => {
	const cases: [SproutStage, string][] = [
		[stage(leaf(["1.1", "1.2"])), "第一章内容已生成，待测验"],
		[
			stage(leaf([], { chapter_progress: [failed(["1.1"])] })),
			"第一章测验未通过",
		],
		[stage(leaf([], { chapter_progress: [failed([])] })), "第一章测验未通过"],
		[stage(leaf()), "第一章未开始"],
		[
			stage(leaf([], { generation_status: generation("running") })),
			"第一章已生成 0 / 2 节",
		],
		[
			stage(leaf([], { generation_status: generation("error") })),
			"第一章生成失败",
		],
		[stage(null), "大纲未生成"],
		[
			stage(
				leaf([], {
					chapter_progress: [
						record("1", { state: "passed" }),
						record("2", { state: "passed" }),
					],
				}),
			),
			"全部章节已通过",
		],
		[stage(leaf([], { access_state: "locked" })), "未解锁"],
		[
			stage(null, {
				dashboard: dashboard({
					currentLearningCourse: {
						...currentLearningCourse,
						progress_state: "completed",
					},
				}),
			}),
			"已完成",
		],
	];
	for (const [actual, note] of cases) {
		expect(buildSproutQuiet(dashboard(), actual).facts[0]?.note).toBe(note);
	}
});

it("进度记录缺失（各章都按未解锁）不算学完，退回课程入口", () => {
	expect(stage(leaf([], { chapter_progress: undefined })).kind).toBe("outline");
});

it("章下没有小节时进课程入口，不说已生成", () => {
	const actual = stage(
		leaf([], {
			outline: { sections: [section("1", "第一章：指数与对数运算")] },
		}),
	);
	expect(actual.kind).toBe("outline");
	expect(actual.lead).not.toContain("已生成");
});

it("大句按一行宽度决定带不带小节标题：放不下时只写编号，标题进导语", () => {
	const response = leaf(["1.1"], {
		outline: {
			sections: [
				section("1", "第一章：指数与对数运算"),
				section("1.1", "指数运算"),
				section("1.3", "对数的换底"),
			],
		},
	});
	const reading = stage(response, { rememberedSectionId: "1.3" });
	expect(reading.say).toBe("继续读 1.3。");
	expect(reading.lead).toBe("1.3 对数的换底，第一章已生成 1 / 2 节。");
	expect(stage(response, { rememberedSectionId: "1.1" }).say).toBe(
		"继续读 1.1 指数运算。",
	);
});

it("英文小节标题按字母宽度保守估算", () => {
	const response = leaf(["1.1"], {
		outline: {
			sections: [
				section("1", "第一章：指数与对数运算"),
				section("1.1", "WWWWWWWWWW"),
				section("1.2", "指数与对数"),
			],
		},
	});
	expect(stage(response, { rememberedSectionId: "1.1" }).say).toBe(
		"继续读 1.1。",
	);
});
