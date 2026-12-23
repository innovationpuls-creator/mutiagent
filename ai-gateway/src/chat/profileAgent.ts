import type { AgentTool, AgentToolResult } from "@earendil-works/pi-agent-core";
import { arr, bool, obj, opt, str } from "@earendil-works/pi-schema";
import type { HistoryMessage } from "../backendClient.js";
import type { AgentStreamHandle } from "../models/runtime.js";
import { runAgent } from "./agentRunner.js";
import {
	CONFIRMED_KEYS,
	ALWAYS_ASK_KEYS,
	CORE_KEYS,
	type ConfirmedInfo,
	type ConfirmedKey,
	type RegisteredAccount,
	SECONDARY_KEYS,
	UNKNOWN_VALUE,
	quotesStudent,
	buildBasicProfile,
	buildCollectingProfile,
	draftFromProfile,
	isEmpty,
	isSupportedGrade,
	mergeConfirmed,
	missingCoreKeys,
	missingKeys,
	nextQuestionCard,
	normalizeConfirmed,
	quizWeaknessNote,
	registeredMajorQuestion,
} from "./profileContract.js";
import { carriesAuthorization, defaultsNote, defaultsRule, fillDefaults } from "./profileDefaults.js";
import { SUPPORTED_GRADES_TEXT } from "./gradeContract.js";
import {
	FIELD_QUESTIONS,
	FREE_TEXT_OPTION,
	MAJOR_SPECIFIC_KEYS,
	MAX_MODEL_OPTIONS,
	MIN_MAJOR_OPTIONS,
	type ProfileOption,
	registeredMajorOptions,
} from "./profileQuestions.js";

/** The student may be re-asked / corrected at most this many times within one turn. */
export const MAX_SELF_CORRECTIONS = 2;

export interface ProfileOutcome {
	profile: Record<string, unknown>;
	/** The text the frontend matches against `profile.text` / `profile.summary_text`. */
	text: string;
	kind: "collecting" | "basic_profile";
	/** Patch to merge into session_state (null deletes). */
	statePatch: Record<string, unknown>;
	selfCorrections: number;
	usedFallback: boolean;
}

export interface ProfileAgentInput {
	handle: AgentStreamHandle;
	history: HistoryMessage[];
	userText: string;
	imageDataUrl?: string | null;
	/** 已保存的画像，或本会话正在补充的草稿。 */
	existingProfile: Record<string, unknown> | null;
	/** 注册资料，只作预填。 */
	account?: RegisteredAccount | null;
	/** 测验暴露的薄弱点，与画像分开传。 */
	quizWeaknesses?: string[];
	pendingFollowup: unknown;
	signal?: AbortSignal;
	emitProgress: (message: string) => void;
}

const EDITABLE_PARTIAL = Object.fromEntries(
	CONFIRMED_KEYS.map((key) => [key, opt(key === "content_preference" ? arr(str()) : str())]),
);

function toolResult(text: string, extra: Partial<AgentToolResult<unknown>> = {}): AgentToolResult<unknown> {
	return { content: [{ type: "text", text }], details: undefined, ...extra };
}

function sanitizeOptions(raw: unknown, field: ConfirmedKey | undefined): ProfileOption[] {
	if (!Array.isArray(raw)) return [];
	const options: ProfileOption[] = [];
	for (const item of raw) {
		if (options.length >= MAX_MODEL_OPTIONS) break;
		if (!item || typeof item !== "object") continue;
		const record = item as Record<string, unknown>;
		const label = typeof record.label === "string" ? record.label.trim() : "";
		// “其他”由系统统一补在最后；重复的选项只留一个。
		if (!label || label === FREE_TEXT_OPTION.label || options.some((option) => option.label === label)) continue;
		const value = typeof record.value === "string" && record.value.trim() ? record.value.trim() : label;
		const description = typeof record.description === "string" ? record.description.trim() : "";
		options.push({
			label,
			value,
			description,
			target_fields: field ? [field] : [],
			fills: field ? { [field]: field === "content_preference" ? [value] : value } : {},
		});
	}
	return options.length > 0 ? [...options, FREE_TEXT_OPTION] : [];
}

function isFilled(value: unknown): boolean {
	if (Array.isArray(value)) return value.length > 0;
	const text = String(value ?? "").trim();
	return text !== "" && text !== UNKNOWN_VALUE;
}

