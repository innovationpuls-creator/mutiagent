import type { AgentTool, AgentToolResult } from "@earendil-works/pi-agent-core";
import { obj, opt, str } from "@earendil-works/pi-schema";
import type { ChatContext, HistoryMessage, LearningOverview } from "../backendClient.js";
import type { AgentStreamHandle } from "../models/runtime.js";
import { modelAcceptsImages, runAgent } from "./agentRunner.js";
import { intakeStatusOf, readIntake } from "./intakeContract.js";
import { isCompleteProfile } from "./profileContract.js";
import { type PendingRegeneration, readPendingRegeneration } from "./resourceAgent.js";
import type { Emit } from "./types.js";

export type Stage = "A" | "B" | "C";

export type Handoff =
	| { kind: "profile_agent"; reason: string }
	| { kind: "intake"; reason: string }
	| { kind: "outline"; courseRef: string; reason: string; confirmedImpact?: string }
	| { kind: "resources"; chapterRef: string; reason: string }
	/** 学生回答了重新生成的侧重点；`focus` 为空表示没读出来。 */
	| { kind: "regeneration_focus"; pending: PendingRegeneration; focus: string; reason: string }
	/** 学生选择按原侧重点接着完成。 */
	| { kind: "regeneration_resume"; pending: PendingRegeneration; reason: string };

/** 等学生确认的大纲重写，存在会话状态 `pending_outline_rebuild`。 */
export interface PendingOutlineRebuild {
	course_id: string;
	course_name: string;
	fingerprint: string;
}

export function readPendingRebuild(raw: unknown): PendingOutlineRebuild | null {
	if (!raw || typeof raw !== "object") return null;
	const { course_id, course_name, fingerprint } = raw as Record<string, unknown>;
	if (typeof course_id !== "string" || typeof fingerprint !== "string" || !course_id || !fingerprint) return null;
	return { course_id, course_name: String(course_name ?? ""), fingerprint };
}

export interface StageInfo {
	stage: Stage;
	hasProfile: boolean;
	hasPaths: boolean;
	hasOutline: boolean;
}

export function stageOf(context: Pick<ChatContext, "profile" | "year_learning_paths" | "course_knowledge">): StageInfo {
	const hasProfile = isCompleteProfile(context.profile);
	const hasPaths = Boolean(context.year_learning_paths && Object.keys(context.year_learning_paths).length > 0);
	const hasOutline = Boolean(context.course_knowledge);
	// Stage B/C need a complete profile; paths without one cannot be acted on.
	const stage: Stage = !hasProfile ? "A" : hasPaths ? "C" : "B";
	return { stage, hasProfile, hasPaths, hasOutline };
}

/** Tool names a stage may use. Pure function: the gate is data, not prompt text. */
export function gatedToolNames(info: StageInfo): string[] {
	const names = ["delegate_profile_agent"];
	if (info.stage === "A") return names;
	names.push("delegate_learning_path_intake", "get_student_progress_summary");
	if (info.stage === "B") return names;
	names.push("get_learning_path", "get_course_outline", "delegate_course_knowledge");
	if (info.hasOutline) names.push("delegate_course_resources");
	return names;
}

const REASON = obj({ reason: opt(str()) });
const OUTLINE_ARGS = obj({ course_ref: opt(str()), reason: opt(str()) });
const RESOURCE_ARGS = obj({ chapter_section_id: opt(str()), reason: opt(str()) });
const FOCUS_ARGS = obj({ focus: opt(str()) });
const NO_ARGS = obj({});

const STAGE_HINT: Record<Stage, string> = {
	A: "学生还没有完整的学习画像。你本轮只能通过 delegate_profile_agent 推进（学生要路径/大纲/资源时，也先引导完善画像），或者直接回答简单的闲聊/学习问题。",
	B: "学生已有完整画像，但还没有按年学习路径。可以委派学习路径草案智能体，或查询进度，也可以直接回答学习问题。",
	C: "学生已有画像与学习路径。查询类问题请调用只读工具拿真实数据再回答；需要生成/调整时委派对应智能体。",
};

