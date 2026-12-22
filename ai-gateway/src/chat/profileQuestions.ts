/** 画像追问用的题目、固定选项和默认值；全部与学科无关。 */

import { JUNIOR_GRADES, UNDERGRADUATE_GRADES } from "./gradeContract.js";
import type { ConfirmedKey } from "./profileContract.js";

export const FREE_TEXT_VALUE = "__free_text__";

export interface ProfileOption {
	label: string;
	value: string;
	description: string;
	target_fields: string[];
	fills: Record<string, string | string[]>;
}

export const FREE_TEXT_OPTION: ProfileOption = {
	label: "其他",
	value: FREE_TEXT_VALUE,
	description: "以上都不符合，我来输入",
	target_fields: [],
	fills: {},
};

function fieldOption(
	field: ConfirmedKey,
	label: string,
	description: string,
	value = label,
): ProfileOption {
	return {
		label,
		value,
		description,
		target_fields: [field],
		fills: { [field]: field === "content_preference" ? [value] : value },
	};
}

interface FieldQuestion {
	question: string;
	stage: "basic_info" | "learning_preference" | "ability_basis" | "goal_constraint";
	options: ProfileOption[];
}

export const gradeOptions = (description: string): ProfileOption[] => [
	...[...UNDERGRADUATE_GRADES, ...JUNIOR_GRADES].map((grade) =>
		fieldOption("current_grade", `我是${grade}`, description, grade),
	),
	FREE_TEXT_OPTION,
];

/** 学生注册时填过专业：先让学生确认，不从头再问。 */
export const registeredMajorOptions = (major: string): ProfileOption[] => [
	fieldOption("major", `是，${major}`, "按注册时填写的专业建立画像", major),
	FREE_TEXT_OPTION,
];

/**
 * 选项因专业而异的字段：由模型按学生已确认的专业给出，程序只校验数量和格式。
 * FIELD_QUESTIONS 里对应的选项与学科无关，只在模型没给时兜底。
 */
export const MAJOR_SPECIFIC_KEYS: readonly ConfirmedKey[] = [
	"knowledge_foundation",
	"strengths",
	"weaknesses",
	"long_term_goal",
];
export const MIN_MAJOR_OPTIONS = 3;
export const MAX_MODEL_OPTIONS = 4;

