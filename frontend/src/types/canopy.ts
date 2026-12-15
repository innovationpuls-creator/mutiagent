export type CanopyCourseStatus = "completed" | "in_progress" | "locked";

export interface CanopyCourseNode {
	id: string;
	title: string;
	grade: string;
	status: CanopyCourseStatus;
	score?: number;
	description: string;
	prerequisite_ids: string[];
}

export interface CanopyMilestone {
	date: string;
	title: string;
	desc: string;
	reached: boolean;
}

export interface CanopyOverview {
	courses: CanopyCourseNode[];
	growthStage: number;
	completedCount: number;
	activeRate: number;
	avgScore: number;
	/** 章节测验交卷次数。 */
	quizAttempts: number;
	milestones: CanopyMilestone[];
}
