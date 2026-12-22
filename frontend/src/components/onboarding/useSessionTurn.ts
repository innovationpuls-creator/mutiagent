import {
	type Dispatch,
	type MutableRefObject,
	type SetStateAction,
	useCallback,
	useRef,
	useState,
} from "react";
import {
	fetchSessionState,
	type SessionAgentEvent,
	SessionStreamError,
	streamSession,
} from "../../api/orchestration";
import { GENERATED_UPDATES } from "../../lib/chatAgents";
import { isAbortError } from "../../lib/sse";
import { type ChatAction, nextMessageId } from "../../onboarding/chatReducer";
import type { useChatActions } from "../../onboarding/useChatActions";
import { notifyLeafDataChanged } from "../../pages/leaf/leafDataEvents";
import {
	isModelGuidanceError,
	type ModelErrorInfo,
	modelErrorInfo,
} from "../models/ModelGuidanceCard";
import type { AgentStepStatus } from "./agentSteps";
import {
	DEFAULT_AGENT_STEPS,
	eventToStep,
	getDataUpdateLabel,
	getTimelineNow,
	mergeSessionAgentStep,
	type RunClock,
} from "./sessionTimeline";

type RetryAction = "retry_learning_path" | null;
type ActionRun = ReturnType<ReturnType<typeof useChatActions>["begin"]>;

/** 和组件其他部分共用的会话 ref（恢复会话、持久化、新建会话时也会读写）。 */
export interface SharedSessionRefs {
	executionId: MutableRefObject<string | null>;
	hasCompleteProfile: MutableRefObject<boolean>;
	resetOnNextSend: MutableRefObject<boolean>;
}

export interface ComposerDraft {
	text: string;
	image: string | null;
}

export interface AccountFacts {
	hasProfile: boolean;
	hasPaths: boolean;
}

interface TurnDeps {
	token: string | null;
	isPending: boolean;
	dispatch: Dispatch<ChatAction>;
	/** 改写输入框：发出后清空，消息没能发出时把原文和图片放回去。 */
	setComposer: (draft: ComposerDraft) => void;
	setGlobalError: (message: string | null) => void;
	chatActions: ReturnType<typeof useChatActions>;
	clearInvalidSessionAnchor: (sessionId: string | null) => void;
	/** 一轮完整结束后，服务端说这个账号有没有画像和学习路径。 */
	onAccountFacts: (facts: AccountFacts) => void;
	shared: SharedSessionRefs;
}

/** 一轮对话里从事件流中收集到的结果。 */
interface TurnResult {
	sessionId: string | undefined;
	text: string;
	/** 回复里要补的结构化卡片，由数据更新事件决定。 */
	wantProfile: boolean;
	wantPath: boolean;
	outlineCourseIds: Set<string>;
}

/** 只在一轮对话内部使用的 ref。 */
interface TurnRefs {
	runId: MutableRefObject<number>;
	clock: MutableRefObject<RunClock>;
	finalText: MutableRefObject<string>;
	accumulatedText: MutableRefObject<string>;
	retryAction: MutableRefObject<RetryAction>;
	controller: MutableRefObject<AbortController | null>;
}

interface EventContext {
	deps: TurnDeps;
	refs: TurnRefs;
	turn: TurnResult;
	messageId: string;
	userMessageId: string;
	draft: ComposerDraft;
	actionRun: ActionRun;
	setAgentSteps: Dispatch<SetStateAction<AgentStepStatus[]>>;
	setAgentEvents: Dispatch<SetStateAction<SessionAgentEvent[]>>;
}

const STEP_EVENTS = new Set([
	"agent_calling",
	"agent_progress",
	"agent_result",
	"error",
	"session_completed",
]);

function pushStep(ctx: EventContext, event: SessionAgentEvent, now: number) {
	const clock = ctx.refs.clock.current;
	const { step } = eventToStep(event, now, clock);
	if (step) {
		ctx.deps.dispatch({ type: "STEP", messageId: ctx.messageId, step });
	}
	clock.lastEventAt = now;
}