/** Standard preset options; every one of them must make sense for any major. */
export const FIELD_QUESTIONS: Partial<Record<ConfirmedKey, FieldQuestion>> = {
	current_grade: {
		question: "为了生成基础画像，请先告诉我你的年级。",
		stage: "basic_info",
		options: gradeOptions("先确认年级，再继续补充其他信息"),
	},
	major: {
		question: "为了生成基础画像，请先告诉我你的专业。",
		stage: "basic_info",
		options: [],
	},
	learning_stage: {
		question: "你目前的学习阶段是？",
		stage: "learning_preference",
		options: [
			fieldOption("learning_stage", "有基础", "已学过相关课程，有一定基础"),
			fieldOption("learning_stage", "刚入门", "刚开始接触这个领域"),
			fieldOption("learning_stage", "项目实践", "有过实践经历，想进一步提升"),
			fieldOption("learning_stage", "准备就业", "即将毕业，以就业为导向"),
			FREE_TEXT_OPTION,
		],
	},
	has_clear_goal: {
		question: "你的学习目标清晰吗？",
		stage: "learning_preference",
		options: [
			fieldOption("has_clear_goal", "目标明确", "清楚自己要学什么", "是"),
			fieldOption("has_clear_goal", "大致有方向", "知道大方向，细节待定"),
			fieldOption("has_clear_goal", "还没想好", "需要帮助探索方向", "否"),
			FREE_TEXT_OPTION,
		],
	},
	learning_method_preference: {
		question: "你偏好哪种学习方式？",
		stage: "learning_preference",
		options: [
			fieldOption("learning_method_preference", "项目驱动学习", "通过完成任务和作品来学"),
			fieldOption("learning_method_preference", "系统课程学习", "按课程体系系统学习"),
			fieldOption("learning_method_preference", "AI 交互式学习", "通过与 AI 对话来学习"),
			fieldOption("learning_method_preference", "刷题巩固", "通过大量练习来掌握"),
			FREE_TEXT_OPTION,
		],
	},
	learning_pace_preference: {
		question: "你希望什么学习节奏？",
		stage: "learning_preference",
		options: [
			fieldOption("learning_pace_preference", "每天少量", "每天 1-2 小时"),
			fieldOption("learning_pace_preference", "周末集中", "周末集中学习"),
			fieldOption("learning_pace_preference", "按阶段推进", "按学习阶段灵活安排"),
			fieldOption("learning_pace_preference", "高强度冲刺", "短期内集中大量学习"),
			FREE_TEXT_OPTION,
		],
	},
	content_preference: {
		question: "你偏好什么内容形式？",
		stage: "learning_preference",
		options: [
			fieldOption("content_preference", "文档为主", "喜欢阅读文档学习", "文档"),
			fieldOption("content_preference", "视频为主", "喜欢看视频学习", "视频"),
			fieldOption("content_preference", "动手练习为主", "喜欢边练边学", "动手练习"),
			fieldOption("content_preference", "案例为主", "喜欢通过完整案例学习", "案例"),
			FREE_TEXT_OPTION,
		],
	},
	need_guidance: {
		question: "你需要什么程度的引导？",
		stage: "learning_preference",
		options: [
			fieldOption("need_guidance", "需要强引导", "希望有详细步骤指导"),
			fieldOption("need_guidance", "需要轻量提醒", "偶尔需要关键节点提醒"),
			fieldOption("need_guidance", "更喜欢自主探索", "自己摸索为主"),
			FREE_TEXT_OPTION,
		],
	},
	knowledge_foundation: {
		question: "你目前的知识基础是什么？",
		stage: "ability_basis",
		options: [
			fieldOption("knowledge_foundation", "零基础", "还没有学过相关课程"),
			fieldOption("knowledge_foundation", "学过入门课程", "了解基本概念"),
			fieldOption("knowledge_foundation", "学过专业核心课程", "主要内容掌握较好"),
			FREE_TEXT_OPTION,
		],
	},
	strengths: {
		question: "你的优势是什么？",
		stage: "ability_basis",
		options: [
			fieldOption("strengths", "动手能力强", "善于把想法做出来"),
			fieldOption("strengths", "学习能力强", "能快速掌握新知识"),
			fieldOption("strengths", "逻辑思维好", "善于分析和拆解问题"),
			FREE_TEXT_OPTION,
		],
	},
	weaknesses: {
		question: "你的薄弱点是什么？",
		stage: "ability_basis",
		options: [
			fieldOption("weaknesses", "缺少实践经验", "理论学过但动手少"),
			fieldOption("weaknesses", "缺少系统训练", "知识比较零散"),
			fieldOption("weaknesses", "独立解决问题较难", "遇到问题不知从何入手"),
			FREE_TEXT_OPTION,
		],
	},
	experience: {
		question: "你有什么相关经验？",
		stage: "ability_basis",
		options: [
			fieldOption("experience", "有课程实践经验", "做过课程设计、实验或大作业"),
			fieldOption("experience", "有实习经验", "参加过实习或见习"),
			fieldOption("experience", "有个人作品或项目", "自己独立完成过"),
			FREE_TEXT_OPTION,
		],
	},
	short_term_goal: {
		question: "你的近期目标是什么？",
		stage: "learning_preference",
		options: [
			fieldOption("short_term_goal", "找工作", "以就业为近期目标"),
			fieldOption("short_term_goal", "考研", "以考研为近期目标"),
			fieldOption("short_term_goal", "提升能力", "以提升专业能力为目标"),
			fieldOption("short_term_goal", "完成一个项目", "做出一份完整的作品"),
			FREE_TEXT_OPTION,
		],
	},
	long_term_goal: {
		question: "你的长期目标是什么？",
		stage: "goal_constraint",
		options: [
			fieldOption("long_term_goal", "从事本专业工作", "毕业后进入相关行业"),
			fieldOption("long_term_goal", "继续深造", "读研或进一步学习"),
			fieldOption("long_term_goal", "还没想好", "先学着再说"),
			FREE_TEXT_OPTION,
		],
	},
	weekly_available_time: {
		question: "每周可投入多少时间学习？",
		stage: "learning_preference",
		options: [
			fieldOption("weekly_available_time", "每周 6-10 小时", "中等投入"),
			fieldOption("weekly_available_time", "每周 10-15 小时", "较高投入"),
			fieldOption("weekly_available_time", "每周 15 小时以上", "高强度投入"),
			FREE_TEXT_OPTION,
		],
	},
	constraints: {
		question: "你有什么主要约束或限制？",
		stage: "goal_constraint",
		options: [
			fieldOption("constraints", "平时课程多", "学期中时间紧张"),
			fieldOption("constraints", "缺少指导", "没有合适的引路人"),
			fieldOption("constraints", "没有特别约束", "时间精力都比较充裕"),
			FREE_TEXT_OPTION,
		],
	},
};

/** 默认值里表示“学生没说”的写法；下游据 defaulted_fields 识别，不当作学生自述。 */
export const UNSTATED = "尚未确认";

/** Neutral fallbacks for secondary fields when the student asked for defaults. */
export const SECONDARY_DEFAULTS: Record<string, string | string[]> = {
	has_clear_goal: "大致有方向",
	learning_pace_preference: "按阶段推进",
	content_preference: ["文档", "案例"],
	need_guidance: "需要轻量提醒",
	knowledge_foundation: UNSTATED,
	strengths: UNSTATED,
	weaknesses: UNSTATED,
	experience: UNSTATED,
	long_term_goal: UNSTATED,
	constraints: UNSTATED,
};

export const CORE_DEFAULTS: Record<string, string> = {
	learning_stage: UNSTATED,
	learning_method_preference: "系统课程学习",
	short_term_goal: "学好本学年的专业课程",
	weekly_available_time: "每周 6-10 小时",
};
