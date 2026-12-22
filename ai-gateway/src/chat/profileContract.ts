/**
 * Deterministic profile contract. The model only fills business-semantic fields;
 * every object that reaches storage or the frontend card is assembled here so it
 * always satisfies `pickProfile` / `hasCompleteBasicProfileRecord`
 * (frontend/src/api/orchestration.ts), regardless of model quality.
 */

import { canonicalGrade, isSupportedGrade, unsupportedGradeMessage } from "./gradeContract.js";
import { FIELD_QUESTIONS, type ProfileOption, gradeOptions, registeredMajorOptions } from "./profileQuestions.js";

export { gradeYearFromCurrentGrade, isSupportedGrade, unsupportedGradeMessage } from "./gradeContract.js";

export const CONFIRMED_KEYS = [
	"current_grade",
	"major",
	"learning_stage",
	"has_clear_goal",
	"learning_method_preference",
	"learning_pace_preference",
	"content_preference",
	"need_guidance",
	"knowledge_foundation",
	"strengths",
	"weaknesses",
	"experience",
	"short_term_goal",
	"long_term_goal",
	"weekly_available_time",
	"constraints",
] as const;
export type ConfirmedKey = (typeof CONFIRMED_KEYS)[number];
export type ConfirmedInfo = Record<ConfirmedKey, string | string[]>;

/** Must come from the student's own words unless they asked for defaults. */
export const CORE_KEYS: readonly ConfirmedKey[] = [
	"current_grade",
	"major",
	"learning_stage",
	"short_term_goal",
	"weekly_available_time",
	"learning_method_preference",
];
export const SECONDARY_KEYS: readonly ConfirmedKey[] = CONFIRMED_KEYS.filter(
	(key) => !CORE_KEYS.includes(key),
);

/** 学生授权按默认补全后仍然必须由学生回答的字段。 */
export const ALWAYS_ASK_KEYS: readonly ConfirmedKey[] = ["current_grade", "major", "short_term_goal"];

export const UNKNOWN_VALUE = "未知";

/** 模型引用原话时常把标点换成半角，核对时只比较文字。 */
const wordsOnly = (text: string) => text.normalize("NFKC").replace(/[\p{P}\p{S}\s]/gu, "");

/**
 * The model judges whether the student asked for defaults; code only proves the
 * quote it cites is really in the student's message (no keyword list).
 */
export function quotesStudent(userText: string, quote: unknown): boolean {
	const cited = typeof quote === "string" ? wordsOnly(quote) : "";
	return cited.length >= 2 && wordsOnly(userText).includes(cited);
}

export function isEmpty(key: ConfirmedKey, value: unknown): boolean {
	if (key === "content_preference") {
		return !Array.isArray(value) || value.length === 0 || value.every((item) => !String(item).trim());
	}
	const text = typeof value === "string" ? value.trim() : "";
	return text === "" || text === UNKNOWN_VALUE;
}

export function emptyConfirmedInfo(): ConfirmedInfo {
	return Object.fromEntries(
		CONFIRMED_KEYS.map((key) => [key, key === "content_preference" ? [] : ""]),
	) as ConfirmedInfo;
}

/** Normalize arbitrary input into the 16-key shape (unknown keys are dropped). */
export function normalizeConfirmed(raw: unknown): ConfirmedInfo {
	const result = emptyConfirmedInfo();
	if (!raw || typeof raw !== "object") return result;
	const source = raw as Record<string, unknown>;
	for (const key of CONFIRMED_KEYS) {
		const value = source[key];
		if (key === "content_preference") {
			if (Array.isArray(value)) {
				result[key] = value.map((item) => String(item).trim()).filter(Boolean);
			} else if (typeof value === "string" && value.trim()) {
				result[key] = value.split(/[，,、；;/\s]+/).map((item) => item.trim()).filter(Boolean);
			}
		} else if (typeof value === "string") {
			result[key] = value.trim();
		}
	}
	// 统一写法，后端按同一套规则识别；识别不了的原样保留，由上层提示学生。
	result.current_grade = canonicalGrade(result.current_grade) || result.current_grade;
	return result;
}

/** Fields the incoming patch fills; empty / unknown patch values never erase data. */
export function mergeConfirmed(base: ConfirmedInfo, patch: unknown): ConfirmedInfo {
	const incoming = normalizeConfirmed(patch);
	const merged = { ...base };
	for (const key of CONFIRMED_KEYS) {
		if (!isEmpty(key, incoming[key])) merged[key] = incoming[key];
	}
	return merged;
}

export function missingKeys(confirmed: ConfirmedInfo, keys: readonly ConfirmedKey[] = CONFIRMED_KEYS): ConfirmedKey[] {
	return keys.filter((key) => isEmpty(key, confirmed[key]));
}

export function missingCoreKeys(confirmed: ConfirmedInfo): ConfirmedKey[] {
	return missingKeys(confirmed, CORE_KEYS);
}

export interface QuestionBox {
	question: string;
	options: ProfileOption[];
}

export interface CollectingProfile {
	type: "collecting";
	stage: string;
	question_mode: "question_box";
	confirmed_info: ConfirmedInfo;
	defaulted_fields: string[];
	question_md: string;
	question_box: QuestionBox;
	question_form: null;
	text: string;
}

export interface BasicProfile {
	type: "basic_profile";
	stage: "generated";
	question_mode: "question_box";
	confirmed_info: ConfirmedInfo;
	defaulted_fields: string[];
	question_md: string;
	question_box: QuestionBox;
	text: string;
	summary_text: string;
}