/** 待回答的侧重点只在能生成资源的阶段有意义。 */
function openRegeneration(info: StageInfo, context: ChatContext): PendingRegeneration | null {
	return info.stage === "C" ? readPendingRegeneration(context.session_state.pending_leaf_regeneration) : null;
}

function regenerationNote(pending: PendingRegeneration, imageUnseen: boolean): string {
	return [
		`注意：已问学生重新生成第 ${pending.chapter_section_id} 章时要侧重哪里，正在等回答。先判断这条消息（包括图片里的内容）是在回答这个问题，还是在说别的事。`,
		"在回答时调用 answer_regeneration_focus，focus 只写学生自己提出的要求（包括前面对话里对这一章说过的），不要替学生补充；读不出具体要求时 focus 留空，由系统请学生说明。",
		pending.unfinished ? "这一章有一次没完成的重新生成；只有学生明确要接着完成时才调用 resume_regeneration。" : "",
		"在说别的事时照常处理那件事，不要调用上述工具。",
		imageUnseen ? "这条消息附了图片，但当前模型看不到图片；要求只写在图片里时，按读不出处理。" : "",
	].join("");
}

export function buildSupervisorPrompt(info: StageInfo, context: ChatContext, imageUnseen = false): string {
	const followup = context.session_state.pending_profile_followup;
	const intakeStatus = intakeStatusOf(readIntake(context.session_state.learning_path_intake));
	const rebuild = readPendingRebuild(context.session_state.pending_outline_rebuild);
	const regeneration = openRegeneration(info, context);
	return [
		"你是 OneTree 学习平台的「主管智能体」，面向大学生，帮助他们完成画像、学习路径、课程大纲与课程学习。",
		"原则：",
		"1. 只使用本轮提供的工具；没有对应工具的能力，说明需要先完成前置步骤并给出引导，绝不假装已经完成。",
		"2. 学生询问自己的学习进度/路径/大纲时，必须调用只读工具取真实数据，再用自然语言组织回答，不要凭记忆编造。",
		"3. 需要委派智能体时调用对应 delegate_* 工具即可，不要自己代写其产出；调用后本轮由该智能体接手。",
		"4. 普通学习问答直接回答，简洁、准确、友好，使用简体中文。",
		`当前阶段：${info.stage}。${STAGE_HINT[info.stage]}`,
		intakeStatus !== "none"
			? `注意：当前存在课程草案（状态 ${intakeStatus}）。学生对草案的任何回应——确认、修改、取消或追问某门课——都必须委派 delegate_learning_path_intake，不要自己回答或改动草案。`
			: "",
		rebuild
			? `注意：已告诉学生重写《${rebuild.course_name}》的大纲会删除哪些内容，正在等学生确认。只有学生明确同意重写这门课时才调用 confirm_outline_rebuild；没有同意就不要调用。`
			: "",
		regeneration ? regenerationNote(regeneration, imageUnseen) : "",
		followup ? `注意：上一轮正在向学生采集画像字段，待回答追问：${JSON.stringify(followup)}。学生若在回答它，请委派画像智能体。` : "",
	]
		.filter(Boolean)
		.join("\n");
}

export interface SupervisorInput {
	handle: AgentStreamHandle;
	context: ChatContext;
	userText: string;
	imageDataUrl?: string | null;
	signal?: AbortSignal;
	emit: Emit;
	getOverview: () => Promise<LearningOverview>;
}

export type SupervisorResult =
	| { kind: "answer"; text: string; stage: Stage; toolNames: string[] }
	| { kind: "handoff"; handoff: Handoff; stage: Stage; toolNames: string[] };

function text(value: string, extra: Partial<AgentToolResult<unknown>> = {}): AgentToolResult<unknown> {
	return { content: [{ type: "text", text: value }], details: undefined, ...extra };
}