/** 流式文本、会话开始、计划、数据加载、完整文本：处理完即返回 true。 */
function handleStreamEvent(ctx: EventContext, event: SessionAgentEvent) {
	const { dispatch, shared } = ctx.deps;
	const { turn, refs, messageId } = ctx;
	if (event.event === "supervisor_thinking") {
		dispatch({ type: "MESSAGE_STARTED", messageId });
		return true;
	}
	if (event.event === "session_started") {
		turn.sessionId = event.session_id ?? turn.sessionId;
		shared.executionId.current = event.session_id ?? shared.executionId.current;
		if (event.session_id) {
			dispatch({ type: "SET_SESSION_ID", sessionId: event.session_id });
		}
		return true;
	}
	if (event.event === "text_chunk" && event.chunk) {
		refs.accumulatedText.current += event.chunk;
		dispatch({ type: "TEXT_CHUNK", messageId, chunk: event.chunk });
		return true;
	}
	if (event.event === "supervisor_plan") {
		dispatch({ type: "STREAMING_STARTED" });
		pushStep(ctx, event, getTimelineNow());
		return true;
	}
	return handleDataEvent(ctx, event);
}

const PROFILE_UPDATES: readonly string[] = [
	GENERATED_UPDATES.profile,
	"profile_collecting",
];
const PATH_UPDATES: readonly string[] = [
	GENERATED_UPDATES.learning_path,
	"learning_path_loaded",
];

/** 按网关的数据更新事件记下这一轮产出了什么；新生成的大纲当场通知对应课程页刷新。 */
function noteDataUpdate(turn: TurnResult, event: SessionAgentEvent) {
	const type = event.update_type ?? "";
	if (PROFILE_UPDATES.includes(type)) turn.wantProfile = true;
	if (PATH_UPDATES.includes(type)) turn.wantPath = true;
	if (type === "course_knowledge_loaded" && event.course_id) {
		turn.outlineCourseIds.add(event.course_id);
	}
	if (type === GENERATED_UPDATES.course_outline) {
		for (const courseId of event.course_ids ?? []) {
			turn.outlineCourseIds.add(courseId);
			notifyLeafDataChanged(courseId);
		}
	}
}

function handleDataEvent(ctx: EventContext, event: SessionAgentEvent) {
	if (event.event === "data_update") {
		noteDataUpdate(ctx.turn, event);
		ctx.deps.dispatch({
			type: "DATA_SCHEMA_STARTED",
			messageId: ctx.messageId,
			schemaName: getDataUpdateLabel(event.update_type, event.label),
		});
		return true;
	}
	if (event.event === "message_completed" && event.full_text) {
		ctx.refs.finalText.current = event.full_text;
		return true;
	}
	return false;
}

function completeTurn(ctx: EventContext, event: SessionAgentEvent) {
	const { refs, turn } = ctx;
	const { shared } = ctx.deps;
	const text = refs.finalText.current || refs.accumulatedText.current || "";
	turn.text = text;
	ctx.deps.onAccountFacts({
		hasProfile: event.has_profile ?? false,
		hasPaths: event.has_paths ?? false,
	});
	shared.executionId.current = event.session_id ?? null;
	shared.hasCompleteProfile.current = event.has_profile ?? false;
	turn.sessionId = event.session_id ?? undefined;
	ctx.deps.dispatch({
		type: "RUN_DONE",
		messageId: ctx.messageId,
		content: text,
		sessionMessage: null,
		agentAnswer: null,
		learningPath: null,
		sessionId: event.session_id ?? undefined,
	});
	refs.finalText.current = "";
	refs.accumulatedText.current = "";
	refs.retryAction.current = null;
}

function failTurnInline(ctx: EventContext, event: SessionAgentEvent) {
	ctx.refs.retryAction.current = event.retryAction ?? null;
	// 错误已显示在这条回复里，不再额外弹顶部横幅（否则会同时出现两条）
	ctx.deps.dispatch({
		type: "RUN_ERROR",
		messageId: ctx.messageId,
		message: event.error ?? event.message ?? "对话请求失败，请稍后重试",
		retryAction: ctx.refs.retryAction.current,
	});
}

function handleTurnEvent(
	ctx: EventContext,
	runId: number,
	event: SessionAgentEvent,
) {
	if (ctx.refs.runId.current !== runId) return;
	ctx.actionRun.push(event);
	ctx.setAgentSteps((current) => mergeSessionAgentStep(current, event));
	ctx.setAgentEvents((current) => [...current, event]);
	if (handleStreamEvent(ctx, event)) return;
	if (STEP_EVENTS.has(event.event)) {
		if (event.event === "agent_calling") {
			ctx.deps.dispatch({ type: "STREAMING_STARTED" });
		}
		pushStep(ctx, event, getTimelineNow());
	}
	if (event.event === "session_completed") completeTurn(ctx, event);
	if (event.event === "error") failTurnInline(ctx, event);
}

