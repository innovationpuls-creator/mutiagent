import { STAGE_COUNT, STAGE_LABELS } from "../../pages/canopy/canopyLayout";
import type { CanopyOverview } from "../../types/canopy";
import type { CourseNode } from "../../types/chat";
import type {
	LeafAccessState,
	LeafChapterProgress,
	LeafCourseResponse,
} from "../../types/leaf";
import type { ProfileDashboardData } from "../../types/profile";
import type { MascotMode } from "../brand/Mascot";
import {
	type ChapterProgressRow,
	type CourseProgress,
	type SectionRow,
	summarizeCourseProgress,
} from "./courseProgress";

export interface SproutCourse {
	progress: CourseProgress | null;
	records: Partial<Record<string, LeafChapterProgress>>;
	accessState: LeafAccessState;
	lockedReason: string | null;
}

/** 将叶茂响应整理为章进度和测验记录。 */
export function toSproutCourse(response: LeafCourseResponse): SproutCourse {
	return {
		progress: summarizeCourseProgress(response),
		records: Object.fromEntries(
			(response.chapter_progress ?? []).map((row) => [row.chapter_id, row]),
		),
		accessState: response.access_state,
		lockedReason: response.locked_reason,
	};
}

export type SproutStageKind =
	| "no-profile"
	| "no-course"
	| "year-done"
	| "locked"
	| "outline"
	| "start"
	| "continue"
	| "generating"
	| "generate-error"
	| "quiz"
	| "review"
	| "retry"
	| "course-done";

export type SproutTone = "warm" | "cool" | "gold";
export type SproutAction =
	| { kind: "link"; label: string; to: string }
	| { kind: "open-ai"; label: string }
	| { kind: "outline"; label: string };
export type SproutNodeMark = "done" | "now" | "todo" | "miss";

export interface SproutPathNode {
	key: "上一步" | "现在" | "下一步";
	title: string;
	note: string;
	mark: SproutNodeMark;
}

export interface SproutStage {
	kind: SproutStageKind;
	tone: SproutTone;
	mood: MascotMode;
	eyebrow: { lead: string; course: string | null; tail: string | null };
	say: string;
	lead: string;
	primary: SproutAction;
	secondary: SproutAction | null;
	path: [SproutPathNode, SproutPathNode, SproutPathNode] | null;
	courseId: string | null;
}

export interface SproutStageInput {
	dashboard: ProfileDashboardData;
	course: SproutCourse | null;
	rememberedSectionId: string | null;
	quizSize?: { questions: number; points: number } | null;
	lit?: { done: number; total: number } | null;
}

interface CourseContext {
	id: string;
	name: string;
	earlierCourses: CourseNode[];
	following: CourseNode | undefined;
}

interface ChapterContext extends CourseContext {
	open: ChapterProgressRow;
	previous: ChapterProgressRow | undefined;
	after: ChapterProgressRow | undefined;
	remembered: SectionRow | undefined;
	pass: number;
}

const DEFAULT_PASSING_SCORE = 70;
/**
 * 96px 大句一行放得下的宽度（以一个汉字为 1）：与样式里大句的 max-inline-size: 10.5em 一致。
 * 带上小节标题会超过时，大句只写编号，完整标题写进导语。
 */
const SAY_MAX_EM = 10.5;
/** 数字、空格、点约 0.35 个汉字宽（按混合稿 96px 大句实测）；拉丁字母宽窄不一，按 0.6 保守估。 */
const NARROW_WIDTH = 0.35;
const LATIN_WIDTH = 0.6;

function link(label: string, to: string): SproutAction {
	return { kind: "link", label, to };
}

function leafTo(id: string, sectionId?: string): string {
	const base = `/leaf/${encodeURIComponent(id)}`;
	return sectionId
		? `${base}?section_id=${encodeURIComponent(sectionId)}`
		: base;
}

function forestTo({ id, open }: ChapterContext): string {
	return `/forest/${encodeURIComponent(id)}?chapter_id=${encodeURIComponent(open.chapterId)}`;
}

function courseName(course: { course_or_chapter_theme: string }): string {
	return course.course_or_chapter_theme.trim();
}

function prev(
	title: string,
	note: string,
	mark: "done" | "miss" = "done",
): SproutPathNode {
	return { key: "上一步", title, note, mark };
}

function now(title: string, note: string): SproutPathNode {
	return { key: "现在", title, note, mark: "now" };
}