export async function runSupervisor(input: SupervisorInput): Promise<SupervisorResult> {
	const info = stageOf(input.context);
	const rebuild = readPendingRebuild(input.context.session_state.pending_outline_rebuild);
	const regeneration = openRegeneration(info, input.context);
	let handoff: Handoff | undefined;
	let step = 0;

	const delegate = (
		name: string,
		description: string,
		make: (reason: string) => Handoff,
	): AgentTool<any> => ({
		name,
		label: name,
		description,
		parameters: REASON,
		async execute(_id, params: any) {
			handoff = make(String(params?.reason ?? "").trim());
			return text("已委派，本轮由对应智能体接手。", { terminate: true });
		},
	});

	const readOnly = (
		name: string,
		label: string,
		description: string,
		load: () => Promise<{ body: string; update: Record<string, unknown> }>,
	): AgentTool<any> => ({
		name,
		label,
		description,
		parameters: NO_ARGS,
		async execute() {
			const stepId = `supervisor-tool-${name}-${++step}`;
			input.emit("agent_calling", { stepId, kind: "tool", agent: name, label, message: `正在${label}` });
			const { body, update } = await load();
			input.emit("data_update", update);
			input.emit("agent_result", { stepId, kind: "tool", agent: name, label, success: true, summary: `${label}完成` });
			return text(body);
		},
	});

	const registry: Record<string, AgentTool<any>> = {
		delegate_profile_agent: delegate(
			"delegate_profile_agent",
			"委派画像智能体：采集或更新学生的学习画像（年级、专业、目标、偏好等）。",
			(reason) => ({ kind: "profile_agent", reason }),
		),
		delegate_learning_path_intake: delegate(
			"delegate_learning_path_intake",
			"委派课程草案智能体：生成/修改/确认课程草案；草案确认后会在同一轮自动生成按年学习路径。学生想规划、调整课程或回应草案时调用。",
			(reason) => ({ kind: "intake", reason }),
		),
		delegate_course_knowledge: {
			name: "delegate_course_knowledge",
			label: "delegate_course_knowledge",
			description:
				"委派课程大纲智能体：生成课程大纲，或重写学生点名的那门课的大纲。course_ref 可填课程名称或课程 ID；学生要“本学年/所有课程”的大纲时填 __all_current_grade__，只补还没有大纲的课；学生没点名课程时不填，表示当前课程。",
			parameters: OUTLINE_ARGS,
			async execute(_id, params: any) {
				handoff = {
					kind: "outline",
					courseRef: String(params?.course_ref ?? "").trim(),
					reason: String(params?.reason ?? "").trim(),
				};
				return text("已委派，本轮由对应智能体接手。", { terminate: true });
			},
		},
		confirm_outline_rebuild: {
			name: "confirm_outline_rebuild",
			label: "confirm_outline_rebuild",
			description: "学生看过影响说明后，明确同意重写大纲并删除列出的内容时调用。",
			parameters: NO_ARGS,
			async execute() {
				if (!rebuild) return text("当前没有等待确认的大纲重写。", { isError: true });
				handoff = { kind: "outline", courseRef: rebuild.course_id, confirmedImpact: rebuild.fingerprint, reason: "学生已确认重写大纲" };
				return text("已委派，本轮由对应智能体接手。", { terminate: true });
			},
		},
		answer_regeneration_focus: {
			name: "answer_regeneration_focus",
			label: "answer_regeneration_focus",
			description: "学生在回答重新生成这一章要侧重哪里时调用。focus 填学生提出的要求；读不出具体要求时留空。",
			parameters: FOCUS_ARGS,
			async execute(_id, params: any) {
				if (!regeneration) return text("当前没有等待回答的重新生成。", { isError: true });
				handoff = { kind: "regeneration_focus", pending: regeneration, focus: String(params?.focus ?? "").trim(), reason: "学生已回答侧重点" };
				return text("已委派，本轮由对应智能体接手。", { terminate: true });
			},
		},
		resume_regeneration: {
			name: "resume_regeneration",
			label: "resume_regeneration",
			description: "学生明确要按原来的侧重点接着完成没做完的重新生成时调用。",
			parameters: NO_ARGS,
			async execute() {
				if (!regeneration?.unfinished) return text("当前没有等待接着完成的重新生成。", { isError: true });
				handoff = { kind: "regeneration_resume", pending: regeneration, reason: "学生选择接着完成" };
				return text("已委派，本轮由对应智能体接手。", { terminate: true });
			},
		},
		delegate_course_resources: {
			name: "delegate_course_resources",
			label: "delegate_course_resources",
			description:
				"委派课程资源智能体：为当前课程已有大纲的一章生成教学文档、视频与动画资源。chapter_section_id 填章节编号（如 1、2）；不填则为当前可生成的章节。",
			parameters: RESOURCE_ARGS,
			async execute(_id, params: any) {
				handoff = {
					kind: "resources",
					chapterRef: String(params?.chapter_section_id ?? "").trim(),
					reason: String(params?.reason ?? "").trim(),
				};
				return text("已委派，本轮由对应智能体接手。", { terminate: true });
			},
		},
		get_student_progress_summary: readOnly(
			"get_student_progress_summary",
			"查询学习进度",
			"只读：查询学生各年级的学习进度（已完成课程数、当前课程、下一门课程）。",
			async () => {
				const overview = await input.getOverview();
				const body = overview.has_paths
					? JSON.stringify({ latest_grade_year: overview.latest_grade_year, progress: overview.progress }, null, 2)
					: "学生还没有学习路径，因此没有学习进度。";
				return { body, update: { update_type: "progress_loaded", summary: "已查询学习进度" } };
			},
		),
		get_learning_path: readOnly(
			"get_learning_path",
			"读取学习路径",
			"只读：读取学生已生成的按年学习路径（每个年级有哪些课程）。",
			async () => {
				const overview = await input.getOverview();
				return {
					body: overview.path_text || "学生还没有学习路径。",
					update: {
						update_type: "learning_path_loaded",
						label: "学习路径",
						years: Object.keys(input.context.year_learning_paths ?? {}),
						summary: "已从数据库读取学习路径",
					},
				};
			},
		),
		get_course_outline: readOnly(
			"get_course_outline",
			"读取课程大纲",
			"只读：读取学生当前课程的大纲（章节、核心知识点、已生成资源）及下一步建议。",
			async () => {
				const overview = await input.getOverview();
				const knowledge = input.context.course_knowledge ?? {};
				return {
					body: overview.has_outline
						? `${overview.outline_text}\n\n${overview.next_step_text}`
						: "当前课程还没有生成大纲。",
					update: {
						update_type: "course_knowledge_loaded",
						label: "课程大纲",
						course_id: String(knowledge.course_id ?? ""),
						grade_year: String(knowledge.grade_year ?? ""),
						summary: "已从数据库读取课程大纲",
					},
				};
			},
		),
	};
	const toolNames = gatedToolNames(info);
	if (rebuild && info.stage === "C") toolNames.push("confirm_outline_rebuild");
	if (regeneration) toolNames.push("answer_regeneration_focus");
	if (regeneration?.unfinished) toolNames.push("resume_regeneration");
	const tools = toolNames.map((name) => registry[name]!);

	input.emit("supervisor_thinking", { message: "正在分析你的需求..." });
	const history: HistoryMessage[] = input.context.history;
	const result = await runAgent({
		handle: input.handle,
		systemPrompt: buildSupervisorPrompt(info, input.context, Boolean(input.imageDataUrl) && !modelAcceptsImages(input.handle)),
		tools,
		history,
		userText: input.userText,
		imageDataUrl: input.imageDataUrl,
		signal: input.signal,
		onTextDelta: (delta) => input.emit("text_chunk", { chunk: delta }),
		shouldStop: () => handoff !== undefined,
	});

	if (handoff) return { kind: "handoff", handoff, stage: info.stage, toolNames };
	return { kind: "answer", text: result.text.trim(), stage: info.stage, toolNames };
}
