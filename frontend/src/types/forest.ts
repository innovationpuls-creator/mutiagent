import type { components } from "./api";
import type { LeafCourse, LeafSection } from "./leaf";

export type ForestQuestionType =
	| "single_choice"
	| "code"
	| "image_upload"
	| "short_answer";
export type ForestProgressState = "locked" | "available" | "passed";
export type ForestQuizStatus = "generating" | "ready" | "error";

/** 后端没返回 passing_score（旧数据）时的通过线；判定为 score > passing_score。 */
export const DEFAULT_PASSING_SCORE = 70;

export interface ForestQuizQuestion {
	question_id: string;
	type: ForestQuestionType;
	prompt: string;
	options: Array<{ option_id: string; text: string }>;
	starter_code: string;
	image_prompt: string;
	points: number;
}

export interface ForestQuiz {
	quiz_version: string;
	quiz_id: string;
	course_node_id: string;
	chapter_id: string;
	status: ForestQuizStatus;
	questions: ForestQuizQuestion[];
	generation_error: string;
	created_at: string;
	updated_at: string;
}

export interface ForestAttempt {
	quiz_version?: string | null;
	attempt_id: string;
	quiz_id: string;
	score: number;
	passed: boolean;
	answers: Record<string, unknown>;
	grading_result: Record<string, unknown>;
	created_at: string;
}

export interface ForestChapterProgress {
	course_node_id: string;
	chapter_id: string;
	state: ForestProgressState;
	best_score: number;
	latest_attempt_id: string | null;
	passed_at: string | null;
	updated_at: string;
}

/** 下一章摘要：section_count 是该章下的小节数。 */
export interface ForestNextChapter {
	section_id: string;
	title: string;
	section_count: number;
}

export interface ForestQuizSession {
	course: LeafCourse;
	chapter: LeafSection;
	quiz: ForestQuiz | null;
	latest_attempt: ForestAttempt | null;
	progress: ForestChapterProgress;
	/** 通过判定为 score > passing_score。 */
	passing_score: number;
	/** 本章已通过时的下一步，和提交结果同一算法。 */
	next_unlocked_chapter_id: string | null;
	next_course_id: string | null;
	next_chapter: ForestNextChapter | null;
	/** 最近一次作答的失分知识点。 */
	weaknesses: ChapterWeaknessData[];
}

export interface ForestQuizAttemptCreateRequest {
	client_submission_id?: string;
	quiz_version?: string;
	answers: Record<string, unknown>;
}

export interface ForestAiContext {
	course_node_id: string;
	chapter_id: string;
	quiz_id: string | null;
	question_id: string | null;
	question: ForestQuizQuestion | null;
	answer: unknown;
	grading_result: Record<string, unknown> | null;
}

export interface ForestAiEvent {
	event: "forest_ai_text_chunk" | "forest_ai_completed" | "forest_error";
	chunk?: string;
	message?: string;
	errorCode?: string | null;
	provider?: string | null;
	action?: string | null;
}

export type CanopyOverview = components["schemas"]["CanopyOverviewResponse"] & {
	courses: NonNullable<
		components["schemas"]["CanopyOverviewResponse"]["courses"]
	>;
};

export interface ChapterWeaknessData {
	knowledge_point_id: string;
	knowledge_point_name: string;
	severity: number;
	/** 知识点所在的本章小节；不在任何小节里时为 null。 */
	section_id: string | null;
	section_title: string | null;
}

export interface ForestSubmitStreamDonePayload {
	attempt: ForestAttempt;
	weaknesses: ChapterWeaknessData[];
	canopy_overview: CanopyOverview;
	passing_score: number;
	next_unlocked_chapter_id: string | null;
	next_course_id: string | null;
	next_chapter: ForestNextChapter | null;
}

export interface ForestSubmitStreamEvent {
	event: "status" | "done" | "error";
	phase?: "grading" | "analyzing" | "unlocking";
	message?: string;
	doneData?: ForestSubmitStreamDonePayload;
}