function later(title: string, note: string): SproutPathNode {
	return { key: "下一步", title, note, mark: "todo" };
}

function courseEyebrow(
	ctx: CourseContext,
	tail: string | null = null,
	lead = "当前课程",
): SproutStage["eyebrow"] {
	return { lead, course: ctx.name, tail };
}

type StageContent = Omit<SproutStage, "courseId" | "tone" | "mood">;

function noProfile(): StageContent {
	return {
		kind: "no-profile",
		eyebrow: { lead: "学习画像未完成", course: null, tail: null },
		say: "完善学习画像。",
		lead: "回答几个问题后生成学习路径。",
		primary: { kind: "open-ai", label: "完善学习画像" },
		secondary: null,
		path: [
			prev("注册账号", "已完成"),
			now("学习画像", "回答几个问题"),
			later("学习路径", "画像完成后生成"),
		],
	};
}

function noCourse(): StageContent {
	return {
		kind: "no-course",
		eyebrow: { lead: "学习画像已完成", course: null, tail: null },
		say: "生成学习路径。",
		lead: "进入学习路径生成课程安排。",
		primary: link("查看学习路径", "/branch"),
		secondary: null,
		path: [
			prev("学习画像", "已完成"),
			now("学习路径", "进入路径生成"),
			later("第一门课", "路径生成后开始"),
		],
	};
}

function yearDone(ctx: CourseContext, count: number): StageContent {
	return {
		kind: "year-done",
		eyebrow: courseEyebrow(ctx, null, "已完成"),
		say: "本学年课程已完成。",
		lead:
			count > 0
				? `本学年 ${count} 门课程已全部学完。`
				: "本学年课程已全部学完。",
		primary: link("查看成长记录", "/canopy"),
		secondary: link("查看学习路径", "/branch"),
		path: null,
	};
}

function locked(ctx: CourseContext, reason: string | null): StageContent {
	return {
		kind: "locked",
		eyebrow: courseEyebrow(ctx),
		say: "当前课程未解锁。",
		lead: reason?.trim() || "先修课程完成后解锁。",
		primary: link("查看学习路径", "/branch"),
		secondary: null,
		path: null,
	};
}

function prevCourseNode(ctx: CourseContext): SproutPathNode {
	const previous = ctx.earlierCourses.at(-1);
	return previous
		? prev(courseName(previous), "已学完")
		: prev("学习路径", "已生成");
}

function passedChapterNode(chapter: ChapterProgressRow): SproutPathNode {
	return prev(`${chapter.label}测验`, `最高 ${chapter.bestScore} 分，已通过`);
}

function outline(ctx: CourseContext): StageContent {
	return {
		kind: "outline",
		eyebrow: courseEyebrow(ctx),
		// 课程名在眉题里；大句不放课程名，长课程名在 96px 下会折成两三行。
		say: "开始学这门课。",
		lead: "进入课程后先生成课程大纲，再逐节生成讲解。",
		primary: link("开始学习", leafTo(ctx.id)),
		secondary: link("查看学习路径", "/branch"),
		path: [
			prevCourseNode(ctx),
			now("课程大纲", "进入课程后生成"),
			later("第一章", "大纲生成后开始"),
		],
	};
}

function generatedCount(open: ChapterProgressRow): string {
	return `已生成 ${open.sectionsReady} / ${open.sectionsTotal} 节`;
}

function contentStage(
	ctx: ChapterContext,
	kind: "start" | "continue" | "generating" | "generate-error",
	say: string,
	lead: string,
	primary: SproutAction,
): StageContent {
	const { open, previous } = ctx;
	return {
		kind,
		eyebrow: courseEyebrow(ctx, open.label),
		say,
		lead,
		primary,
		secondary: { kind: "outline", label: "查看完整大纲" },
		path: [
			previous ? passedChapterNode(previous) : prevCourseNode(ctx),
			now(`${open.label}内容`, generatedCount(open)),
			later(`${open.label}测验`, "内容全部生成后开始"),
		],
	};
}

function start(ctx: ChapterContext): StageContent {
	const { id, open } = ctx;
	return contentStage(
		ctx,
		"start",
		`开始学${open.label}。`,
		`${open.label} ${open.title}，共 ${open.sectionsTotal} 节，进入后逐节生成讲解。`,
		link("开始学习", leafTo(id, open.sections[0]?.id)),
	);
}

