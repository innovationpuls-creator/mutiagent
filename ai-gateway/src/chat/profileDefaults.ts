/** 学生授权“其余按默认补全”之后的规则：哪些仍要问、怎么补、怎么告诉学生。 */

import {
	ALWAYS_ASK_KEYS,
	type ConfirmedInfo,
	type ConfirmedKey,
	missingKeys,
} from "./profileContract.js";
import { DEFAULT_VALUES } from "./profileQuestions.js";

const FIELD_LABELS: Record<ConfirmedKey, string> = {
	current_grade: "年级",
	major: "专业",
	learning_stage: "学习阶段",
	has_clear_goal: "目标清晰度",
	learning_method_preference: "学习方式",
	learning_pace_preference: "学习节奏",
	content_preference: "内容形式",
	need_guidance: "引导程度",
	knowledge_foundation: "知识基础",
	strengths: "优势",
	weaknesses: "薄弱点",
	experience: "相关经验",
	short_term_goal: "近期目标",
	long_term_goal: "长期目标",
	weekly_available_time: "每周时间",
	constraints: "限制条件",
};

/** 授权记在待回答的追问里：画像保存时随追问一起清除，收集期间一直有效。 */
export function carriesAuthorization(pendingFollowup: unknown): boolean {
	return (pendingFollowup as { defaults_authorized?: unknown } | null | undefined)?.defaults_authorized === true;
}

/** 补上仍为空的字段；年级、专业和目标没有默认值，留给调用方追问。 */
export function fillDefaults(confirmed: ConfirmedInfo): { filled: ConfirmedInfo; added: ConfirmedKey[] } {
	const added = missingKeys(confirmed).filter((key) => DEFAULT_VALUES[key] !== undefined);
	const values = Object.fromEntries(added.map((key) => [key, DEFAULT_VALUES[key]]));
	return { filled: { ...confirmed, ...values }, added };
}

export function defaultsNote(defaulted: readonly ConfirmedKey[]): string {
	return defaulted.length > 0
		? `以下信息是按默认填的，可以随时改：${defaulted.map((key) => FIELD_LABELS[key]).join("、")}。`
		: "";
}

/** 提示词里的授权规则，与上面的校验用同一份字段名单。 */
export function defaultsRule(authorized: boolean): string {
	const always = ALWAYS_ASK_KEYS.join("、");
	return [
		"6. 默认补全：学生在【本轮消息】里明确表示“按你的建议来 / 其余按默认 / 不想再回答”时，视为授权。把学生原话中表达这一意思的片段逐字复制到 defaults_quote（系统会核对它确实出现在本轮消息里）；学生只是回答问题，或提到“默认”作他用时不算授权。",
		`   - 授权后只有 ${always} 缺失时才能继续追问，一次问一项；其余字段一律不再追问或请学生确认。这三项不能用默认值，也不能列入 defaulted_fields。`,
		"   - 这三项齐全就直接调用 save_student_profile，并将 use_defaults 设为 true：其余字段按已知情况给出合理的值，凡是学生没有亲口说过的都列入 defaulted_fields；没有依据的留空，由系统填默认值。",
		"   - 上一轮在请学生确认注册专业时，学生用授权的话回应视为同意，把该专业写入 major。",
		"   - 哪些字段按默认填写由系统在回复末尾说明，summary_text 里不要写。",
		authorized
			? "   - 学生此前已经授权，本次收集期间一直有效：本轮不需要再给 defaults_quote，也不要再征求同意。"
			: "",
	]
		.filter(Boolean)
		.join("\n");
}
