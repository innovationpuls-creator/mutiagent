export type CanopyCourseStatus = "completed" | "in_progress" | "locked";

export interface CanopyCourseNode {
	id: string;
	title: string;
	grade: string;
	status: CanopyCourseStatus;
	/** 该课已通过章节 best_score 的平均；没有已通过章节时缺省。 */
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
	/** 最近一次章节通过所属的课程；从未通过为 null。 */
	focusCourseId: string | null;
}
