import type { PendingDraft, StudentGrade } from "../../api/studentState";
import { buildLearningPathGenerationDraft } from "../../onboarding/learningPathFlow";
import {
	later,
	link,
	now,
	prev,
	type SproutAction,
	type SproutStageKind,
	type StageContent,
} from "./sproutStageParts";

/** 还没开始学课、或学完一学年时的舞台：画像、草案、路径和下一学年。 */

export function noProfile(): StageContent {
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

function startPath(label: string, gradeName?: string): SproutAction {
	return {
		kind: "start-path",
		label,
		message: buildLearningPathGenerationDraft(gradeName),
	};
}

export function pendingDraft(draft: PendingDraft): StageContent {
	const count = draft.courseTitles.length;
	const confirmed = draft.status === "confirmed";
	return {
		kind: "draft",
		eyebrow: {
			lead: `${draft.gradeName}课程草案`,
			course: null,
			tail: confirmed ? "已确认" : "待确认",
		},
		say: confirmed ? "继续生成学习路径。" : "确认课程草案。",
		lead: confirmed
			? `草案里的 ${count} 门课已经确认，学习路径还没有生成。`
			: `草案里有 ${count} 门课，可以继续调整，确认后生成学习路径。`,
		primary: {
			kind: "resume-draft",
			label: confirmed ? "继续生成" : "继续确认课程草案",
			sessionId: draft.sessionId,
		},
		secondary: null,
		path: [
			prev("学习画像", "已完成"),
			now("课程草案", confirmed ? "已确认" : `${count} 门课待确认`),
			later("学习路径", "草案确认后生成"),
		],
	};
}

/** 等学生确认草案、生成路径或规划下一学年的状态。 */
const PLANNING_KINDS: ReadonlySet<SproutStageKind> = new Set([
	"no-course",
	"draft",
	"year-done",
]);

/** 对话里正在规划：主按钮改成看进度，避免学生再确认一次。 */
export function withPlanning<T extends StageContent>(
	stage: T,
	running: boolean,
): T {
	if (!running || !PLANNING_KINDS.has(stage.kind)) return stage;
	return {
		...stage,
		eyebrow: { lead: "学习路径", course: null, tail: "进行中" },
		say: "正在规划课程。",
		lead: "可以去别的页面，完成后这里会自动更新。",
		primary: { kind: "open-ai", label: "查看进度" },
		secondary: null,
	};
}

export function noCourse(): StageContent {
	return {
		kind: "no-course",
		eyebrow: { lead: "学习画像已完成", course: null, tail: null },
		say: "生成学习路径。",
		lead: "先出一份课程草案，你确认后生成学习路径。",
		primary: startPath("生成学习路径"),
		secondary: null,
		path: [
			prev("学习画像", "已完成"),
			now("学习路径", "先确认课程草案"),
			later("第一门课", "路径生成后开始"),
		],
	};
}

/** 大四没有默认的下一学年；五年制的学生自己选大五。 */
const FIFTH_YEAR = "大五";

/** 学完一学年之后做什么：规划下一学年，或说明已经是最后一学年。 */
function afterYear(
	courseYear: string,
	grade: StudentGrade | null,
): Pick<StageContent, "primary" | "secondary"> & { lead: string } {
	const canopy = link("查看成长记录", "/canopy");
	const branch = link("查看学习路径", "/branch");
	if (!grade) return { primary: canopy, secondary: branch, lead: "" };
	// 年级已经往后改了、那一年还没有课：直接开始规划。
	if (grade.gradeYear > courseYear)
		return {
			primary: startPath(`规划${grade.currentGrade}课程`, grade.currentGrade),
			secondary: canopy,
			lead: `接下来规划${grade.currentGrade}的课程。`,
		};
	if (grade.nextGrade)
		return {
			primary: {
				kind: "next-year",
				label: `规划${grade.nextGrade}课程`,
				grade: grade.nextGrade,
			},
			secondary: canopy,
			lead: `规划${grade.nextGrade}时会更新你的年级，已学的课程和讲解都保留。`,
		};
	return {
		primary: canopy,
		secondary:
			grade.gradeYear === "year_4"
				? {
						kind: "next-year",
						label: "五年制，规划大五课程",
						grade: FIFTH_YEAR,
					}
				: branch,
		lead: "这是最后一学年的课程。",
	};
}

export function yearDone(
	courseName: string,
	count: number,
	courseYear: string,
	grade: StudentGrade | null,
): StageContent {
	const next = afterYear(courseYear, grade);
	const done =
		count > 0 ? `本学年 ${count} 门课程已全部学完。` : "本学年课程已全部学完。";
	return {
		kind: "year-done",
		eyebrow: { lead: "已完成", course: courseName, tail: null },
		say: "本学年课程已完成。",
		lead: `${done}${next.lead}`,
		primary: next.primary,
		secondary: next.secondary,
		path: null,
	};
}

/** 这些状态的主按钮要用到 AI；没配置模型时点了也做不成。 */
const NEEDS_MODEL: ReadonlySet<SproutStageKind> = new Set([
	"no-profile",
	"no-course",
	"draft",
	"outline",
	"start",
	"generate-error",
]);
const SETUP_ACTION = link("先配置模型", "/settings/models?return=%2Fsprout");

/** 会发起规划的操作：主按钮、次按钮都一样要先有模型。 */
const requiresModel = (action: SproutAction | null) =>
	action?.kind === "next-year" || action?.kind === "start-path";

/** 没配置模型：先引导去配置，配好后从配置页返回这里继续。 */
export function withModelSetup(stage: StageContent): StageContent {
	const primaryNeedsModel =
		NEEDS_MODEL.has(stage.kind) || requiresModel(stage.primary);
	const secondaryNeedsModel = requiresModel(stage.secondary);
	if (!primaryNeedsModel && !secondaryNeedsModel) return stage;
	return {
		...stage,
		lead: primaryNeedsModel
			? "这一步要用到 AI。先配置你自己的模型，再回来继续。"
			: stage.lead,
		primary: primaryNeedsModel ? SETUP_ACTION : stage.primary,
		secondary:
			stage.secondary && secondaryNeedsModel
				? {
						...SETUP_ACTION,
						label: `${stage.secondary.label}（先配置模型）`,
					}
				: stage.secondary,
	};
}
