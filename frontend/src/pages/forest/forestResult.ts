import {
	type CanopyOverview,
	type ChapterWeaknessData,
	DEFAULT_PASSING_SCORE,
	type ForestNextChapter,
} from "../../types/forest";

export interface ForestQuestionResult {
	questionId: string;
	score: number;
	maxScore: number;
	feedback: string;
	correct: boolean | null;
}

type Grading = Record<string, unknown> | null | undefined;
type OrderedResult = ForestQuestionResult & { index: number };

function finiteOrNull(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function parseQuestionResults(grading: Grading): ForestQuestionResult[] {
	const entries = grading?.question_results;
	if (!Array.isArray(entries)) return [];

	const results: ForestQuestionResult[] = [];
	for (const entry of entries as unknown[]) {
		if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
			continue;
		}
		const { question_id, score, max_score, feedback, correct } =
			entry as Record<string, unknown>;
		if (typeof question_id !== "string" || !question_id.trim()) continue;
		// 得分或满分不明的项不参与排序（当 0 分会被误判成失分最多）。
		const rawMax = finiteOrNull(max_score);
		const rawScore = finiteOrNull(score);
		if (rawMax === null || rawScore === null) continue;

		const maxScore = Math.max(0, rawMax);
		results.push({
			questionId: question_id,
			score: Math.min(maxScore, Math.max(0, rawScore)),
			maxScore,
			feedback: typeof feedback === "string" ? feedback.trim() : "",
			correct: typeof correct === "boolean" ? correct : null,
		});
	}
	return results;
}

export function gradingSummary(grading: Grading): string {
	const summary = grading?.summary;
	return typeof summary === "string" ? summary.trim() : "";
}

export function orderResults(
	results: ForestQuestionResult[],
	questionIds: string[],
): OrderedResult[] {
	const indices = new Map<string, number>();
	questionIds.forEach((id, offset) => {
		if (!indices.has(id)) indices.set(id, offset + 1);
	});
	let nextIndex = questionIds.length + 1;
	return results
		.map((result) => ({
			...result,
			index: indices.get(result.questionId) ?? nextIndex++,
		}))
		.sort((a, b) => a.index - b.index);
}

export function worstQuestion(ordered: OrderedResult[]): OrderedResult | null {
	let worst: OrderedResult | null = null;
	let mostLost = 0;
	for (const result of ordered) {
		const lost = result.maxScore - result.score;
		if (
			lost > mostLost ||
			(lost === mostLost && worst && result.index < worst.index)
		) {
			worst = result;
			mostLost = lost;
		}
	}
	return worst;
}

/** 判定是 score > passingScore：已通过为 0，否则是到最低整数通过分的差。 */
export function pointsShort(score: number, passingScore: number): number {
	if (score > passingScore) return 0;
	return Math.max(0, Math.floor(passingScore) + 1 - Math.ceil(score));
}

export function passingScoreOf(value: number | null | undefined): number {
	return typeof value === "number" && Number.isFinite(value) && value >= 0
		? value
		: DEFAULT_PASSING_SCORE;
}

export function formatClock(iso: string | null | undefined): string {
	if (!iso) return "";
	// 后端的作答时间是不带时区的 UTC；不补 Z 浏览器会当成本地时间。
	const zoned = /T.*(Z|[+-]\d{2}:?\d{2})$/i.test(iso) ? iso : `${iso}Z`;
	const time = new Date(/T/.test(iso) ? zoned : iso);
	if (Number.isNaN(time.getTime())) return "";
	const hours = String(time.getHours()).padStart(2, "0");
	const minutes = String(time.getMinutes()).padStart(2, "0");
	return `${hours}:${minutes}`;
}

export function isChapterBest(
	score: number,
	priorBest: number | null | undefined,
): boolean {
	return priorBest != null && score >= priorBest;
}

export interface ForestNextStepInput {
	passed: boolean;
	courseNodeId: string;
	chapterId: string;
	chapterTitle: string;
	courseTitle: string;
	nextChapterId: string | null;
	nextChapter: ForestNextChapter | null;
	nextCourseId: string | null;
	nextCourseTitle: string | null;
	weaknesses: ChapterWeaknessData[];
}