function targetSection({
	open,
	remembered,
}: ChapterContext): SectionRow | undefined {
	return (
		remembered ??
		open.sections.find(
			(section) => section.id === open.firstUngeneratedSectionId,
		) ??
		open.sections[0]
	);
}

function charWidth(char: string): number {
	if (/[A-Za-z]/.test(char)) return LATIN_WIDTH;
	return char.charCodeAt(0) < 0x2e80 ? NARROW_WIDTH : 1;
}

function sayWidth(text: string): number {
	return Array.from(text).reduce((sum, char) => sum + charWidth(char), 0);
}

/** 大句写成“动词 编号 标题。”会不会超过一行。 */
function longTitle(section: SectionRow, verb: string): boolean {
	return sayWidth(`${verb} ${section.label} ${section.title}。`) > SAY_MAX_EM;
}

function sectionSay(section: SectionRow, verb: string): string {
	return longTitle(section, verb)
		? section.label
		: `${section.label} ${section.title}`;
}

function continueReading(ctx: ChapterContext): StageContent {
	const { id, open } = ctx;
	const target = targetSection(ctx);
	const titleLead =
		target && longTitle(target, "继续读")
			? `${target.label} ${target.title}，`
			: "";
	return contentStage(
		ctx,
		"continue",
		`继续读 ${target ? sectionSay(target, "继续读") : open.label}。`,
		`${titleLead}${open.label}${generatedCount(open)}。`,
		link("继续读", leafTo(id, target?.id)),
	);
}

function generating(ctx: ChapterContext): StageContent {
	return contentStage(
		ctx,
		"generating",
		`${ctx.open.label}生成中。`,
		`${generatedCount(ctx.open)}，可以先读已生成的小节。`,
		link("进入课程", leafTo(ctx.id, targetSection(ctx)?.id)),
	);
}

function generateError(ctx: ChapterContext): StageContent {
	return contentStage(
		ctx,
		"generate-error",
		`${ctx.open.label}生成失败。`,
		`${generatedCount(ctx.open)}。进入课程后可以重新生成。`,
		link(
			"重新生成",
			leafTo(ctx.id, ctx.open.firstUngeneratedSectionId ?? undefined),
		),
	);
}

function nextAfterNode({ after, following }: ChapterContext): SproutPathNode {
	if (after) return later(`${after.label} ${after.title}`, "测验通过后解锁");
	if (following) return later(courseName(following), "这门课学完后开始");
	return later("学完这门课", "最后一章测验通过后");
}

function afterQuiz({ after }: ChapterContext): string {
	return after ? `通过后解锁${after.label}` : "通过后这门课学完";
}

function reread({ id, open }: ChapterContext): SproutAction {
	return link(`回看${open.label}`, leafTo(id, open.sections[0]?.id));
}

function quiz(
	ctx: ChapterContext,
	size: SproutStageInput["quizSize"],
): StageContent {
	const { id, open, pass, remembered } = ctx;
	const n = open.sectionsTotal;
	const threshold = `超过 ${pass} 分通过`;
	const sizeLead = size ? `共 ${size.questions} 题 ${size.points} 分，` : "";
	return {
		kind: "quiz",
		eyebrow: courseEyebrow(ctx, open.label),
		say: `做${open.label}测验。`,
		lead: `${open.label} ${n} 节已生成，测验${sizeLead}${threshold}。${afterQuiz(ctx)}。`,
		primary: link("开始测验", forestTo(ctx)),
		secondary: remembered
			? link(
					`回看 ${remembered.label} ${remembered.title}`,
					leafTo(id, remembered.id),
				)
			: reread(ctx),
		path: [
			prev(`${open.label}内容`, `${n} / ${n} 节已生成`),
			now(
				`${open.label}测验`,
				size ? `${size.questions} 题，${size.points} 分` : threshold,
			),
			nextAfterNode(ctx),
		],
	};
}

