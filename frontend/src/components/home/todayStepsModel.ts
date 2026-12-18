import type { Icon3DName } from "../brand/Icon3D";
import type { ChapterProgressRow, CourseProgress } from "./courseProgress";

/**
 * 萌芽“今天这几步”（借鉴 Headspace Today 的 Start your day 时间线）：
 * 把当前课程的进度拆成三步——做完的打勾、正在做的那步是主任务、后面的先看得见。
 */
export type StepState = "done" | "current" | "later";

export type StepAction = "learn" | "quiz" | "path";

export interface TodayStep {
	id: string;
	state: StepState;
	title: string;
	meta: string;
	icon: Icon3DName;
	/** 只有正在做的那步带按钮 */
	action?: StepAction;
}

function chapterAfter(progress: CourseProgress, chapter: ChapterProgressRow) {
	const index = progress.chapters.findIndex(
		(row) => row.chapterId === chapter.chapterId,
	);
	return progress.chapters[index + 1] ?? null;
}

function unlockStep(
	progress: CourseProgress,
	chapter: ChapterProgressRow,
): TodayStep {
	const after = chapterAfter(progress, chapter);
	return after
		? {
				id: "unlock",
				state: "later",
				title: `解锁${after.label}`,
				meta: `${after.title} · 通过${chapter.label}测验后打开`,
				icon: "unlocked",
			}
		: {
				id: "unlock",
				state: "later",
				title: "学完这门课",
				meta: "最后一章的测验通过后，路径会带你进入下一门",
				icon: "trophy",
			};
}

function quizSteps(
	progress: CourseProgress,
	chapter: ChapterProgressRow,
): TodayStep[] {
	return [
		{
			id: "read",
			state: "done",
			title: `读完${chapter.label}`,
			meta: `${chapter.title} · ${chapter.sectionsTotal} 节都已生成`,
			icon: "open_book",
		},
		{
			id: "quiz",
			state: "current",
			title: `做${chapter.label}测验`,
			meta: "读完就可以做章节测验，通过后解锁下一章",
			icon: "memo",
			action: "quiz",
		},
		unlockStep(progress, chapter),
	];
}

function generateSteps(chapter: ChapterProgressRow): TodayStep[] {
	const started = chapter.sectionsReady > 0;
	return [
		{
			id: "read",
			state: "current",
			title: started ? `继续学${chapter.label}` : `开始学${chapter.label}`,
			meta: started
				? `${chapter.title} · 已生成 ${chapter.sectionsReady} / ${chapter.sectionsTotal} 节`
				: `${chapter.title} · 进入课程后逐节生成讲解`,
			icon: "open_book",
			action: "learn",
		},
		{
			id: "quiz",
			state: "later",
			title: `做${chapter.label}测验`,
			meta: "这一章的内容都生成后打开",
			icon: "memo",
		},
		{
			id: "unlock",
			state: "later",
			title: "解锁下一章",
			meta: "测验通过后，下一章自动打开",
			icon: "unlocked",
		},
	];
}

/** 还没有课程大纲（拿不到进度）时：先生成大纲，再读第一章、做测验。 */
const OUTLINE_STEPS: TodayStep[] = [
	{
		id: "read",
		state: "current",
		title: "开始这门课",
		meta: "进入课程，先生成课程大纲，再逐节讲解",
		icon: "seedling",
		action: "learn",
	},
	{
		id: "quiz",
		state: "later",
		title: "做第一章测验",
		meta: "第一章的内容都生成后打开",
		icon: "memo",
	},
	{
		id: "unlock",
		state: "later",
		title: "解锁第二章",
		meta: "测验通过后，下一章自动打开",
		icon: "unlocked",
	},
];

export function buildTodaySteps(progress: CourseProgress | null): TodayStep[] {
	if (!progress) return OUTLINE_STEPS;
	const { next } = progress;
	if (next.kind === "quiz") return quizSteps(progress, next.chapter);
	if (next.kind === "generate") return generateSteps(next.chapter);
	return [
		{
			id: "read",
			state: "done",
			title: "学完这门课",
			meta: `${progress.chapters.length} 章的测验都已通过`,
			icon: "trophy",
		},
		{
			id: "next",
			state: "current",
			title: "进入下一门课",
			meta: "在学习路径里看看接下来学什么",
			icon: "sparkles",
			action: "path",
		},
	];
}

/** 角色的问候：心情跟着学习状态走（借鉴 Duolingo 角色的情绪反馈）。 */
export function greetingFor(progress: CourseProgress | null): {
	mood: "happy" | "follow";
	text: string;
} {
	if (!progress)
		return { mood: "follow", text: "新课程开始啦，我先帮你把大纲排好。" };
	const { next } = progress;
	if (next.kind === "done")
		return { mood: "happy", text: "这门课全部通过了，真棒！去看看下一门吧。" };
	if (next.kind === "quiz")
		return {
			mood: "happy",
			text: `${next.chapter.label}都读完了，去测验看看掌握了多少？`,
		};
	return next.chapter.sectionsReady > 0
		? { mood: "follow", text: `${next.chapter.label}还差几节，我们接着学。` }
		: {
				mood: "follow",
				text: `今天从${next.chapter.label}开始，我陪你一节节读。`,
			};
}
