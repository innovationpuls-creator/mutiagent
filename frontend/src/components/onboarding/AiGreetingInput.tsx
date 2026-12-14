import { motion, useMotionValue, useSpring, useTransform } from "framer-motion";
import { ListTree, PenTool, X } from "lucide-react";
import type React from "react";
import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useReducer,
	useRef,
	useState,
} from "react";
import { useNavigate } from "react-router-dom";
import {
	fetchKnowledgeGapNotices,
	followKnowledgeGap,
	type KnowledgeGapNoticeRead,
} from "../../api/knowledgeBase";
import {
	fetchSessionState,
	isCourseKnowledgeStructuredCompletionContent,
	isLearningPathStructuredCompletionContent,
	type SessionAgentEvent,
	SessionStreamError,
	streamSession,
} from "../../api/orchestration";
import { useAiWidget } from "../../contexts/AiWidgetContext";
import { useAuth } from "../../contexts/AuthContext";
import { type Mood, presenceStore } from "../../lib/presence";
import { hasCompleteBasicProfileSessionMessage } from "../../lib/profileContract";
import {
	chatReducer,
	initialChatStore,
	nextMessageId,
} from "../../onboarding/chatReducer";
import {
	type SessionRecoveryMeta,
	useChatSession,
} from "../../onboarding/hooks/useChatSession";
import {
	buildLearningPathGenerationDraft,
	findLatestLearningPath,
	hasLearningOutputInMessages,
} from "../../onboarding/learningPathFlow";
import { useChatActions } from "../../onboarding/useChatActions";
import { notifyLeafDataChanged } from "../../pages/leaf/leafDataEvents";
import { motionTokens } from "../../styles/motion-tokens";
import type {
	AgentRunStep,
	AgentRunStepKind,
	ChatMessage,
	SessionMessage,
} from "../../types/chat";
import { CourseKnowledgeCard } from "../learning/CourseKnowledgeCard";
import { LearningPathCard } from "../learning/LearningPathCard";
import {
	isModelGuidanceError,
	type ModelErrorInfo,
	ModelGuidanceCard,
	modelErrorInfo,
} from "../models/ModelGuidanceCard";
import { ModelQuickSwitcher } from "../models/ModelQuickSwitcher";
import { Button } from "../ui/Button";
import { HandwritingCanvas } from "../ui/HandwritingCanvas";
import { AgentDetailsPanel } from "./AgentDetailsPanel";
import { AgentRunTimeline } from "./AgentRunTimeline";
import { AiEyes } from "./AiEyes";
import { StyledWrapper } from "./AiGreetingInput.styles";
import { AssistantMessage, SystemMessage } from "./AssistantMessage";
import { type AgentStepStatus, currentProgressLabel } from "./agentSteps";
import { ChatCard } from "./ChatCard";
import { MessageBubble } from "./MessageBubble";
import { ProfileStepper } from "./ProfileStepper";

const CHAT_PRESENCE_MOOD: Record<
	"error" | "thinking" | "happy" | "idle",
	Mood | null
> = {
	error: "worried",
	thinking: "working",
	happy: "happy",
	idle: null,
};

const AGENT_LABELS: Record<string, string> = {
	main_agent: "主智能体",
	intent_recognition_agent: "意图识别智能体",
	profile_agent: "基础画像智能体",
	learning_path_intake_agent: "课程草案智能体",
	learning_path_agent: "学习路径智能体",
	course_knowledge_agent: "课程知识智能体",
	learning_resource_agent: "资源推荐智能体",
	dynamic_update_agent: "动态更新智能体",
	chat: "日常对话智能体",
};

function isStructuredMessage(answer: unknown): answer is SessionMessage {
	if (!answer || typeof answer !== "object") return false;
	const a = answer as Record<string, unknown>;
	return a.type === "collecting" || a.type === "basic_profile";
}

const DEFAULT_AGENT_STEPS: AgentStepStatus[] = [
	{
		id: "context",
		title: "读取上下文",
		status: "pending",
		detail: "等待接收你的学习线索",
		agentType: "scan",
	},
	{
		id: "intent",
		title: "意图识别智能体",
		status: "pending",
		detail: "判断该由哪个智能体处理",
		agentType: "scan",
	},
	{
		id: "route",
		title: "路由决策",
		status: "pending",
		detail: "等待意图识别结果",
		agentType: "pulse",
	},
	{
		id: "profile",
		title: "基础画像智能体",
		status: "pending",
		detail: "等待路由转交",
		agentType: "spin",
	},
	{
		id: "update",
		title: "更新画像 / 生成问题",
		status: "pending",
		detail: "等待智能体返回内容",
		agentType: "write",
	},
];

const MIN_VISIBLE_DURATION_MS = 0.1;

function isLoadedDataUpdate(updateType: string | undefined): boolean {
	return (
		updateType === "learning_path_loaded" ||
		updateType === "course_knowledge_loaded"
	);
}

function getDataUpdateLabel(
	updateType: string | undefined,
	label: string | undefined,
): string {
	if (label) return label;
	if (updateType === "learning_path_loaded") return "学习路径";
	if (updateType === "course_knowledge_loaded") return "课程大纲";
	if (updateType === "profile_loaded") return "学习画像";
	if (updateType === "paths_loaded") return "学习路径";
	return updateType ?? "数据更新";
}