export type ForestNextStepKind =
	| "next-chapter"
	| "next-course"
	| "course-done"
	| "review-section"
	| "review-point"
	| "review-chapter";

export interface ForestNextStep {
	kind: ForestNextStepKind;
	say: string;
	detail: string;
	actionLabel: string;
	actionTo: string | null;
}

function sectionPath(courseNodeId: string, sectionId: string): string {
	return `/leaf/${encodeURIComponent(courseNodeId)}?section_id=${encodeURIComponent(sectionId)}`;
}

function bySeverity(weaknesses: ChapterWeaknessData[]): ChapterWeaknessData[] {
	return [...weaknesses].sort((a, b) => b.severity - a.severity);
}

/** 「1.2 指数与对数」：小节号是 1.2 这类编号且标题里没写时补在前面。 */
function sectionLabel(item: ChapterWeaknessData): string {
	const id = item.section_id?.trim() ?? "";
	const title = (item.section_title || item.knowledge_point_name).trim();
	const numbered = /^\d+(\.\d+)+$/.test(id);
	if (!numbered) return title || id;
	if (!title) return id;
	return title.startsWith(id) ? title : `${id} ${title}`;
}

function reviewStep(input: ForestNextStepInput): ForestNextStep {
	const { courseNodeId, chapterId, chapterTitle, weaknesses } = input;
	const ranked = bySeverity(weaknesses);
	const section = ranked.find((item) => item.section_id?.trim());
	const point = ranked.find((item) => item.knowledge_point_name.trim());
	const review = { detail: "", actionLabel: "去复习" };
	if (section?.section_id) {
		return {
			...review,
			kind: "review-section",
			say: `复习 ${sectionLabel(section)}`,
			actionTo: sectionPath(courseNodeId, section.section_id),
		};
	}
	return {
		...review,
		kind: point ? "review-point" : "review-chapter",
		say: point
			? `复习 ${point.knowledge_point_name}`
			: `复习${chapterTitle || "本章"}`,
		actionTo: sectionPath(courseNodeId, chapterId),
	};
}

function nextChapterDetail(title: string, sections: number): string {
	if (sections <= 0) return title;
	return title ? `${title} · ${sections} 节` : `${sections} 节`;
}

export function forestNextStep(input: ForestNextStepInput): ForestNextStep {
	if (!input.passed) return reviewStep(input);
	const {
		courseNodeId,
		courseTitle,
		nextChapterId,
		nextChapter,
		nextCourseId,
		nextCourseTitle,
	} = input;
	if (nextChapterId) {
		const title = nextChapter?.title ?? "";
		const sections = nextChapter?.section_count ?? 0;
		return {
			kind: "next-chapter",
			say: title ? `开始${title}` : "开始下一章",
			detail: nextChapterDetail(title, sections),
			actionLabel: "开始下一章",
			actionTo: sectionPath(courseNodeId, nextChapterId),
		};
	}
	if (nextCourseId) {
		return {
			kind: "next-course",
			say: nextCourseTitle
				? `开始下一门课：${nextCourseTitle}`
				: "开始下一门课",
			detail: "",
			actionLabel: "开始下一门课",
			actionTo: `/leaf/${encodeURIComponent(nextCourseId)}`,
		};
	}
	return {
		kind: "course-done",
		say: `${courseTitle || "本课程"}章节测验已全部通过`,
		detail: "",
		actionLabel: "查看成森进度",
		actionTo: "/canopy",
	};
}

export function knownWeaknessNames(
	weaknesses: ChapterWeaknessData[],
): string[] {
	const names = bySeverity(weaknesses)
		.map((item) => item.knowledge_point_name.trim())
		.filter(Boolean);
	return [...new Set(names)];
}

export function nextCourseTitleOf(
	overview: CanopyOverview | null | undefined,
	courseId: string | null,
): string | null {
	if (courseId === null) return null;
	return (
		overview?.courses?.find((course) => course.id === courseId)?.title ?? null
	);
}
