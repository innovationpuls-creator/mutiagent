import type { CourseSourceMode } from "../lib/sourceMode";
import type { BranchCourseStatus } from "./branch";

export type LeafAccessState = "available" | "locked";

export interface LeafCourse {
	course_node_id: string;
	grade_id: string;
	course_or_chapter_theme: string;
	course_goal: string;
	status: BranchCourseStatus;
	has_outline: boolean;
	source_mode?: CourseSourceMode;
}

export interface LeafSection {
	section_id: string;
	parent_section_id: string | null;
	depth: number;
	title: string;
	order_index: number;
	description: string;
	key_knowledge_points: string[];
	source_textbook_id: string;
	source_textbook_title: string;
	source_section_ids: string[];
	source_section_titles: string[];
	source_content_chars: number;
}

export interface LeafGenerationStatus {
	course_node_id: string;
	chapter_section_id: string;
	status: "running" | "error";
	message: string;
}

export interface LeafMarkdownBlock {
	type: "markdown";
	markdown: string;
	recommendation_reason?: string;
}

export interface LeafVideoBlock {
	type: "video";
	brief_id: string;
	title: string;
	purpose: string;
	status: "available" | "unavailable";
	videos: Array<{
		title: string;
		url: string;
		cover_url: string;
		cover_status: string;
		source: string;
	}>;
}

export interface LeafAnimationBlock {
	type: "animation";
	brief_id: string;
	title: string;
	status: "available" | "unavailable";
	html: string;
}

export type LeafContentBlock =
	| LeafMarkdownBlock
	| LeafVideoBlock
	| LeafAnimationBlock;

export interface LeafComposedSection {
	section_id: string;
	parent_section_id: string | null;
	title: string;
	markdown: string;
	blocks: LeafContentBlock[];
	generated_at: string;
}

export interface LeafSectionResourceError {
	section_id: string;
	phase: string;
	message: string;
	retryable: boolean;
	updated_at: string;
}

export type LeafPhaseStatus = "completed" | "failed" | null;

/** 各小节四个阶段的检查点状态（文案、视频、动画、拼装）。 */
export interface LeafSectionProgress {
	markdown: LeafPhaseStatus;
	video: LeafPhaseStatus;
	animation: LeafPhaseStatus;
	compose: LeafPhaseStatus;
}

export interface LeafChapterProgress {
	chapter_id: string;
	state: "locked" | "available" | "passed";
	best_score: number;
	latest_attempt_id: string | null;
	/** 最近一次作答；没有作答为 null。 */
	latest_score: number | null;
	latest_passed: boolean | null;
	/** 通过判定为 score > passing_score。 */
	passing_score: number;
	/** 最近一次作答未通过时，失分知识点所在的本章小节 id。 */
	weak_section_ids: string[];
}

export interface LeafCourseResponse {
	chapter_progress?: LeafChapterProgress[];
	access_state: LeafAccessState;
	course: LeafCourse;
	outline: Record<string, unknown> | null;
	sections: LeafSection[];
	section_composed_markdowns: Record<string, LeafComposedSection>;
	section_resource_errors: Record<string, LeafSectionResourceError>;
	section_progress: Record<string, LeafSectionProgress>;
	/** 重新生成还没完成的小节：section_composed_markdowns 里仍是上一版。 */
	regenerating_section_ids?: string[];
	generation_status: LeafGenerationStatus | null;
	can_generate: boolean;
	first_generatable_chapter_id: string | null;
	locked_reason: string | null;
	/** 课程能打开但还不能生成大纲的原因，例如只在班级培养方案里。 */
	generation_blocked_reason?: string | null;
}