function getTimelineNow(): number {
	return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function getVisibleDuration(startTime: number, endTime: number): number {
	if (!Number.isFinite(startTime) || !Number.isFinite(endTime))
		return MIN_VISIBLE_DURATION_MS;
	return Math.max(endTime - startTime, MIN_VISIBLE_DURATION_MS);
}

function updateStep(
	steps: AgentStepStatus[],
	id: string,
	status: AgentStepStatus["status"],
	detail: string,
): AgentStepStatus[] {
	return steps.map((step) =>
		step.id === id ? { ...step, status, detail } : step,
	);
}

function getSessionEventAgent(event: SessionAgentEvent): string | undefined {
	return event.agent;
}

function getSessionEventStepId(event: SessionAgentEvent): string {
	return (
		event.stepId ??
		getSessionEventAgent(event) ??
		event.session_id ??
		event.event
	);
}

export function getSessionEventTimingKey(event: SessionAgentEvent): string {
	const agent = getSessionEventAgent(event);
	if (
		agent &&
		event.course_id &&
		event.chapter_section_id &&
		event.section_id
	) {
		return [
			"structured",
			event.kind ?? "agent",
			agent,
			event.course_id,
			event.chapter_section_id,
			event.section_id,
		].join("|");
	}
	return `step|${getSessionEventStepId(event)}`;
}

export function rememberSessionEventStartTime(
	starts: Record<string, number>,
	event: SessionAgentEvent,
	now: number,
): void {
	const stepId = getSessionEventStepId(event);
	const timingKey = getSessionEventTimingKey(event);
	const startTime = starts[stepId] ?? starts[timingKey] ?? now;
	starts[stepId] = startTime;
	starts[timingKey] = startTime;
}

export function getSessionEventStartTime(
	starts: Record<string, number>,
	event: SessionAgentEvent,
	fallback: number,
): number {
	return (
		starts[getSessionEventTimingKey(event)] ??
		starts[getSessionEventStepId(event)] ??
		fallback
	);
}

function getSessionEventTitle(event: SessionAgentEvent): string {
	const agent = getSessionEventAgent(event);
	return event.label ?? (agent ? (AGENT_LABELS[agent] ?? agent) : event.event);
}

function getSessionEventDetail(event: SessionAgentEvent): string {
	return (
		event.error ??
		event.message ??
		event.summary ??
		event.reason ??
		"等待下一步结果"
	);
}

function getTimelineSummary(
	event: SessionAgentEvent,
	fallback: string,
): string {
	const details = [fallback];
	if (event.parallelGroup) details.push(`并行中：${event.parallelGroup}`);
	if (event.dependsOn && event.dependsOn.length > 0)
		details.push(`依赖：${event.dependsOn.join("、")}`);
	return details.join(" · ");
}

function upsertPanelStep(
	current: AgentStepStatus[],
	nextStep: AgentStepStatus,
): AgentStepStatus[] {
	const existingIndex = current.findIndex((step) => step.id === nextStep.id);
	if (existingIndex < 0) {
		return [...current, nextStep];
	}

	return current.map((step, index) =>
		index === existingIndex ? { ...step, ...nextStep } : step,
	);
}

function mergeSessionAgentStep(
	current: AgentStepStatus[],
	event: SessionAgentEvent,
): AgentStepStatus[] {
	if (event.event === "agent_calling" || event.event === "agent_progress") {
		return upsertPanelStep(
			updateStep(current, "context", "completed", "已读取本轮输入与历史对话"),
			{
				id: getSessionEventStepId(event),
				title: getSessionEventTitle(event),
				status: "running",
				detail: getSessionEventDetail(event),
				agentType: "scan",
			},
		);
	}

	if (event.event === "agent_result") {
		const status = event.success === false ? "error" : "completed";
		return upsertPanelStep(current, {
			id: getSessionEventStepId(event),
			title: getSessionEventTitle(event),
			status,
			detail: getSessionEventDetail(event),
			agentType: "write",
		});
	}

	if (event.event === "error") {
		return upsertPanelStep(current, {
			id: getSessionEventStepId(event),
			title: getSessionEventTitle(event),
			status: "error",
			detail: getSessionEventDetail(event),
			agentType: "write",
		});
	}

	if (event.event === "data_update") {
		const label = getDataUpdateLabel(event.update_type, event.label);
		const isLoaded = isLoadedDataUpdate(event.update_type);
		return upsertPanelStep(current, {
			id: getSessionEventStepId(event),
			title: isLoaded
				? `读取 ${label}`
				: event.schemaName
					? `生成 ${event.schemaName}`
					: "结构化数据处理中",
			status: "running",
			detail: isLoaded ? `正在读取已保存的${label}...` : `正在处理 ${label}...`,
			agentType: "write",
		});
	}

	if (event.event === "session_completed") {
		return current.map((step) =>
			step.status === "running" || step.status === "routed"
				? { ...step, status: "completed" as const, detail: "本轮内容已生成" }
				: step,
		);
	}

	return current;
}

interface AssistantMessageFrameProps {
	message: ChatMessage;
	children: React.ReactNode;
}

function AssistantMessageFrame({
	message,
	children,
}: AssistantMessageFrameProps) {
	return (
		<div
			style={{
				display: "flex",
				flexDirection: "column",
				gap: "var(--space-8)",
			}}
		>
			{message.runTrace && message.runTrace.length > 0 && (
				<AgentRunTimeline steps={message.runTrace} status={message.status} />
			)}
			{children}
		</div>
	);
}

const DETAILS_PANEL_ID = "ai-session-details";
const COMPOSER_HINT_ID = "ai-composer-hint";

export function AiGreetingInput() {
	const navigate = useNavigate();
	const {
		widgetState,
		setWidgetState,
		pendingMessage,
		clearPendingMessage,
		openWithMessage,
	} = useAiWidget();
	const { token, user } = useAuth();
	// 画像、学习路径两个 AI 动作：每轮的事件交给运行时，页面在动作成功时自行刷新。
	const chatActions = useChatActions(user?.uid ?? null);

	const handleGeneratePathDraft = () => {
		openWithMessage(buildLearningPathGenerationDraft());
	};

	const cardRef = useRef<HTMLDivElement>(null);
	const [store, dispatch] = useReducer(chatReducer, initialChatStore);
	const [inputValue, setInputValue] = useState("");
	const composerRef = useRef<HTMLTextAreaElement>(null);

	useEffect(() => {
		if (!inputValue && composerRef.current)
			composerRef.current.style.height = "";
	}, [inputValue]);

	// 新消息到来或流式输出时，如果用户本来就停在底部附近，就跟着滚到最新；
	// 用户自己发出消息时无条件滚到底。
	const chatFlowRef = useRef<HTMLDivElement>(null);
	const lastMessage = store.messages[store.messages.length - 1];
	const lastMessageSignature = `${store.messages.length}:${lastMessage?.role}:${lastMessage?.content?.length ?? 0}:${lastMessage?.status ?? ""}`;
	// biome-ignore lint/correctness/useExhaustiveDependencies: 只在消息签名变化时滚动
	useEffect(() => {
		const el = chatFlowRef.current;
		if (!el) return;
		const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 160;
		if (nearBottom || lastMessage?.role === "user") {
			el.scrollTop = el.scrollHeight;
		}
	}, [lastMessageSignature]);
	const [agentSteps, setAgentSteps] =
		useState<AgentStepStatus[]>(DEFAULT_AGENT_STEPS);
	const [agentEvents, setAgentEvents] = useState<SessionAgentEvent[]>([]);
	const [globalError, setGlobalError] = useState<string | null>(null);
	const [modelGuidance, setModelGuidance] = useState<ModelErrorInfo | null>(
		null,
	);
	const [showCanvas, setShowCanvas] = useState(false);
	const [showDetails, setShowDetails] = useState(false);
	const [imageAttachment, setImageAttachment] = useState<string | null>(null);
	const [hiddenPathActionsMessageId, setHiddenPathActionsMessageId] = useState<
		string | null
	>(null);
	const [knowledgeGapNotices, setKnowledgeGapNotices] = useState<
		KnowledgeGapNoticeRead[]
	>([]);

	const runIdRef = useRef(0);
	const startTimeRef = useRef<Record<string, number>>({});
	const runStartTimeRef = useRef(0);
	const lastEventTimeRef = useRef(0);
	const executionIdRef = useRef<string | null>(null);
	const hasCompleteProfileRef = useRef(false);
	const recoveryMetaRef = useRef<SessionRecoveryMeta | null>(null);
	const finalTextRef = useRef("");
	const accumulatedTextRef = useRef("");
	const retryActionRef = useRef<"retry_learning_path" | null>(null);
	const consumedPendingMessageIdRef = useRef<number | null>(null);
	const resetConversationOnNextSendRef = useRef(false);
	const leafCourseIdRef = useRef<string | null>(null);
	const hasKnowledgeGapMessage = store.messages.some(
		(message) => message.sessionMessage?.gap_id,
	);

	useEffect(() => {
		if (
			!token ||
			widgetState !== "EXPANDED" ||
			store.state !== "idle" ||
			!store.currentSessionId ||
			!hasKnowledgeGapMessage
		) {
			return;
		}
		let cancelled = false;
		void fetchKnowledgeGapNotices(token)
			.then((notices) => {
				if (!cancelled) setKnowledgeGapNotices(notices);
			})
			.catch(() => {
				if (!cancelled) setKnowledgeGapNotices([]);
			});
		return () => {
			cancelled = true;
		};
	}, [
		store.currentSessionId,
		hasKnowledgeGapMessage,
		store.state,
		token,
		widgetState,
	]);

	const isPending = store.state === "connecting" || store.state === "streaming";
	const aiMood =
		store.state === "error"
			? "error"
			: isPending
				? "thinking"
				: store.messages.some(
							(m) => m.role === "assistant" && m.status === "completed",
						)
					? "happy"
					: "idle";
	useEffect(() => {
		// 聊天也是一个“运行时来源”：AI 角色的情绪统一经在场层汇总（§6）。
		presenceStore.setMood("chat", CHAT_PRESENCE_MOOD[aiMood]);
	}, [aiMood]);
	useEffect(() => () => presenceStore.setMood("chat", null), []);
	const latestLearningPathMessage = (() => {
		for (let index = store.messages.length - 1; index >= 0; index -= 1) {
			if (store.messages[index].learningPath) {
				return store.messages[index];
			}
		}
		return null;
	})();
	const latestLearningPath = findLatestLearningPath(store.messages);
	const latestLearningPathMessageId = latestLearningPathMessage?.id ?? null;
	const shouldShowPathActions = Boolean(
		latestLearningPath &&
			latestLearningPathMessageId !== hiddenPathActionsMessageId,
	);
	const hasLearningOutput = hasLearningOutputInMessages(store.messages);
	const latestSessionMessage = useMemo(
		() =>
			[...store.messages].reverse().find((m) => m.sessionMessage)
				?.sessionMessage ?? undefined,
		[store.messages],
	);
	const isLearningPathStage =
		hasLearningOutput ||
		store.messages.some(
			(m) =>
				Boolean(m.learningPath) ||
				Boolean(
					m.runTrace?.some(
						(t) =>
							t.agent === "learning_path_intake_agent" ||
							t.agent === "learning_path_agent",
					),
				) ||
				(m.role === "user" && m.content === buildLearningPathGenerationDraft()),
		);

	const handleOpenPath = () => {
		setHiddenPathActionsMessageId(latestLearningPathMessageId);
		setWidgetState("WIDGET");
		navigate("/branch", { state: { justGeneratedPath: true } });
	};

	const latestKnowledgeGapNotice = Array.isArray(knowledgeGapNotices)
		? (knowledgeGapNotices.find((notice) => notice.read_at === null) ?? null)
		: null;

	const handleNoticeAction = () => {
		openWithMessage(buildLearningPathGenerationDraft());
	};

	const { persistSession, clearSessionFromUrl, clearPersistedSession } =
		useChatSession(
			store.currentSessionId,
			token,
			user?.uid ?? null,
			(messages, sessionId) => {
				dispatch({ type: "LOAD_SESSION", messages, sessionId });
				executionIdRef.current = sessionId;
				hasCompleteProfileRef.current =
					recoveryMetaRef.current?.hasCompleteProfile ??
					messages.some(
						(m) =>
							m.role === "assistant" &&
							hasCompleteBasicProfileSessionMessage(m.sessionMessage),
					);
			},
			recoveryMetaRef,
		);

	const clearInvalidSessionAnchor = useCallback(
		(sessionId: string | null) => {
			if (sessionId) {
				clearPersistedSession(sessionId);
			}
			executionIdRef.current = null;
			hasCompleteProfileRef.current = false;
			resetConversationOnNextSendRef.current = true;
			dispatch({ type: "SET_SESSION_ID", sessionId: null });
			clearSessionFromUrl();
		},
		[clearPersistedSession, clearSessionFromUrl],
	);

	const previousWidgetState = useRef(widgetState);
	useLayoutEffect(() => {
		const wasExpanded = previousWidgetState.current === "EXPANDED";
		previousWidgetState.current = widgetState;
		if (widgetState === "EXPANDED") {
			cardRef.current?.querySelector<HTMLTextAreaElement>("textarea")?.focus();
		} else if (wasExpanded) {
			cardRef.current
				?.querySelector<HTMLButtonElement>(".widget-shell")
				?.focus();
		}
		const handleEscape = (event: KeyboardEvent) => {
			if (
				event.key === "Escape" &&
				!event.defaultPrevented &&
				widgetState === "EXPANDED"
			)
				setWidgetState("WIDGET");
		};
		window.addEventListener("keydown", handleEscape);
		return () => window.removeEventListener("keydown", handleEscape);
	}, [widgetState, setWidgetState]);

	const x = useMotionValue(0);
	const y = useMotionValue(0);
	const mouseXSpring = useSpring(x, { stiffness: 150, damping: 20 });
	const mouseYSpring = useSpring(y, { stiffness: 150, damping: 20 });
	const rotateX = useTransform(mouseYSpring, [-0.5, 0.5], ["15deg", "-15deg"]);
	const rotateY = useTransform(mouseXSpring, [-0.5, 0.5], ["-15deg", "15deg"]);
	// 展开后尽量用满可视区，对话内容才有高度；超宽屏不必铺满（版面上限 1040×920）。
	const expandedCardVariant = {
		width: "min(1040px, calc(100vw - (var(--space-24) * 2)))",
		height: "min(920px, calc(100dvh - (var(--space-24) * 2)))",
	};

	useEffect(() => {
		const handleGlobalMouseMove = (event: MouseEvent) => {
			if (widgetState !== "CENTER_INPUT" && widgetState !== "WIDGET") return;
			if (!cardRef.current) return;
			const rect = cardRef.current.getBoundingClientRect();
			const cardCenterX = rect.left + rect.width / 2;
			const cardCenterY = rect.top + rect.height / 2;
			const xPct = Math.max(
				-0.5,
				Math.min(0.5, (event.clientX - cardCenterX) / window.innerWidth),
			);
			const yPct = Math.max(
				-0.5,
				Math.min(0.5, (event.clientY - cardCenterY) / window.innerHeight),
			);
			x.set(xPct);
			y.set(yPct);
		};
		const handleGlobalMouseLeave = () => {
			x.set(0);
			y.set(0);
		};
		window.addEventListener("mousemove", handleGlobalMouseMove);
		document.addEventListener("mouseleave", handleGlobalMouseLeave);
		return () => {
			window.removeEventListener("mousemove", handleGlobalMouseMove);
			document.removeEventListener("mouseleave", handleGlobalMouseLeave);
		};
	}, [widgetState, x, y]);

	const eventToStep = useCallback(
		(event: SessionAgentEvent, now: number): { step: AgentRunStep | null } => {
			const agent = getSessionEventAgent(event);
			const label = getSessionEventTitle(event);
			const kind: AgentRunStepKind =
				(event.kind as AgentRunStepKind) || "agent";

			if (event.event === "agent_calling" || event.event === "agent_progress") {
				const stepId = getSessionEventStepId(event);
				rememberSessionEventStartTime(startTimeRef.current, event, now);
				return {
					step: {
						stepId,
						kind,
						status: "running",
						title: label,
						summary: getTimelineSummary(event, event.message ?? "正在执行..."),
						agent: agent ?? null,
						startedAtMs: getSessionEventStartTime(
							startTimeRef.current,
							event,
							now,
						),
						dependsOn: event.dependsOn,
						parallelGroup: event.parallelGroup,
					},
				};
			}

			if (event.event === "agent_result") {
				const stepId = getSessionEventStepId(event);
				const startTime = getSessionEventStartTime(
					startTimeRef.current,
					event,
					lastEventTimeRef.current || runStartTimeRef.current || now,
				);
				const status = event.success === false ? "error" : "success";
				const fallbackSummary =
					event.success === false ? "这一步没有正常完成" : "完成";
				return {
					step: {
						stepId,
						kind,
						status,
						title: label,
						summary: getTimelineSummary(
							event,
							event.summary ?? event.error ?? event.message ?? fallbackSummary,
						),
						agent: agent ?? null,
						startedAtMs: startTime,
						durationMs: getVisibleDuration(startTime, now),
						dependsOn: event.dependsOn,
						parallelGroup: event.parallelGroup,
					},
				};
			}

			if (event.event === "error") {
				const stepId = getSessionEventStepId(event);
				const startTime = getSessionEventStartTime(
					startTimeRef.current,
					event,
					lastEventTimeRef.current || runStartTimeRef.current || now,
				);
				return {
					step: {
						stepId,
						kind,
						status: "error",
						title: label,
						summary: getTimelineSummary(
							event,
							event.error ?? event.message ?? "这一步没有正常完成",
						),
						agent: agent ?? null,
						startedAtMs: startTime,
						durationMs: getVisibleDuration(startTime, now),
						dependsOn: event.dependsOn,
						parallelGroup: event.parallelGroup,
					},
				};
			}

			if (event.event === "supervisor_plan") {
				const stepId = getSessionEventStepId(event);
				const toolStepId = `tool-${event.toolName ?? stepId}`;
				return {
					step: {
						stepId: toolStepId,
						kind: "tool_call" as AgentRunStepKind,
						status: "running",
						title: event.label ?? `调用 ${event.toolName ?? "工具"}`,
						summary: getTimelineSummary(event, event.message ?? "正在调用..."),
						agent: agent ?? null,
						startedAtMs: now,
					},
				};
			}

			if (event.event === "session_completed") {
				const startTime =
					lastEventTimeRef.current || runStartTimeRef.current || now;
				return {
					step: {
						stepId: `step-answer-${event.session_id ?? now}`,
						kind: "answer",
						status: "success",
						title: "生成回复",
						summary: event.message ?? "本轮内容已生成",
						agent: agent ?? null,
						startedAtMs: startTime,
						durationMs: getVisibleDuration(startTime, now),
					},
				};
			}

			return { step: null };
		},
		[],
	);

	const sendMessage = useCallback(
		async (text: string, imageAttachmentArg?: string | null) => {
			const query = text.trim();
			if ((!query && !imageAttachmentArg) || isPending) return;
			if (!token) {
				setGlobalError("请先登录后再开始基础画像对话。");
				return;
			}
			if (resetConversationOnNextSendRef.current) {
				dispatch({ type: "NEW_SESSION" });
				resetConversationOnNextSendRef.current = false;
			}

			setInputValue("");
			const userMsgId = nextMessageId();
			dispatch({
				type: "ADD_USER_MESSAGE",
				id: userMsgId,
				content: query,
				imageAttachment: imageAttachmentArg ?? null,
			});

			const assistantMsgId = nextMessageId();
			dispatch({ type: "ADD_ASSISTANT_MESSAGE", id: assistantMsgId });
			dispatch({ type: "CONNECTING" });

			setAgentSteps(DEFAULT_AGENT_STEPS);
			setAgentEvents([]);
			setGlobalError(null);
			setModelGuidance(null);

			const runId = runIdRef.current + 1;
			runIdRef.current = runId;
			startTimeRef.current = {};
			const runStartedAt = getTimelineNow();
			runStartTimeRef.current = runStartedAt;
			lastEventTimeRef.current = runStartedAt;
			retryActionRef.current = null;
			let finalSessionId: string | undefined;
			const actionRun = chatActions.begin();

			try {
				let finalTurnText = "";
				let finalTurnHasPaths = false;
				let finalTurnHasOutline = false;
				let generatedProfileThisTurn = false;
				let generatedLearningPathThisTurn = false;
				let generatedCourseOutlineThisTurn = false;
				let loadedLearningPathThisTurn = false;
				let loadedCourseOutlineThisTurn = false;

				const turn = await streamSession(
					token,
					query,
					executionIdRef.current,
					(event) => {
						if (runIdRef.current !== runId) return;
						actionRun.push(event);
						setAgentSteps((current) => mergeSessionAgentStep(current, event));
						setAgentEvents((current) => [...current, event]);
						if (event.course_id) {
							leafCourseIdRef.current = event.course_id;
						}

						if (event.event === "supervisor_thinking") {
							dispatch({ type: "MESSAGE_STARTED", messageId: assistantMsgId });
							return;
						}

						if (event.event === "session_started") {
							finalSessionId = event.session_id ?? finalSessionId;
							executionIdRef.current =
								event.session_id ?? executionIdRef.current;
							if (event.session_id) {
								dispatch({
									type: "SET_SESSION_ID",
									sessionId: event.session_id,
								});
							}
							return;
						}

						if (event.event === "text_chunk" && event.chunk) {
							accumulatedTextRef.current += event.chunk;
							dispatch({
								type: "TEXT_CHUNK",
								messageId: assistantMsgId,
								chunk: event.chunk,
							});
							return;
						}

						if (event.event === "supervisor_plan") {
							if (event.event === "supervisor_plan") {
								dispatch({ type: "STREAMING_STARTED" });
							}
							const { step } = eventToStep(event, getTimelineNow());
							if (step) {
								dispatch({ type: "STEP", messageId: assistantMsgId, step });
							}
							lastEventTimeRef.current = getTimelineNow();
							return;
						}

						if (event.event === "data_update") {
							if (event.update_type === "learning_path_loaded") {
								loadedLearningPathThisTurn = true;
							}
							if (event.update_type === "course_knowledge_loaded") {
								loadedCourseOutlineThisTurn = true;
							}
							dispatch({
								type: "DATA_SCHEMA_STARTED",
								messageId: assistantMsgId,
								schemaName: getDataUpdateLabel(event.update_type, event.label),
							});
							return;
						}

						if (event.event === "message_completed" && event.full_text) {
							finalTextRef.current = event.full_text;
							if (isLearningPathStructuredCompletionContent(event.full_text)) {
								loadedLearningPathThisTurn = true;
							}
							if (
								isCourseKnowledgeStructuredCompletionContent(event.full_text)
							) {
								loadedCourseOutlineThisTurn = true;
							}
							return;
						}

						const now = getTimelineNow();

						if (
							event.event === "agent_calling" ||
							event.event === "agent_progress" ||
							event.event === "agent_result" ||
							event.event === "error" ||
							event.event === "session_completed"
						) {
							if (event.event === "agent_calling") {
								dispatch({ type: "STREAMING_STARTED" });
							}
							const { step } = eventToStep(event, now);
							if (step) {
								dispatch({ type: "STEP", messageId: assistantMsgId, step });
							}
							lastEventTimeRef.current = now;
						}

						if (event.event === "agent_result" && event.success) {
							if (event.agent === "profile_agent") {
								generatedProfileThisTurn = true;
							}
							if (event.agent === "learning_path_agent") {
								generatedLearningPathThisTurn = true;
							}
							if (event.agent === "course_knowledge_agent") {
								generatedCourseOutlineThisTurn = true;
							}
						}

						if (event.event === "session_completed") {
							if (leafCourseIdRef.current) {
								notifyLeafDataChanged(leafCourseIdRef.current);
								leafCourseIdRef.current = null;
							}
							const text =
								finalTextRef.current || accumulatedTextRef.current || "";
							finalTurnText = text;
							finalTurnHasPaths = event.has_paths ?? false;
							finalTurnHasOutline = event.has_outline ?? false;
							executionIdRef.current = event.session_id ?? null;
							hasCompleteProfileRef.current = event.has_profile ?? false;
							finalSessionId = event.session_id ?? undefined;

							dispatch({
								type: "RUN_DONE",
								messageId: assistantMsgId,
								content: text,
								sessionMessage: null,
								agentAnswer: null,
								learningPath: null,
								sessionId: event.session_id ?? undefined,
							});
							finalTextRef.current = "";
							accumulatedTextRef.current = "";
							retryActionRef.current = null;
						}

						if (event.event === "error") {
							retryActionRef.current = event.retryAction ?? null;
							const message =
								event.error ?? event.message ?? "对话请求失败，请稍后重试";
							dispatch({
								type: "RUN_ERROR",
								messageId: assistantMsgId,
								message,
								retryAction: retryActionRef.current,
							});
							// 错误已显示在这条回复里，不再额外弹顶部横幅（否则会同时出现两条）
						}
					},
					imageAttachmentArg,
				);

				if (runIdRef.current !== runId) return;

				finalSessionId = finalSessionId ?? turn.sessionId;
				finalTurnText = finalTurnText || turn.text;
				finalTurnHasPaths = finalTurnHasPaths || turn.hasPaths;
				finalTurnHasOutline = finalTurnHasOutline || turn.hasOutline;

				if (finalSessionId) {
					executionIdRef.current = finalSessionId;
				}

				const shouldFetchLearningPath =
					generatedLearningPathThisTurn || loadedLearningPathThisTurn;
				const shouldFetchCourseOutline =
					generatedCourseOutlineThisTurn || loadedCourseOutlineThisTurn;
				const shouldFetchProfile = generatedProfileThisTurn;

				if (
					finalSessionId &&
					(shouldFetchProfile ||
						shouldFetchLearningPath ||
						shouldFetchCourseOutline)
				) {
					try {
						const structuredData = await fetchSessionState(
							token,
							finalSessionId,
						);
						if (runIdRef.current !== runId) return;
						dispatch({
							type: "RUN_DONE",
							messageId: assistantMsgId,
							content: finalTurnText,
							sessionMessage: shouldFetchProfile
								? structuredData.profile
								: null,
							agentAnswer: null,
							learningPath: shouldFetchLearningPath
								? structuredData.learningPath
								: null,
							courseKnowledge: shouldFetchCourseOutline
								? structuredData.courseKnowledge
								: null,
							sessionId: finalSessionId,
						});
						if (
							shouldFetchCourseOutline &&
							structuredData.courseKnowledge?.course_id
						) {
							notifyLeafDataChanged(structuredData.courseKnowledge.course_id);
						}
					} catch {
						// Ignore structured follow-up errors and keep text result visible.
					}
				}
			} catch (err) {
				if (runIdRef.current !== runId) return;
				const errorSessionId =
					err instanceof SessionStreamError
						? (err.sessionId ?? finalSessionId ?? executionIdRef.current)
						: (finalSessionId ?? executionIdRef.current);
				if (errorSessionId) {
					finalSessionId = errorSessionId;
					executionIdRef.current = errorSessionId;
					dispatch({ type: "SET_SESSION_ID", sessionId: errorSessionId });
				}
				const message =
					err instanceof Error ? err.message : "对话请求失败，请稍后重试";
				actionRun.fail(message);
				if (message === "会话不存在") {
					clearInvalidSessionAnchor(finalSessionId ?? executionIdRef.current);
				}
				dispatch({
					type: "RUN_ERROR",
					messageId: assistantMsgId,
					message,
					sessionId: finalSessionId,
					retryAction: retryActionRef.current,
				});
				const guidance = modelErrorInfo(err);
				setModelGuidance(isModelGuidanceError(guidance) ? guidance : null);
				setAgentSteps((current) =>
					current.map((step) =>
						step.status === "running" || step.status === "routed"
							? {
									...step,
									status: "error" as const,
									detail: "这一步没有正常完成",
								}
							: step,
					),
				);
			} finally {
				actionRun.end();
			}
		},
		[clearInvalidSessionAnchor, isPending, token, eventToStep, chatActions],
	);

	const retryLearningPath = useCallback(() => {
		void sendMessage("重试生成学习路径");
	}, [sendMessage]);

	useEffect(() => {
		if (widgetState !== "EXPANDED") return;
		if (!pendingMessage) return;
		if (isPending) return;
		if (consumedPendingMessageIdRef.current === pendingMessage.id) return;

		consumedPendingMessageIdRef.current = pendingMessage.id;
		clearPendingMessage();
		if (pendingMessage.mode === "draft") {
			setInputValue(pendingMessage.text);
			return;
		}
		void sendMessage(pendingMessage.text);
	}, [
		clearPendingMessage,
		isPending,
		pendingMessage,
		sendMessage,
		widgetState,
	]);

	useEffect(() => {
		if (
			(store.state === "idle" ||
				store.state === "error" ||
				store.state === "streaming") &&
			store.currentSessionId &&
			store.messages.length > 0
		) {
			persistSession(
				store.currentSessionId,
				store.messages,
				hasCompleteProfileRef.current,
			);
		}
	}, [store.state, store.currentSessionId, store.messages, persistSession]);

	const handleCardClick = () => {
		if (widgetState === "CENTER_INPUT" || widgetState === "WIDGET") {
			x.set(0);
			y.set(0);
			setWidgetState("EXPANDED");
		}
	};

	const handleSubmit = () => {
		void sendMessage(inputValue, imageAttachment);
		setInputValue("");
		setImageAttachment(null);
	};

	// 失败后的通用重试：把出错回复之前最近的一条用户消息再发一次
	function retryLastUserMessage(errorMessageId: string) {
		const index = store.messages.findIndex((m) => m.id === errorMessageId);
		const lastUser = [...store.messages.slice(0, index)]
			.reverse()
			.find((m) => m.role === "user");
		if (lastUser?.content) void sendMessage(lastUser.content);
	}

	function renderMessage(message: ChatMessage, isLatestInteractive: boolean) {
		if (message.role === "user") {
			return (
				<MessageBubble
					key={message.id}
					content={message.content}
					imageAttachment={message.imageAttachment}
				/>
			);
		}

		if (message.role === "system") {
			return <SystemMessage key={message.id} message={message} />;
		}

		if (message.role === "assistant") {
			let assistantContent: React.ReactNode;

			if (message.learningPath && message.courseKnowledge) {
				assistantContent = (
					<div className="assistant-structured-stack">
						<LearningPathCard path={message.learningPath} />
						<CourseKnowledgeCard outline={message.courseKnowledge} />
					</div>
				);
			} else if (message.learningPath) {
				assistantContent = <LearningPathCard path={message.learningPath} />;
			} else if (message.courseKnowledge) {
				assistantContent = (
					<CourseKnowledgeCard outline={message.courseKnowledge} />
				);
			} else if (
				message.sessionMessage &&
				isStructuredMessage(message.sessionMessage)
			) {
				assistantContent = (
					<ChatCard
						message={message.sessionMessage}
						onSendReply={isLatestInteractive ? sendMessage : undefined}
						onFollowKnowledgeGap={
							isLatestInteractive
								? async (gapId: string) => {
										if (!token) return;
										await followKnowledgeGap(token, gapId);
									}
								: undefined
						}
						disabled={!isLatestInteractive || isPending}
						partialData={message.partialData ?? null}
						showProfileTransition={isLatestInteractive && !hasLearningOutput}
					/>
				);
			} else {
				assistantContent = (
					<AssistantMessage
						message={message}
						onSendReply={isLatestInteractive ? sendMessage : undefined}
						onRetryLearningPath={
							message.retryAction === "retry_learning_path"
								? retryLearningPath
								: undefined
						}
						onRetryLast={
							isLatestInteractive &&
							message.status === "error" &&
							message.retryAction !== "retry_learning_path"
								? () => retryLastUserMessage(message.id)
								: undefined
						}
						disabled={!isLatestInteractive || isPending}
						showTimeline={false}
					/>
				);
			}

			return (
				<AssistantMessageFrame key={message.id} message={message}>
					{assistantContent}
				</AssistantMessageFrame>
			);
		}

		return null;
	}

	return (
		<StyledWrapper>
			<motion.div
				ref={cardRef}
				className={`card ${widgetState === "CENTER_INPUT" ? "initial" : widgetState}`}
				variants={{
					initial: {},
					expanded: {},
					widget: {},
				}}
				initial="initial"
				animate={
					widgetState === "EXPANDED"
						? "expanded"
						: widgetState === "WIDGET"
							? "widget"
							: "initial"
				}
				transition={motionTokens.lazy}
				style={{
					...(widgetState === "EXPANDED"
						? expandedCardVariant
						: { width: "var(--space-80)", height: "var(--space-80)" }),
					rotateX: widgetState === "EXPANDED" ? 0 : rotateX,
					rotateY: widgetState === "EXPANDED" ? 0 : rotateY,
					cursor: widgetState === "EXPANDED" ? "default" : "pointer",
				}}
			>
				{widgetState === "EXPANDED" ? (
					<section
						className="session-panel"
						aria-label={
							isLearningPathStage ? "AI 学习路径对话" : "AI 基础画像对话"
						}
					>
						<header className="session-header">
							<div className="session-title-cluster">
								<div className="agent-face" data-ai-state={aiMood}>
									<span className="agent-face-glow" aria-hidden="true" />
									<AiEyes />
								</div>
								<div className="session-title-copy">
									<span className="session-title">
										{isLearningPathStage ? "学习路径对话" : "基础画像对话"}
									</span>
									<span className="sr-only" aria-live="polite">
										{currentProgressLabel(agentSteps)}
									</span>
								</div>
							</div>
							{/* 对话报告过画像进度后才显示：开场时不知道账号上是否已有画像，
							    显示“0/4”会让已有画像的同学以为要从头填。 */}
							{!isLearningPathStage && latestSessionMessage && (
								<ProfileStepper message={latestSessionMessage} />
							)}
							<button
								type="button"
								className="session-icon-button"
								aria-expanded={showDetails}
								aria-controls={DETAILS_PANEL_ID}
								aria-label="执行详情"
								title="执行详情"
								data-active={showDetails || undefined}
								onClick={() => setShowDetails((open) => !open)}
							>
								<ListTree size={18} aria-hidden="true" />
							</button>
							<button
								type="button"
								className="session-icon-button collapse-button"
								aria-label="收起 AI 对话"
								onClick={(event) => {
									event.stopPropagation();
									setWidgetState("WIDGET");
								}}
							>
								<X size={18} aria-hidden="true" />
							</button>
						</header>

						{globalError && (
							<div className="global-error">
								<span>{globalError}</span>
								<button
									type="button"
									onClick={() => setGlobalError(null)}
									aria-label="关闭"
								>
									<X size={16} aria-hidden="true" />
								</button>
							</div>
						)}

						<div
							className="session-workbench"
							data-details={showDetails || undefined}
						>
							<main className="chat-column" aria-label="对话内容">
								<div className="chat-flow" ref={chatFlowRef}>
									{store.messages.length === 0 && (
										<div className="chat-empty-state">
											欢迎！告诉我你的年级、专业、学习目标或当前卡点，我会先整理基础画像，再生成可迭代的学习路径。
										</div>
									)}
									{latestKnowledgeGapNotice && (
										<div className="knowledge-notice-banner">
											<div>
												<h3>{latestKnowledgeGapNotice.title}</h3>
												<p>{latestKnowledgeGapNotice.body}</p>
											</div>
											<Button size="sm" onClick={handleNoticeAction}>
												{latestKnowledgeGapNotice.action_label ===
												"重新生成学习路径"
													? "重新生成课程草案"
													: latestKnowledgeGapNotice.action_label}
											</Button>
										</div>
									)}

									{store.messages.map((message, index) => {
										const hasSubsequentUserMessage = store.messages
											.slice(index + 1)
											.some((m) => m.role === "user");
										return renderMessage(message, !hasSubsequentUserMessage);
									})}
								</div>

								<div className="composer-container">
									{modelGuidance && <ModelGuidanceCard info={modelGuidance} />}
									{imageAttachment && (
										<div className="image-preview-box">
											<img
												src={imageAttachment}
												alt="Preview"
												className="preview-thumbnail"
											/>
											<button
												type="button"
												className="delete-preview-button"
												onClick={() => setImageAttachment(null)}
												aria-label="删除图片"
											>
												<X size={12} aria-hidden="true" />
											</button>
										</div>
									)}
									{hasCompleteProfileRef.current &&
									!isLearningPathStage &&
									!hasLearningOutput &&
									!isPending &&
									!inputValue.trim() &&
									!imageAttachment &&
									!(pendingMessage && pendingMessage.mode === "draft") ? (
										<div className="composer-completed-cta-panel">
											<button
												className="cta-completed-btn"
												onClick={handleGeneratePathDraft}
												type="button"
											>
												<span>进入学习路径草案智能体</span>
												<span className="arrow">➔</span>
											</button>
										</div>
									) : (
										<>
											{shouldShowPathActions && (
												<div className="composer-path-actions">
													<Button
														variant="secondary"
														size="sm"
														onClick={handleOpenPath}
													>
														开始学习
													</Button>
												</div>
											)}
											<form
												className="chat-composer"
												aria-describedby={COMPOSER_HINT_ID}
												onSubmit={(event) => {
													event.preventDefault();
													handleSubmit();
												}}
											>
												<div className="composer-model">
													<ModelQuickSwitcher />
												</div>
												<textarea
													aria-label="发送给 AI 的消息"
													rows={1}
													ref={composerRef}
													placeholder="输入你的学习情况..."
													value={inputValue}
													disabled={isPending}
													onChange={(event) => {
														setInputValue(event.target.value);
														event.target.style.height = "auto";
														event.target.style.height = `${Math.min(event.target.scrollHeight, 160)}px`;
													}}
													onKeyDown={(event) => {
														if (event.key !== "Enter" || event.shiftKey) return;
														// 输入法选词时的回车不是发送
														if (event.nativeEvent.isComposing) return;
														event.preventDefault();
														handleSubmit();
													}}
												/>
												<button
													type="button"
													className="pen-button"
													disabled={isPending}
													onClick={() => setShowCanvas(true)}
													aria-label="手写/绘图输入"
												>
													<PenTool className="w-4 h-4" />
												</button>
												<button
													type="submit"
													className="submit-button"
													disabled={
														isPending ||
														(!inputValue.trim() && !imageAttachment)
													}
													aria-label="发送消息"
												>
													<span aria-hidden="true">+</span>
												</button>
											</form>
											<p className="sr-only" id={COMPOSER_HINT_ID}>
												Enter 发送 · Shift+Enter 换行
											</p>
										</>
									)}
								</div>
							</main>

							{showDetails && (
								<AgentDetailsPanel
									id={DETAILS_PANEL_ID}
									agentSteps={agentSteps}
									agentEvents={agentEvents}
									isPending={isPending}
								/>
							)}
						</div>
					</section>
				) : (
					<button
						type="button"
						className="widget-shell"
						aria-label="打开 AI 学习助手"
						onClick={handleCardClick}
					>
						<AiEyes />
						<AiEyes isHappy hoverFace />
					</button>
				)}
			</motion.div>
			{showCanvas && (
				<HandwritingCanvas
					onSave={(base64Data) => {
						setImageAttachment(base64Data);
						setShowCanvas(false);
					}}
					onClose={() => setShowCanvas(false)}
				/>
			)}
		</StyledWrapper>
	);
}
