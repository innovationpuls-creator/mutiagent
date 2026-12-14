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
	isCourseKnowledgeStructuredCompletionContent,
	isLearningPathStructuredCompletionContent,
	type SessionAgentEvent,
	SessionStreamError,
	streamSession,
} from "../../api/orchestration";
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

interface TurnDeps {
	token: string | null;
	isPending: boolean;
	dispatch: Dispatch<ChatAction>;
	setInputValue: (value: string) => void;
	setGlobalError: (message: string | null) => void;
	chatActions: ReturnType<typeof useChatActions>;
	clearInvalidSessionAnchor: (sessionId: string | null) => void;
	shared: SharedSessionRefs;
}

/** 一轮对话里从事件流中收集到的结果。 */
interface TurnResult {
	sessionId: string | undefined;
	text: string;
	hasPaths: boolean;
	hasOutline: boolean;
	generatedProfile: boolean;
	generatedPath: boolean;
	generatedOutline: boolean;
	loadedPath: boolean;
	loadedOutline: boolean;
}

/** 只在一轮对话内部使用的 ref。 */
interface TurnRefs {
	runId: MutableRefObject<number>;
	clock: MutableRefObject<RunClock>;
	finalText: MutableRefObject<string>;
	accumulatedText: MutableRefObject<string>;
	retryAction: MutableRefObject<RetryAction>;
	leafCourseId: MutableRefObject<string | null>;
}

interface EventContext {
	deps: TurnDeps;
	refs: TurnRefs;
	turn: TurnResult;
	messageId: string;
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

function handleDataEvent(ctx: EventContext, event: SessionAgentEvent) {
	const { turn, refs } = ctx;
	if (event.event === "data_update") {
		if (event.update_type === "learning_path_loaded") turn.loadedPath = true;
		if (event.update_type === "course_knowledge_loaded") {
			turn.loadedOutline = true;
		}
		ctx.deps.dispatch({
			type: "DATA_SCHEMA_STARTED",
			messageId: ctx.messageId,
			schemaName: getDataUpdateLabel(event.update_type, event.label),
		});
		return true;
	}
	if (event.event === "message_completed" && event.full_text) {
		refs.finalText.current = event.full_text;
		if (isLearningPathStructuredCompletionContent(event.full_text)) {
			turn.loadedPath = true;
		}
		if (isCourseKnowledgeStructuredCompletionContent(event.full_text)) {
			turn.loadedOutline = true;
		}
		return true;
	}
	return false;
}

function noteGeneratedOutput(turn: TurnResult, event: SessionAgentEvent) {
	if (event.event !== "agent_result" || !event.success) return;
	if (event.agent === "profile_agent") turn.generatedProfile = true;
	if (event.agent === "learning_path_agent") turn.generatedPath = true;
	if (event.agent === "course_knowledge_agent") turn.generatedOutline = true;
}

function completeTurn(ctx: EventContext, event: SessionAgentEvent) {
	const { refs, turn } = ctx;
	const { shared } = ctx.deps;
	if (refs.leafCourseId.current) {
		notifyLeafDataChanged(refs.leafCourseId.current);
		refs.leafCourseId.current = null;
	}
	const text = refs.finalText.current || refs.accumulatedText.current || "";
	turn.text = text;
	turn.hasPaths = event.has_paths ?? false;
	turn.hasOutline = event.has_outline ?? false;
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
	if (event.course_id) ctx.refs.leafCourseId.current = event.course_id;
	if (handleStreamEvent(ctx, event)) return;
	if (STEP_EVENTS.has(event.event)) {
		if (event.event === "agent_calling") {
			ctx.deps.dispatch({ type: "STREAMING_STARTED" });
		}
		pushStep(ctx, event, getTimelineNow());
	}
	noteGeneratedOutput(ctx.turn, event);
	if (event.event === "session_completed") completeTurn(ctx, event);
	if (event.event === "error") failTurnInline(ctx, event);
}

/** 生成了画像、路径或课程大纲时，再取一次结构化数据补进这条回复。 */
async function fetchStructuredFollowUp(
	ctx: EventContext,
	token: string,
	isCurrent: () => boolean,
) {
	const { turn } = ctx;
	const wantPath = turn.generatedPath || turn.loadedPath;
	const wantOutline = turn.generatedOutline || turn.loadedOutline;
	const wantProfile = turn.generatedProfile;
	if (!turn.sessionId || !(wantProfile || wantPath || wantOutline)) return;
	try {
		const data = await fetchSessionState(token, turn.sessionId);
		if (!isCurrent()) return;
		ctx.deps.dispatch({
			type: "RUN_DONE",
			messageId: ctx.messageId,
			content: turn.text,
			sessionMessage: wantProfile ? data.profile : null,
			agentAnswer: null,
			learningPath: wantPath ? data.learningPath : null,
			courseKnowledge: wantOutline ? data.courseKnowledge : null,
			sessionId: turn.sessionId,
		});
		if (wantOutline && data.courseKnowledge?.course_id) {
			notifyLeafDataChanged(data.courseKnowledge.course_id);
		}
	} catch {
		// Ignore structured follow-up errors and keep text result visible.
	}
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
	deps.dispatch({
		type: "RUN_ERROR",
		messageId: ctx.messageId,
		message,
		sessionId: turn.sessionId,
		retryAction: refs.retryAction.current,
	});
	const guidance = modelErrorInfo(err);
	setModelGuidance(isModelGuidanceError(guidance) ? guidance : null);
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
		hasPaths: false,
		hasOutline: false,
		generatedProfile: false,
		generatedPath: false,
		generatedOutline: false,
		loadedPath: false,
		loadedOutline: false,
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
		leafCourseId: useRef<string | null>(null),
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

	return { sendMessage, agentSteps, agentEvents, modelGuidance };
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
	deps.setInputValue("");
	dispatch({
		type: "ADD_USER_MESSAGE",
		id: nextMessageId(),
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
	return {
		deps,
		refs,
		turn: emptyTurn(),
		messageId,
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
	const isCurrent = () => refs.runId.current === runId;
	try {
		const result = await streamSession(
			token,
			query,
			shared.executionId.current,
			(event) => handleTurnEvent(ctx, runId, event),
			imageAttachment,
		);
		if (!isCurrent()) return;
		turn.sessionId = turn.sessionId ?? result.sessionId;
		turn.text = turn.text || result.text;
		turn.hasPaths = turn.hasPaths || result.hasPaths;
		turn.hasOutline = turn.hasOutline || result.hasOutline;
		if (turn.sessionId) shared.executionId.current = turn.sessionId;
		await fetchStructuredFollowUp(ctx, token, isCurrent);
	} catch (err) {
		if (!isCurrent()) return;
		failTurn(ctx, err, setModelGuidance);
	} finally {
		ctx.actionRun.end();
	}
}
