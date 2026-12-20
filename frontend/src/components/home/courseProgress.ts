import { useEffect, useState } from "react";
import { fetchLeafCourse } from "../../api/leaf";
import type { CourseKnowledgeSection } from "../../types/chat";
import type { LeafChapterProgress, LeafCourseResponse } from "../../types/leaf";
import {
	getSectionLabel,
	stripTopLevelTitlePrefix,
} from "../learning/courseKnowledgeHelpers";

/** 章下的一节：id、编号（1.2）、标题，以及内容是否已生成（compose 完成）。 */
export interface SectionRow {
	id: string;
	label: string;
	title: string;
	ready: boolean;
}

/**
 * 这一章的内容生成情况：running 正在生成、error 上次生成出错（来自 generation_status，
 * 只针对正在生成的那一章），其余为 idle。
 */
export type ChapterGeneration = "running" | "error" | "idle";

export interface ChapterProgressRow {
	chapterId: string;
	label: string;
	title: string;
	sectionsTotal: number;
	sectionsReady: number;
	state: LeafChapterProgress["state"];
	/** 最高分，不是最近一次的分数。 */
	bestScore: number;
	/** 做过这一章的测验（有提交记录）。 */
	attempted: boolean;
	latestAttemptId: string | null;
	generation: ChapterGeneration;
	/** 第一个还没生成内容的小节；全部生成好了为 null。 */
	firstUngeneratedSectionId: string | null;
	sections: SectionRow[];
}

export type NextStep =
	| { kind: "generate"; chapter: ChapterProgressRow }
	| { kind: "quiz"; chapter: ChapterProgressRow }
	| { kind: "done" };

export interface CourseProgress {
	chapters: ChapterProgressRow[];
	next: NextStep;
}

function isSection(value: unknown): value is CourseKnowledgeSection {
	if (!value || typeof value !== "object") return false;
	const section = value as Partial<CourseKnowledgeSection>;
	return (
		typeof section.section_id === "string" && typeof section.title === "string"
	);
}

function generationOf(
	course: LeafCourseResponse,
	chapterId: string,
): ChapterGeneration {
	const status = course.generation_status;
	if (!status || status.chapter_section_id !== chapterId) return "idle";
	return status.status;
}

function chapterRow(
	course: LeafCourseResponse,
	chapter: CourseKnowledgeSection,
	sections: CourseKnowledgeSection[],
	record: LeafChapterProgress | undefined,
): ChapterProgressRow {
	const children: SectionRow[] = sections
		.filter((section) => section.parent_section_id === chapter.section_id)
		.map((section) => ({
			id: section.section_id,
			label: getSectionLabel(section.section_id),
			title: section.title.trim(),
			ready:
				course.section_progress[section.section_id]?.compose === "completed",
		}));
	const latestAttemptId = record?.latest_attempt_id ?? null;
	return {
		chapterId: chapter.section_id,
		label: getSectionLabel(chapter.section_id),
		title: stripTopLevelTitlePrefix(chapter.title.trim()),
		sectionsTotal: children.length,
		sectionsReady: children.filter((section) => section.ready).length,
		state: record?.state ?? "locked",
		bestScore: record?.best_score ?? 0,
		attempted: latestAttemptId !== null,
		latestAttemptId,
		generation: generationOf(course, chapter.section_id),
		firstUngeneratedSectionId:
			children.find((section) => !section.ready)?.id ?? null,
		sections: children,
	};
}

/**
 * 当前课程走到哪一章：每章的内容生成了几节、章节测验过没过，以及下一步该做什么——
 * 先生成还没生成完的那一章，生成完了就去做测验；没有进度记录的章视为未解锁。
 */
export function summarizeCourseProgress(
	course: LeafCourseResponse,
): CourseProgress | null {
	const raw = course.outline?.sections;
	if (!Array.isArray(raw)) return null;
	const sections = raw.filter(isSection);
	const progress = new Map(
		(course.chapter_progress ?? []).map((item) => [item.chapter_id, item]),
	);
	const chapters = sections
		.filter((section) => !section.section_id.includes("."))
		.map((chapter) =>
			chapterRow(course, chapter, sections, progress.get(chapter.section_id)),
		);
	if (chapters.length === 0) return null;
	const open = chapters.find((chapter) => chapter.state === "available");
	const next: NextStep = !open
		? { kind: "done" }
		: open.sectionsReady < open.sectionsTotal
			? { kind: "generate", chapter: open }
			: { kind: "quiz", chapter: open };
	return { chapters, next };
}

/** 下一步写成一句话：生成还没生成完的章，生成完了去做测验，都通过了就说一声。 */
export function nextStepText(progress: CourseProgress): string {
	const { next } = progress;
	if (next.kind === "done") return "这门课的章节测验都通过了。";
	const { label, sectionsReady, sectionsTotal } = next.chapter;
	if (next.kind === "quiz")
		return `${label}的内容都生成好了：读完就可以做章节测验。`;
	return sectionsReady === 0
		? `下一步：进入课程生成${label}的内容。`
		: `下一步：继续生成${label}（已完成 ${sectionsReady} / ${sectionsTotal} 节）。`;
}

/** 首页卡片用：拉一次当前课程的叶茂数据，失败时返回 null，卡片退回只显示大纲。 */
export function useCourseProgress(
	token: string | null,
	courseNodeId: string | null,
): CourseProgress | null {
	const [progress, setProgress] = useState<CourseProgress | null>(null);
	useEffect(() => {
		setProgress(null);
		if (!token || !courseNodeId) return;
		let cancelled = false;
		fetchLeafCourse(token, courseNodeId)
			.then((course) => {
				if (!cancelled) setProgress(summarizeCourseProgress(course));
			})
			.catch(() => {
				if (!cancelled) setProgress(null);
			});
		return () => {
			cancelled = true;
		};
	}, [token, courseNodeId]);
	return progress;
}