/** 生成或读取了画像、路径、课程大纲时，再取一次结构化数据补进这条回复。 */
async function fetchStructuredFollowUp(
	ctx: EventContext,
	token: string,
	isCurrent: () => boolean,
) {
	const { turn } = ctx;
	const { wantProfile, wantPath, outlineCourseIds } = turn;
	const wantOutline = outlineCourseIds.size > 0;
	if (!turn.sessionId || !(wantProfile || wantPath || wantOutline)) return;
	try {
		const data = await fetchSessionState(token, turn.sessionId);
		if (!isCurrent()) return;
		// 会话只返回当前课程的大纲；这一轮处理的是别的课时，不拿它冒充。
		const outline = data.courseKnowledge;
		const outlineMatches =
			outline !== null && outlineCourseIds.has(outline.course_id);
		ctx.deps.dispatch({
			type: "RUN_DONE",
			messageId: ctx.messageId,
			content: turn.text,
			sessionMessage: wantProfile ? data.profile : null,
			agentAnswer: null,
			learningPath: wantPath ? data.learningPath : null,
			courseKnowledge: outlineMatches ? outline : null,
			sessionId: turn.sessionId,
		});
	} catch {
		// 补取失败时保留已显示的文字结果。
	}
}

/** 学生按了停止：保留已收到的内容。 */
function stopTurn(ctx: EventContext) {
	ctx.actionRun.fail("已停止");
	ctx.deps.dispatch({ type: "RUN_STOPPED", messageId: ctx.messageId });
	ctx.setAgentSteps((current) =>
		current.map((step) =>
			step.status === "running"
				? { ...step, status: "error" as const, detail: "已停止" }
				: step,
		),
	);
}

/** 还没配置模型：这句话没有被处理，撤回对话并放回输入框，配置后可以直接再发。 */
function withdrawTurn(ctx: EventContext) {
	const { deps } = ctx;
	deps.dispatch({
		type: "TURN_WITHDRAWN",
		messageIds: [ctx.userMessageId, ctx.messageId],
	});
	deps.setComposer(ctx.draft);
	ctx.setAgentSteps(DEFAULT_AGENT_STEPS);
	ctx.setAgentEvents([]);
}

function failTurn(
	ctx: EventContext,
	err: unknown,
	setModelGuidance: (info: ModelErrorInfo | null) => void,
) {
	const { deps, turn, refs } = ctx;
	const { shared } = deps;
	const errorSessionId =
		err instanceof SessionStreamError
			? (err.sessionId ?? turn.sessionId ?? shared.executionId.current)
			: (turn.sessionId ?? shared.executionId.current);
	if (errorSessionId) {
		turn.sessionId = errorSessionId;
		shared.executionId.current = errorSessionId;
		deps.dispatch({ type: "SET_SESSION_ID", sessionId: errorSessionId });
	}
	const message =
		err instanceof Error ? err.message : "对话请求失败，请稍后重试";
	ctx.actionRun.fail(message);
	if (message === "会话不存在") {
		deps.clearInvalidSessionAnchor(
			turn.sessionId ?? shared.executionId.current,
		);
	}
	const guidance = modelErrorInfo(err);
	setModelGuidance(isModelGuidanceError(guidance) ? guidance : null);
	if (guidance?.errorCode === "MODEL_NOT_CONFIGURED") {
		withdrawTurn(ctx);
		return;
	}
	deps.dispatch({
		type: "RUN_ERROR",
		messageId: ctx.messageId,
		message,
		sessionId: turn.sessionId,
		retryAction: refs.retryAction.current,
	});
	ctx.setAgentSteps((current) =>
		current.map((step) =>
			step.status === "running" || step.status === "routed"
				? { ...step, status: "error" as const, detail: "这一步没有正常完成" }
				: step,
		),
	);
}

function emptyTurn(): TurnResult {
	return {
		sessionId: undefined,
		text: "",
		wantProfile: false,
		wantPath: false,
		outlineCourseIds: new Set(),
	};
}

/**
 * 一轮对话：发出消息、把事件流写进聊天记录与智能体时间线、结束后补取结构化数据。
 * 新一轮开始时旧一轮的事件一律丢弃（runId）。
 */