function failedQuiz(
	ctx: ChapterContext,
	record: LeafChapterProgress,
): StageContent {
	const { open, id, pass } = ctx;
	// 没有最近一次的分数时不拿最高分顶替（最高分和最近一次是两回事）。
	const latest =
		record.latest_score === null ? "" : ` ${record.latest_score} 分，`;
	const lead = `${open.label}测验最近一次${latest}未通过（需超过 ${pass} 分）。`;
	const missed = prev(`${open.label}测验`, `最近一次${latest}未通过`, "miss");
	const eyebrow = courseEyebrow(ctx, open.label, "测验未通过");
	const weakness = record.weak_section_ids
		.map((id) => open.sections.find((section) => section.id === id))
		.find((section) => section !== undefined);
	if (!weakness) return retry(ctx, eyebrow, lead, missed);

	const { label, title } = weakness;
	const reviewLabel = `复习 ${label}`;
	return {
		kind: "review",
		eyebrow,
		say: `复习 ${sectionSay(weakness, "复习")}。`,
		lead: `${lead}错题集中在 ${label}${longTitle(weakness, "复习") ? ` ${title}` : ""}。`,
		primary: link(reviewLabel, leafTo(id, weakness.id)),
		secondary: link("查看上次批改", forestTo(ctx)),
		path: [missed, now(reviewLabel, title), later("重新测验", afterQuiz(ctx))],
	};
}

function retry(
	ctx: ChapterContext,
	eyebrow: SproutStage["eyebrow"],
	lead: string,
	missed: SproutPathNode,
): StageContent {
	return {
		kind: "retry",
		eyebrow,
		say: `重做${ctx.open.label}测验。`,
		lead: `${lead}可以先查看上次批改。`,
		primary: link("重新测验", forestTo(ctx)),
		secondary: reread(ctx),
		path: [
			missed,
			now("重新测验", `需超过 ${ctx.pass} 分`),
			nextAfterNode(ctx),
		],
	};
}

function followingCourseNode(ctx: CourseContext): SproutPathNode {
	const { id, earlierCourses, following } = ctx;
	if (!following) return later("学习路径", "查看后面的课程");
	const ready = following.prerequisite_node_ids.every(
		(prerequisite) =>
			prerequisite === id ||
			earlierCourses.some((course) => course.course_node_id === prerequisite),
	);
	return later(
		courseName(following),
		ready ? "先修课程已完成" : "先修课程完成后开始",
	);
}

function courseDone(
	ctx: CourseContext,
	chapters: ChapterProgressRow[],
	lit: SproutStageInput["lit"],
): StageContent {
	const { following } = ctx;
	const count = chapters.length;
	const avg = count
		? Math.round(
				chapters.reduce((sum, chapter) => sum + chapter.bestScore, 0) / count,
			)
		: 0;
	const last = chapters.at(-1);
	return {
		kind: "course-done",
		eyebrow: courseEyebrow(ctx, `${count} / ${count} 章`, "已完成"),
		say: "这门课已完成。",
		lead: `${count} 章测验全部通过，平均 ${avg} 分。${following ? `下一门：${courseName(following)}。` : ""}`,
		primary: following
			? link("开始下一门", leafTo(following.course_node_id))
			: link("查看学习路径", "/branch"),
		secondary: link("查看成长记录", "/canopy"),
		path: [
			last ? passedChapterNode(last) : prev("章节测验", "已通过"),
			now(
				"开始下一门",
				lit ? `已学完 ${lit.done} / ${lit.total} 门` : "这门课已学完",
			),
			followingCourseNode(ctx),
		],
	};
}

/** 先判断课程入口，再按测验和内容生成的优先级取当前状态。 */
function stageContent(input: SproutStageInput): StageContent {
	const { dashboard, course } = input;
	const {
		currentLearningCourse: cur,
		gradeCourses,
		followingCourses,
	} = dashboard.todayLearning;
	if (dashboard.hasCompleteProfile !== true) return noProfile();
	if (!cur) return noCourse();

	const id = cur.course_node_id;
	const index = gradeCourses.findIndex((node) => node.course_node_id === id);
	const ctx: CourseContext = {
		id,
		name: courseName(cur),
		earlierCourses: gradeCourses.slice(0, Math.max(0, index)),
		following: followingCourses[0],
	};
	if (cur.progress_state === "completed")
		return yearDone(ctx, gradeCourses.length);
	if (course?.accessState === "locked") return locked(ctx, course.lockedReason);
	if (!course?.progress) return outline(ctx);
	return courseProgressStage(ctx, input, course.progress, course.records);
}