/**
 * 学生点选了上一轮追问的选项时，直接把它记进画像，而不是指望模型再提取一遍：
 * 否则模型漏记就会把同一个问题再问一次。
 */
export function applyPendingOptionAnswer(
	draft: ConfirmedInfo,
	pendingFollowup: unknown,
	userText: string,
): ConfirmedInfo {
	const field = pendingField(pendingFollowup);
	if (!field) return draft;
	const answer = userText.trim();
	const asked = sanitizeOptions((pendingFollowup as { options?: unknown }).options, field);
	const option = [...asked, ...(FIELD_QUESTIONS[field]?.options ?? [])].find(
		(item) => item.target_fields.length > 0 && (item.label === answer || item.value === answer),
	);
	return option ? mergeConfirmed(draft, option.fills) : draft;
}

function isKey(value: unknown): value is ConfirmedKey {
	return typeof value === "string" && (CONFIRMED_KEYS as readonly string[]).includes(value);
}

function pendingField(pendingFollowup: unknown): ConfirmedKey | undefined {
	const field = (pendingFollowup as { field?: unknown } | null | undefined)?.field;
	return isKey(field) ? field : undefined;
}

function keyList(raw: unknown): ConfirmedKey[] {
	return Array.isArray(raw) ? [...new Set(raw.filter(isKey))] : [];
}

export function buildProfileSystemPrompt(input: {
	draft: ConfirmedInfo;
	pendingFollowup: unknown;
	quizWeaknesses?: string[];
	account?: RegisteredAccount | null;
}): string {
	const { account } = input;
	return [
		"你是 OneTree 学习平台的「画像智能体」，负责通过自然对话为大学生建立学习画像。",
		"你只能通过两个工具推进：",
		"- ask_profile_question：本轮信息还不够时，保存已提取到的字段，并向学生提出【一个】追问。",
		"- save_student_profile：16 个字段全部确认后，保存完整画像。",
		"",
		"规则：",
		"1. 每一轮必须以调用且仅调用一个工具结束，不要只回复文字。",
		"2. 只记录学生真实表达过的信息，不得编造；学生没说的字段不要写进 partial_confirmed。",
		`3. 核心字段（${CORE_KEYS.join("、")}）必须来自学生的真实表达（学生授权按默认补全时见第 6 条）；次要字段（${SECONDARY_KEYS.join("、")}）学生未提及时可以合理推断，但必须在 defaulted_fields 中列出。`,
		`4. 年级支持${SUPPORTED_GRADES_TEXT}（写成“大一”…“大五”或“专科一年级”…“专科三年级”）。研究生、高中等不在范围内——不要换算成本科年级保存，改调 ask_profile_question 说明并请学生确认年级。学生只说升了年级或改某一项时，只改那一项，其余沿用草稿，信息齐全就直接 save_student_profile。`,
		`5. 追问尽量针对缺口最大的核心字段，并把 field 设为该字段名。${MAJOR_SPECIFIC_KEYS.join("、")} 这几项的选项因专业而异：必须在 options 里给出 ${MIN_MAJOR_OPTIONS}-${MAX_MODEL_OPTIONS} 个贴合学生专业的选项（例如问知识基础，护理学可以有“学过人体解剖学”，法学可以有“学过民法总论”，机械可以有“会看工程图”），不要套用别的专业。其他字段系统有标准选项，不要自己编。`,
		defaultsRule(carriesAuthorization(input.pendingFollowup)),
		"7. 工具返回错误时，按错误原因修正后重试；无法修正就改为向学生追问。",
		"",
		`当前已记录的画像草稿（空字符串/空数组表示还未确认）：\n${JSON.stringify(input.draft, null, 2)}`,
		input.pendingFollowup
			? `上一轮的待回答追问：${JSON.stringify(input.pendingFollowup)}`
			: "",
		account?.major && isEmpty("major", input.draft.major)
			? `学生注册时填写：学校「${account.school}」，专业「${account.major}」。这还没有经过学生确认：不要从头问专业，需要时把 field 设为 major，请学生确认是否按这个专业；学生确认或说了别的专业后再写入 major。`
			: "",
		quizWeaknessNote(input.quizWeaknesses ?? []),
	]
		.filter((line) => line !== "")
		.join("\n");
}