export function useSessionTurn(deps: TurnDeps) {
	const [agentSteps, setAgentSteps] =
		useState<AgentStepStatus[]>(DEFAULT_AGENT_STEPS);
	const [agentEvents, setAgentEvents] = useState<SessionAgentEvent[]>([]);
	const [modelGuidance, setModelGuidance] = useState<ModelErrorInfo | null>(
		null,
	);
	const refs: TurnRefs = {
		runId: useRef(0),
		clock: useRef<RunClock>({ starts: {}, lastEventAt: 0, runStartedAt: 0 }),
		finalText: useRef(""),
		accumulatedText: useRef(""),
		retryAction: useRef<RetryAction>(null),
		controller: useRef<AbortController | null>(null),
	};
	const refsRef = useRef(refs);
	const depsRef = useRef(deps);
	depsRef.current = deps;

	const { token, isPending } = deps;
	const sendMessage = useCallback(
		async (text: string, imageAttachmentArg?: string | null) => {
			const current = depsRef.current;
			const query = text.trim();
			if ((!query && !imageAttachmentArg) || isPending) return;
			if (!token) {
				current.setGlobalError("请先登录后再开始基础画像对话。");
				return;
			}
			const ctx = startTurn(
				current,
				refsRef.current,
				query,
				imageAttachmentArg,
				{ setAgentSteps, setAgentEvents, setModelGuidance },
			);
			await runTurn(ctx, token, query, imageAttachmentArg, setModelGuidance);
		},
		[isPending, token],
	);

	const stop = useCallback(() => {
		refsRef.current.controller.current?.abort();
	}, []);

	return { sendMessage, stop, agentSteps, agentEvents, modelGuidance };
}

function startTurn(
	deps: TurnDeps,
	refs: TurnRefs,
	query: string,
	imageAttachment: string | null | undefined,
	setters: {
		setAgentSteps: Dispatch<SetStateAction<AgentStepStatus[]>>;
		setAgentEvents: Dispatch<SetStateAction<SessionAgentEvent[]>>;
		setModelGuidance: (info: ModelErrorInfo | null) => void;
	},
): EventContext {
	const { dispatch, shared } = deps;
	if (shared.resetOnNextSend.current) {
		dispatch({ type: "NEW_SESSION" });
		shared.resetOnNextSend.current = false;
	}
	const userMessageId = nextMessageId();
	deps.setComposer({ text: "", image: null });
	dispatch({
		type: "ADD_USER_MESSAGE",
		id: userMessageId,
		content: query,
		imageAttachment: imageAttachment ?? null,
	});
	const messageId = nextMessageId();
	dispatch({ type: "ADD_ASSISTANT_MESSAGE", id: messageId });
	dispatch({ type: "CONNECTING" });
	setters.setAgentSteps(DEFAULT_AGENT_STEPS);
	setters.setAgentEvents([]);
	deps.setGlobalError(null);
	setters.setModelGuidance(null);
	refs.runId.current += 1;
	const startedAt = getTimelineNow();
	refs.clock.current = {
		starts: {},
		lastEventAt: startedAt,
		runStartedAt: startedAt,
	};
	refs.retryAction.current = null;
	refs.finalText.current = "";
	refs.accumulatedText.current = "";
	refs.controller.current = new AbortController();
	return {
		deps,
		refs,
		turn: emptyTurn(),
		messageId,
		userMessageId,
		draft: { text: query, image: imageAttachment ?? null },
		actionRun: deps.chatActions.begin(),
		setAgentSteps: setters.setAgentSteps,
		setAgentEvents: setters.setAgentEvents,
	};
}

async function runTurn(
	ctx: EventContext,
	token: string,
	query: string,
	imageAttachment: string | null | undefined,
	setModelGuidance: (info: ModelErrorInfo | null) => void,
) {
	const { refs, turn } = ctx;
	const { shared } = ctx.deps;
	const runId = refs.runId.current;
	const signal = refs.controller.current?.signal;
	const isCurrent = () => refs.runId.current === runId;
	try {
		const result = await streamSession(
			token,
			query,
			shared.executionId.current,
			(event) => handleTurnEvent(ctx, runId, event),
			imageAttachment,
			{ signal },
		);
		if (!isCurrent()) return;
		turn.sessionId = turn.sessionId ?? result.sessionId;
		turn.text = turn.text || result.text;
		if (turn.sessionId) shared.executionId.current = turn.sessionId;
		await fetchStructuredFollowUp(ctx, token, isCurrent);
	} catch (err) {
		if (!isCurrent()) return;
		if (signal?.aborted || isAbortError(err)) {
			stopTurn(ctx);
			return;
		}
		failTurn(ctx, err, setModelGuidance);
	} finally {
		ctx.actionRun.end();
	}
}
