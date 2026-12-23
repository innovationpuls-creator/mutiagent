import type { SessionMessage } from "../../types/chat";

/** 画像收集阶段的中文名：对话卡片和头部进度条共用，避免两处叫法不一致。 */
export const PROFILE_STAGE_LABELS: Record<SessionMessage["stage"], string> = {
	basic_info: "基础信息",
	learning_preference: "学习偏好",
	ability_basis: "能力基础",
	goal_constraint: "目标约束",
	generated: "画像完成",
};