/** 之前由系统补全、学生至今没有改过的字段；更新画像时继续标记为默认。 */
function carriedDefaults(profile: Record<string, unknown> | null, confirmed: ConfirmedInfo): ConfirmedKey[] {
	const before = draftFromProfile(profile);
	return keyList(profile?.defaulted_fields).filter(
		(key) => JSON.stringify(before[key]) === JSON.stringify(confirmed[key]),
	);
}

export async function runProfileAgent(input: ProfileAgentInput): Promise<ProfileOutcome> {
	const account = input.account ?? null;
	// 上一轮已经请学生确认过注册专业：没确认就改为直接问，不重复同一句。
	const unconfirmedAccount = pendingField(input.pendingFollowup) === "major" ? null : account;
	const inherited = (confirmed: ConfirmedInfo) => carriedDefaults(input.existingProfile, confirmed);
	let askedForOptions = false;
	// 授权由学生的原话取得，本次画像收集期间一直有效。
	let authorized = carriesAuthorization(input.pendingFollowup);
	const authorize = (quote: unknown) => (authorized ||= quotesStudent(input.userText, quote));
	let draft = applyPendingOptionAnswer(
		draftFromProfile(input.existingProfile),
		input.pendingFollowup,
		input.userText,
	);
	let outcome: ProfileOutcome | undefined;
	let corrections = 0;

	const record = (value: ProfileOutcome) => {
		outcome = value;
	};

	const askSchema = obj({
			partial_confirmed: obj(EDITABLE_PARTIAL, { open: false }),
			missing_fields: opt(arr(str())),
			question_md: str(),
			defaults_quote: opt(str()),
			field: opt(str()),
			options: opt(
				arr(obj({ label: str(), value: opt(str()), description: opt(str()) })),
			),
		});
	const askTool: AgentTool<typeof askSchema> = {
		name: "ask_profile_question",
		label: "追问画像信息",
		description:
			"保存本轮提取到的画像字段并向学生提出一个追问（需要学生点选或输入）。信息不足、年级不合法、或需要澄清时调用。",
		parameters: askSchema,
		async execute(_id, params): Promise<AgentToolResult<unknown>> {
			const quote = String(params.defaults_quote ?? "").trim();
			if (quote && !authorize(quote)) {
				corrections += 1;
				return toolResult("defaults_quote 不是学生本轮消息里的原话。学生确实授权了就逐字引用；没有授权就不要填这一项。", { isError: true });
			}
			const incoming = normalizeConfirmed(params.partial_confirmed);
			let merged = mergeConfirmed(draft, incoming);
			const grade = String(merged.current_grade ?? "").trim();
			// Never persist an unsupported grade; replace the model's question with the
			// deterministic grade prompt so the student always sees the real reason.
			if (grade && !isSupportedGrade(grade)) {
				merged = { ...merged, current_grade: "" };
				const card = nextQuestionCard({ ...merged, current_grade: grade }, [], unconfirmedAccount);
				return finishCollecting(card.confirmed_info, card.question_md, card.question_box.options, card.stage, ["current_grade"], "current_grade");
			}
			const rawField: unknown = params.field;
			const field = isKey(rawField) ? rawField : undefined;
			const needed = missingKeys(merged, ALWAYS_ASK_KEYS);
			if (authorized && !(field && needed.includes(field))) {
				draft = merged;
				corrections += 1;
				return toolResult(
					needed.length > 0
						? `学生已授权按默认补全，不要追问其他信息。现在只缺 ${needed.join("、")}，请把 field 设为其中一项再追问。`
						: "学生已授权按默认补全，年级、专业和近期目标也已齐全，不要再追问。请调用 save_student_profile，并将 use_defaults 设为 true。",
					{ isError: true },
				);
			}
			const preset = field ? FIELD_QUESTIONS[field] : undefined;
			if (field && isFilled(draft[field]) && !isFilled(incoming[field]) && !inherited(draft).includes(field)) {
				corrections += 1;
				return toolResult(
					`字段 ${field} 学生已经确认为「${String(draft[field])}」，不要重复追问。请改问其它仍为空的核心字段；若信息已齐全，调用 save_student_profile。`,
					{ isError: true },
				);
			}
			const customOptions = sanitizeOptions(params.options, field);
			// 选项数含末尾的“其他”。只退回一次：模型仍给不出时用与学科无关的兜底选项。
			if (field && MAJOR_SPECIFIC_KEYS.includes(field) && customOptions.length <= MIN_MAJOR_OPTIONS && !askedForOptions) {
				askedForOptions = true;
				return toolResult(
					`${field} 的选项因专业而异，请按学生的专业「${String(merged.major) || "未确认"}」在 options 里给出 ${MIN_MAJOR_OPTIONS}-${MAX_MODEL_OPTIONS} 个互不重复的选项后重新提交。`,
					{ isError: true },
				);
			}
			const confirmMajor = field === "major" && !merged.major && unconfirmedAccount?.major;
			const options = confirmMajor
				? registeredMajorOptions(unconfirmedAccount.major)
				: customOptions.length > 0
					? customOptions
					: (preset?.options ?? []);
			const question = confirmMajor
				? registeredMajorQuestion(unconfirmedAccount)
				: String(params.question_md ?? "").trim() || preset?.question || "请补充一下画像信息。";
			const stage = !merged.current_grade || !merged.major ? "basic_info" : (preset?.stage ?? "learning_preference");
			return finishCollecting(merged, question, options, stage, Array.isArray(params.missing_fields) ? params.missing_fields : [], field);
		},
	};

	function finishCollecting(
		confirmed: ConfirmedInfo,
		question: string,
		options: ProfileOption[],
		stage: string,
		missing: string[],
		field?: ConfirmedKey,
	): AgentToolResult<unknown> {
		const profile = buildCollectingProfile({
			confirmed,
			questionMd: question,
			options,
			stage,
			defaulted: inherited(confirmed),
		});
		draft = confirmed;
		record({
			profile: profile as unknown as Record<string, unknown>,
			text: profile.text,
			kind: "collecting",
			statePatch: { pending_profile_followup: followupState(missing, question, field, options, authorized) },
			selfCorrections: corrections,
			usedFallback: false,
		});
		return toolResult("已向学生提出追问，等待学生回复。", { terminate: true });
	}

	const saveSchema = obj({
			// Fields stay optional at the schema level: our validator names exactly what is missing.
			confirmed_info: obj(EDITABLE_PARTIAL),
			summary_text: str(),
			use_defaults: opt(bool()),
			defaults_quote: opt(str()),
			defaulted_fields: opt(arr(str())),
		});
	const saveTool: AgentTool<typeof saveSchema> = {
		name: "save_student_profile",
		label: "保存学习画像",
		description:
			"16 个字段全部确认后保存完整画像。字段缺失、年级不支持、核心字段无来源时会返回错误，请按错误修正。",
		parameters: saveSchema,
		async execute(_id, params): Promise<AgentToolResult<unknown>> {
			const fail = (reason: string): AgentToolResult<unknown> => {
				corrections += 1;
				return toolResult(reason, { isError: true });
			};
			const known = draft;
			const confirmed = mergeConfirmed(known, params.confirmed_info);
			// Keep whatever the student really told us even if this save is rejected.
			draft = confirmed;
			const defaulted = keyList(params.defaulted_fields);
			if (!isSupportedGrade(confirmed.current_grade)) {
				return fail(
					`current_grade「${confirmed.current_grade || "空"}」不在支持范围（支持${SUPPORTED_GRADES_TEXT}）。请调用 ask_profile_question 向学生确认年级，不要保存。`,
				);
			}
			const wantsDefaults = params.use_defaults === true;
			if (wantsDefaults && !authorize(params.defaults_quote)) {
				return fail(
					"use_defaults 需要学生在本轮消息里明确要求按默认补全，并在 defaults_quote 里逐字引用那句原话；找不到这样的原话，use_defaults 必须为 false。请改为追问缺失字段。",
				);
			}
			const studentOnly = authorized ? ALWAYS_ASK_KEYS : CORE_KEYS;
			const coreDefaulted = defaulted.filter((key) => studentOnly.includes(key));
			if (coreDefaulted.length > 0) {
				// 模型自己承认是推断的年级、专业或目标，不能留在草稿里当成学生说的。
				if (authorized) for (const key of coreDefaulted) draft = { ...draft, [key]: known[key] };
				return fail(
					`核心字段 ${coreDefaulted.join("、")} 必须来自学生的真实表达，不能标记为默认。请调用 ask_profile_question 追问。`,
				);
			}
			// Fill what the student asked us to default; only secondary fields otherwise.
			const { filled, added } = authorized ? fillDefaults(confirmed) : { filled: confirmed, added: [] };
			const stillMissing = missingKeys(filled);
			if (stillMissing.length > 0) {
				const coreMissing = missingCoreKeys(filled);
				return fail(
					`以下字段仍为空或未知：${stillMissing.join("、")}。${
						coreMissing.length > 0
							? `其中核心字段 ${coreMissing.join("、")} 请调用 ask_profile_question 向学生追问。`
							: "次要字段可以根据对话合理推断并列入 defaulted_fields，或继续追问。"
					}`,
				);
			}
			if (Object.values(filled).some((value) => value === UNKNOWN_VALUE)) {
				return fail(`字段值不能是「${UNKNOWN_VALUE}」。`);
			}
			const summary = String(params.summary_text ?? "").trim();
			if (!summary) return fail("summary_text 不能为空，请用一两句话总结学生画像。");
			draft = filled;
			record(
				completedOutcome({
					confirmed: filled,
					defaulted: [...new Set([...defaulted, ...added, ...inherited(filled)])],
					summary,
					corrections,
					authorized,
				}),
			);
			return toolResult("画像已保存。", { terminate: true });
		},
	};

	await runAgent({
		handle: input.handle,
		systemPrompt: buildProfileSystemPrompt({
			draft,
			pendingFollowup: input.pendingFollowup,
			quizWeaknesses: input.quizWeaknesses,
			account,
		}),
		tools: [askTool, saveTool],
		history: input.history,
		userText: input.userText,
		imageDataUrl: input.imageDataUrl,
		signal: input.signal,
		onToolStart: (name) => input.emitProgress(name === "save_student_profile" ? "正在校验并保存学习画像" : "正在整理需要向你确认的信息"),
		shouldStop: () => outcome !== undefined || corrections > MAX_SELF_CORRECTIONS,
	});

	return outcome ?? fallbackOutcome(draft, corrections, inherited(draft), unconfirmedAccount, authorized);
}