export function buildCollectingProfile(input: {
	confirmed: ConfirmedInfo;
	questionMd: string;
	options: ProfileOption[];
	stage: string;
	defaulted?: string[];
}): CollectingProfile {
	const question = input.questionMd.trim();
	return {
		type: "collecting",
		stage: input.stage,
		question_mode: "question_box",
		confirmed_info: input.confirmed,
		defaulted_fields: input.defaulted ?? [],
		question_md: question,
		question_box: { question, options: input.options },
		question_form: null,
		text: question,
	};
}

export const NEXT_STEP_BOX: QuestionBox = {
	question: "画像已生成，下一步要进入学习路径草案智能体吗？",
	options: [
		{
			label: "进入学习路径草案智能体",
			value: "进入学习路径草案智能体",
			description: "根据当前画像定制学习路径草案结构",
			target_fields: [],
			fills: {},
		},
		{
			label: "修改画像方向",
			value: "修改画像方向",
			description: "继续补充年级、专业、目标或偏好",
			target_fields: [],
			fills: {},
		},
	],
};

export function buildBasicProfile(input: {
	confirmed: ConfirmedInfo;
	defaulted: string[];
	summary: string;
	/** 接在总结后面的说明，只出现在回复里，不进 summary_text。 */
	note?: string;
}): BasicProfile {
	return {
		type: "basic_profile",
		stage: "generated",
		question_mode: "question_box",
		confirmed_info: input.confirmed,
		defaulted_fields: input.defaulted,
		question_md: "画像已生成，是否进入学习路径草案智能体？",
		question_box: NEXT_STEP_BOX,
		text: [input.summary, input.note].filter(Boolean).join("\n\n"),
		summary_text: input.summary,
	};
}

/** Draft carried from the stored profile (a `collecting` row or a completed one). */
export function draftFromProfile(profile: Record<string, unknown> | null): ConfirmedInfo {
	return normalizeConfirmed(profile?.confirmed_info);
}

export function isCompleteProfile(profile: Record<string, unknown> | null): boolean {
	if (profile?.type !== "basic_profile") return false;
	const confirmed = profile.confirmed_info;
	if (!confirmed || typeof confirmed !== "object") return false;
	const record = confirmed as Record<string, unknown>;
	return (
		CONFIRMED_KEYS.every((key) => Object.hasOwn(record, key)) && isSupportedGrade(record.current_grade)
	);
}

/** 注册时填写的资料：只作预填，学生确认后才写进画像。 */
export interface RegisteredAccount {
	school: string;
	major: string;
	class_name: string;
}

export function registeredMajorQuestion(account: RegisteredAccount): string {
	const school = account.school ? `${account.school}，` : "";
	return `你注册时填写的是${school}专业「${account.major}」，画像按这个专业来建立吗？`;
}

/** The single next question when the model gave nothing usable (deterministic fallback). */
export function nextQuestionCard(
	confirmed: ConfirmedInfo,
	defaulted: string[] = [],
	account: RegisteredAccount | null = null,
	order: readonly ConfirmedKey[] = CORE_KEYS,
): CollectingProfile {
	const grade = String(confirmed.current_grade ?? "").trim();
	if (grade && !isSupportedGrade(grade)) {
		return buildCollectingProfile({
			confirmed: { ...confirmed, current_grade: "" },
			questionMd: unsupportedGradeMessage(grade),
			options: gradeOptions("按这个年级继续生成画像"),
			stage: "basic_info",
			defaulted,
		});
	}
	const key = order.find((candidate) => isEmpty(candidate, confirmed[candidate]));
	if (key) {
		const preset = FIELD_QUESTIONS[key]!;
		const askMajorToo = key === "current_grade" && isEmpty("major", confirmed.major) && !account?.major;
		const confirmMajor = key === "major" && account?.major;
		return buildCollectingProfile({
			confirmed,
			questionMd: confirmMajor
				? registeredMajorQuestion(account)
				: askMajorToo
					? "为了生成基础画像，请先告诉我你的年级和专业。"
					: preset.question,
			options: confirmMajor ? registeredMajorOptions(account.major) : preset.options,
			stage: preset.stage,
			defaulted,
		});
	}
	return buildCollectingProfile({
		confirmed,
		questionMd: "核心信息已收齐，还有几项补充信息，直接告诉我，或回复“按默认帮我生成画像”。",
		options: [],
		stage: "basic_info",
		defaulted,
	});
}

/**
 * 给下游智能体看的画像：由系统补全的字段单独说明，免得被当成学生自述；
 * 测验暴露的薄弱点来自独立字段，不混进画像。
 */
export function profileForPrompt(profile: Record<string, unknown> | null, quizWeaknesses: string[] = []): string {
	const defaulted = Array.isArray(profile?.defaulted_fields) ? profile.defaulted_fields.map(String) : [];
	return [
		`学生画像：${JSON.stringify(profile?.confirmed_info ?? {})}`,
		defaulted.length > 0 ? `画像中这些字段由系统按默认或推断补全，不是学生自述，不要据此下结论：${defaulted.join("、")}` : "",
		quizWeaknessNote(quizWeaknesses),
	]
		.filter(Boolean)
		.join("\n");
}

export function quizWeaknessNote(quizWeaknesses: string[]): string {
	return quizWeaknesses.length > 0
		? `学生近期测验暴露的薄弱知识点（来自测验结果，不是学生自述）：${quizWeaknesses.join("、")}`
		: "";
}