function courseProgressStage(
	ctx: CourseContext,
	input: SproutStageInput,
	{ chapters, next }: CourseProgress,
	records: SproutCourse["records"],
): StageContent {
	if (next.kind === "done")
		// 没有可学的章不一定是学完了：进度记录缺失时各章都按未解锁算，这时退回课程入口。
		return chapters.length > 0 &&
			chapters.every((chapter) => chapter.state === "passed")
			? courseDone(ctx, chapters, input.lit)
			: outline(ctx);
	const open = next.chapter;
	// 章下没有小节（大纲不完整）：进课程入口，不说“已生成”。
	if (open.sectionsTotal === 0) return outline(ctx);
	const index = chapters.findIndex((row) => row.chapterId === open.chapterId);
	const record = records[open.chapterId];
	const chapter: ChapterContext = {
		...ctx,
		open,
		previous: chapters[index - 1],
		after: index >= 0 ? chapters[index + 1] : undefined,
		remembered: open.sections.find(
			(section) => section.id === input.rememberedSectionId,
		),
		pass: record?.passing_score ?? DEFAULT_PASSING_SCORE,
	};

	if (record?.latest_attempt_id && record.latest_passed === false)
		return failedQuiz(chapter, record);
	if (open.generation === "running") return generating(chapter);
	if (open.generation === "error") return generateError(chapter);
	if (next.kind === "quiz") return quiz(chapter, input.quizSize);
	return open.sectionsReady > 0 || chapter.remembered
		? continueReading(chapter)
		: start(chapter);
}

export function buildSproutStage(input: SproutStageInput): SproutStage {
	const stage = stageContent(input);
	const completed = stage.kind === "year-done" || stage.kind === "course-done";
	const failed = stage.kind === "review" || stage.kind === "retry";
	return {
		...stage,
		tone: completed ? "gold" : failed ? "cool" : "warm",
		mood: completed ? "happy" : "follow",
		courseId:
			input.dashboard.todayLearning.currentLearningCourse?.course_node_id ??
			null,
	};
}

export interface SproutFoot {
	stage: { label: string; index: number; count: number } | null;
	lit: { done: number; total: number } | null;
}

/** 底栏按课程计数，并沿用成森的成长阶段。 */
export function buildSproutFoot(canopy: CanopyOverview | null): SproutFoot {
	if (!canopy) return { stage: null, lit: null };
	const { growthStage: index, courses } = canopy;
	return {
		stage:
			Number.isInteger(index) && index >= 1 && index <= STAGE_COUNT
				? { label: STAGE_LABELS[index], index, count: STAGE_COUNT }
				: null,
		lit: courses.length
			? {
					done: courses.filter((course) => course.status === "completed")
						.length,
					total: courses.length,
				}
			: null,
	};
}

export interface SproutQuiet {
	profileLine: string | null;
	goal: string | null;
	facts: { key: string; value: string; note: string }[];
}

function confirmedText(value: string): string {
	const trimmed = value.trim();
	return trimmed === "暂未确认" ? "" : trimmed;
}

function currentCourseNote(stage: SproutStage): string {
	const chapter = stage.eyebrow.tail;
	switch (stage.kind) {
		case "quiz":
			return `${chapter}内容已生成，待测验`;
		case "review":
		case "retry":
			return `${chapter}测验未通过`;
		case "start":
			return `${chapter}未开始`;
		case "continue":
		case "generating":
			return `${chapter}${stage.path?.[1].note ?? ""}`;
		case "generate-error":
			return `${chapter}生成失败`;
		case "outline":
			return "大纲未生成";
		case "course-done":
			return "全部章节已通过";
		case "locked":
			return "未解锁";
		case "year-done":
			return "已完成";
		case "no-profile":
			return "学习画像未完成";
		case "no-course":
			return "学习路径待生成";
	}
}

/** 汇总画像和课程事实，供页面的次要信息区展示。 */
export function buildSproutQuiet(
	dashboard: ProfileDashboardData,
	stage: SproutStage,
): SproutQuiet {
	const { profile, todayLearning } = dashboard;
	const {
		currentLearningCourse,
		followingCourses: [following],
	} = todayLearning;
	const facts: SproutQuiet["facts"] = [];
	if (currentLearningCourse) {
		facts.push({
			key: "当前课程",
			value: courseName(currentLearningCourse),
			note: currentCourseNote(stage),
		});
	}
	if (following) {
		facts.push({
			key: "下一门",
			value: courseName(following),
			note: "当前课程完成后开始",
		});
	}
	return {
		profileLine:
			[profile.currentGrade, profile.major]
				.map(confirmedText)
				.filter(Boolean)
				.join(" · ") || null,
		goal: confirmedText(profile.shortTermGoal) || null,
		facts,
	};
}