function completedOutcome(input: {
	confirmed: ConfirmedInfo;
	defaulted: ConfirmedKey[];
	summary: string;
	corrections: number;
	authorized: boolean;
	usedFallback?: boolean;
}): ProfileOutcome {
	const { confirmed, defaulted, summary } = input;
	const profile = buildBasicProfile({
		confirmed,
		defaulted,
		summary,
		note: input.authorized ? defaultsNote(defaulted) : "",
	});
	return {
		profile: profile as unknown as Record<string, unknown>,
		text: profile.text,
		kind: "basic_profile",
		statePatch: { pending_profile_followup: null },
		selfCorrections: input.corrections,
		usedFallback: input.usedFallback ?? false,
	};
}

/** 记下问了哪个字段、给了哪些选项，下一轮学生点选时才能直接记录。 */
function followupState(
	missing: string[],
	question: string,
	field: ConfirmedKey | undefined,
	options: ProfileOption[],
	authorized: boolean,
): Record<string, unknown> {
	const choices = options
		.filter((option) => option.target_fields.length > 0)
		.map(({ label, value }) => ({ label, value }));
	return {
		missing_fields: missing,
		question,
		...(field ? { field } : {}),
		...(authorized ? { defaults_authorized: true } : {}),
		...(choices.length > 0 ? { options: choices } : {}),
	};
}

