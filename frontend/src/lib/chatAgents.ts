/**
 * 对话流里的智能体名与数据更新类型，唯一的一份。
 * 与网关共用 contracts/internal/chat-agents.json 核对，改名时两边一起改。
 */
export const CHAT_AGENTS = {
	profile: "profile_agent",
	intake: "learning_path_intake",
	path: "learning_path_agent",
	outline: "course_knowledge",
	resources: "course_resources",
} as const;

export const CHAT_AGENT_LABELS: Readonly<Record<string, string>> = {
	[CHAT_AGENTS.profile]: "画像智能体",
	[CHAT_AGENTS.intake]: "课程草案智能体",
	[CHAT_AGENTS.path]: "学习路径智能体",
	[CHAT_AGENTS.outline]: "课程大纲智能体",
	[CHAT_AGENTS.resources]: "课程资源智能体",
};

/** 内容已保存到服务器的通知；页面据此刷新，不看回复文案。 */
export const GENERATED_UPDATES = {
	profile: "profile_saved",
	learning_path: "learning_path_generated",
	course_outline: "course_knowledge_generated",
} as const;