/** The model produced no valid terminal tool call (or exhausted its corrections). */
function fallbackOutcome(
	draft: ConfirmedInfo,
	corrections: number,
	inherited: ConfirmedKey[],
	account: RegisteredAccount | null,
	authorized: boolean,
): ProfileOutcome {
	const askable = authorized ? ALWAYS_ASK_KEYS : CORE_KEYS;
	if (authorized && isSupportedGrade(draft.current_grade) && missingKeys(draft, askable).length === 0) {
		// 学生已经授权，必答项也齐了：直接补全保存，不因模型出错再问一轮。
		const { filled, added } = fillDefaults(draft);
		return completedOutcome({
			confirmed: filled,
			defaulted: [...new Set([...added, ...inherited])],
			summary: `${filled.current_grade}，${filled.major}专业，近期目标：${filled.short_term_goal}。`,
			corrections,
			authorized,
			usedFallback: true,
		});
	}
	const card = nextQuestionCard(draft, inherited, account, askable);
	const missing = missingKeys(card.confirmed_info, askable);
	const followup = followupState(missing, card.text, missing[0], card.question_box.options, authorized);
	return {
		profile: card as unknown as Record<string, unknown>,
		text: card.text,
		kind: "collecting",
		statePatch: { pending_profile_followup: followup },
		selfCorrections: corrections,
		usedFallback: true,
	};
}
