import { AnimatePresence, motion } from "framer-motion";
import { ListTree, SquarePen, X } from "lucide-react";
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
import { useAiWidget } from "../../contexts/AiWidgetContext";
import { useAuth } from "../../contexts/AuthContext";
import { useModelConfig } from "../../contexts/ModelConfigContext";
import { CHAT_AGENTS } from "../../lib/chatAgents";
import { type Mood, presenceStore } from "../../lib/presence";
import { hasCompleteBasicProfileSessionMessage } from "../../lib/profileContract";
import { currentReturnPath, readUnsentMessage } from "../../lib/unsentMessage";
import { chatReducer, initialChatStore } from "../../onboarding/chatReducer";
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
import { motionTokens } from "../../styles/motion-tokens";
import { ModelGuidanceCard } from "../models/ModelGuidanceCard";
import { Button } from "../ui/Button";
import { HandwritingCanvas } from "../ui/HandwritingCanvas";
import { AgentDetailsPanel, useDetailsPanel } from "./AgentDetailsPanel";
import { AiEyes } from "./AiEyes";
import { StyledWrapper } from "./AiGreetingInput.styles";
import { currentProgressLabel } from "./agentSteps";
import { ChatComposer } from "./ChatComposer";
import {
	ChatEmptyState,
	chatTitle,
	useReturningContext,
} from "./ChatEmptyState";
import { ChatMessageItem } from "./ChatMessageItem";
import { DraftConfirmBar } from "./DraftConfirmBar";
import { ProfileStepper } from "./ProfileStepper";
import { useCardTilt } from "./useCardTilt";
import { useChatScroll } from "./useChatScroll";
import { usePendingDraft } from "./usePendingDraft";
import {
	type AccountFacts,
	type ComposerDraft,
	useSessionTurn,
} from "./useSessionTurn";
import { useHoldUnsentContent, useUnsentMessage } from "./useUnsentMessage";

const CHAT_PRESENCE_MOOD: Record<
	"error" | "thinking" | "happy" | "idle",
	Mood | null
> = {
	error: "worried",
	thinking: "working",
	happy: "happy",
	idle: null,
};

const DETAILS_PANEL_ID = "ai-session-details";
const EMPTY_DRAFT: ComposerDraft = { text: "", image: null };

/** 上次因为没配置模型而没发出的内容，回来时直接放进输入框。 */
function initialDraft(uid: string | null): ComposerDraft {
	const unsent = readUnsentMessage(uid);
	return unsent ? { text: unsent.text, image: unsent.image } : EMPTY_DRAFT;
}

export function AiGreetingInput() {
	const navigate = useNavigate();
	const {
		widgetState,
		setWidgetState,
		pendingMessage,
		clearPendingMessage,
		openWithMessage,
		pendingSession,
		openSession,
		clearPendingSession,
	} = useAiWidget();
	const { needsSetup } = useModelConfig();
	const { token, user } = useAuth();
	// 画像、学习路径两个 AI 动作：每轮的事件交给运行时，页面在动作成功时自行刷新。
	const chatActions = useChatActions(user?.uid ?? null);

	const startPathDraft = () => {
		openWithMessage(buildLearningPathGenerationDraft());
	};

	const cardRef = useRef<HTMLDivElement>(null);
	const [store, dispatch] = useReducer(chatReducer, initialChatStore);
	const [composer, setComposer] = useState(() =>
		initialDraft(user?.uid ?? null),
	);
	const [facts, setFacts] = useState<AccountFacts | null>(null);
	const composerRef = useRef<HTMLTextAreaElement>(null);

	const [chatFlow, setChatFlow] = useState<HTMLDivElement | null>(null);
	const lastUserMessageId =
		[...store.messages].reverse().find((message) => message.role === "user")
			?.id ?? null;
	useChatScroll(chatFlow, lastUserMessageId, store.messages.length > 0);
	const [globalError, setGlobalError] = useState<string | null>(null);
	const [showCanvas, setShowCanvas] = useState(false);
	const details = useDetailsPanel();
	const [hiddenPathActionsMessageId, setHiddenPathActionsMessageId] = useState<
		string | null
	>(null);
	const [knowledgeGapNotices, setKnowledgeGapNotices] = useState<
		KnowledgeGapNoticeRead[]
	>([]);

	/** 主动开新对话时离开的那段，空白页上给出回去的入口。 */
	const [previousSessionId, setPreviousSessionId] = useState<string | null>(
		null,
	);

	const executionIdRef = useRef<string | null>(null);
	const hasCompleteProfileRef = useRef(false);
	const recoveryMetaRef = useRef<SessionRecoveryMeta | null>(null);
	const consumedPendingMessageIdRef = useRef<number | null>(null);
	/** 页面最近一次填进输入框的文字：学生没改过它，就可以换成新的。 */
	const prefilledTextRef = useRef<string | null>(null);
	const resetConversationOnNextSendRef = useRef(false);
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
	const { context: returningContext, refresh: refreshContext } =
		useReturningContext(token, widgetState === "EXPANDED");
	const { draft: pendingDraft, refresh: refreshDraft } = usePendingDraft(
		token,
		widgetState === "EXPANDED",
	);
	const isLearningPathStage =
		hasLearningOutput ||
		store.messages.some(
			(m) =>
				Boolean(m.learningPath) ||
				Boolean(
					m.runTrace?.some(
						(t) =>
							t.agent === CHAT_AGENTS.intake || t.agent === CHAT_AGENTS.path,
					),
				),
		);

	const handleOpenPath = () => {
		setHiddenPathActionsMessageId(latestLearningPathMessageId);
		setWidgetState("WIDGET");
		navigate("/branch", { state: { justGeneratedPath: true } });
	};

	const latestKnowledgeGapNotice = Array.isArray(knowledgeGapNotices)
		? (knowledgeGapNotices.find((notice) => notice.read_at === null) ?? null)
		: null;

	const {
		recoveryStatus,
		retryRecovery,
		abandonRecovery,
		startNewSession,
		persistSession,
		leaveSession,
		clearPersistedSession,
		requestSession,
	} = useChatSession(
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
			leaveSession();
		},
		[clearPersistedSession, leaveSession],
	);

	const previousWidgetState = useRef(widgetState);
	useLayoutEffect(() => {
		const wasExpanded = previousWidgetState.current === "EXPANDED";
		previousWidgetState.current = widgetState;
		if (widgetState === "EXPANDED") {
			cardRef.current?.querySelector<HTMLTextAreaElement>("textarea")?.focus();
		} else if (wasExpanded) {
			// 收起动画途中学生已经移到页面里别的控件上：不把焦点抢回来。
			const active = document.activeElement;
			if (active === document.body || cardRef.current?.contains(active))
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

	const tilt = useCardTilt(
		cardRef,
		widgetState === "CENTER_INPUT" || widgetState === "WIDGET",
	);
	// 展开后尽量用满可视区，对话内容才有高度；超宽屏不必铺满（版面上限 1040×920）。
	const expandedCardVariant = {
		width: "min(1040px, calc(100vw - (var(--space-24) * 2)))",
		height: "min(920px, calc(100dvh - (var(--space-24) * 2)))",
	};

	const handleAccountFacts = useCallback(
		(next: AccountFacts) => {
			setFacts(next);
			refreshDraft();
		},
		[refreshDraft],
	);

	// 要打开的会话还没读回来：先不发消息，否则会发进一段新会话。
	const sendBlocked = pendingSession !== null || recoveryStatus !== "idle";
	const {
		sendMessage,
		stop,
		discardTurn,
		agentSteps,
		agentEvents,
		modelGuidance,
	} = useSessionTurn({
		token,
		isPending: isPending || sendBlocked,
		dispatch,
		setComposer,
		setGlobalError,
		chatActions,
		clearInvalidSessionAnchor,
		onAccountFacts: handleAccountFacts,
		shared: {
			executionId: executionIdRef,
			hasCompleteProfile: hasCompleteProfileRef,
			resetOnNextSend: resetConversationOnNextSendRef,
		},
	});

	const retryLearningPath = useCallback(() => {
		void sendMessage("重试生成学习路径");
	}, [sendMessage]);

	useEffect(() => {
		if (widgetState !== "EXPANDED") return;
		if (!pendingMessage) return;
		if (isPending || sendBlocked) return;
		if (consumedPendingMessageIdRef.current === pendingMessage.id) return;

		consumedPendingMessageIdRef.current = pendingMessage.id;
		clearPendingMessage();
		if (pendingMessage.mode === "draft") {
			// 学生自己写了内容：留着他的。上一次填入的文字原样没动，则换成这次的。
			const prefilled = prefilledTextRef.current;
			prefilledTextRef.current = pendingMessage.text;
			setComposer((current) => {
				const own =
					Boolean(current.image) ||
					(current.text.trim() !== "" && current.text !== prefilled);
				return own ? current : { text: pendingMessage.text, image: null };
			});
			return;
		}
		void sendMessage(pendingMessage.text);
	}, [
		clearPendingMessage,
		isPending,
		pendingMessage,
		sendBlocked,
		sendMessage,
		widgetState,
	]);

	// 打开指定会话（继续确认课程草案）：清空当前对话，把会话写进地址，由恢复逻辑读回来。
	useEffect(() => {
		if (widgetState !== "EXPANDED" || !pendingSession || isPending) return;
		clearPendingSession();
		if (pendingSession.sessionId === store.currentSessionId) return;
		requestSession(pendingSession.sessionId);
		discardTurn();
		setPreviousSessionId(null);
		executionIdRef.current = null;
		dispatch({ type: "NEW_SESSION" });
	}, [
		clearPendingSession,
		discardTurn,
		isPending,
		pendingSession,
		requestSession,
		store.currentSessionId,
		widgetState,
	]);

	/** 从空白对话开始。没发出的文字和图片留在输入框里；旧对话不删，空白页上可以回去。 */
	const startNewConversation = () => {
		discardTurn();
		setPreviousSessionId(startNewSession());
		executionIdRef.current = null;
		resetConversationOnNextSendRef.current = false;
		setKnowledgeGapNotices([]);
		dispatch({ type: "NEW_SESSION" });
		refreshContext();
		refreshDraft();
		composerRef.current?.focus();
	};

	// 撤回了唯一一条没发出的消息后，本机缓存也要跟着清掉，否则刷新会读回旧的一轮。
	const hasMessages = store.messages.length > 0;
	useEffect(() => {
		if (store.currentSessionId && !hasMessages) {
			clearPersistedSession(store.currentSessionId);
		}
	}, [store.currentSessionId, hasMessages, clearPersistedSession]);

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
			tilt.reset();
			setWidgetState("EXPANDED");
		}
	};

	const handleSubmit = () => {
		if (isPending || sendBlocked) return;
		if (!composer.text.trim() && !composer.image) return;
		void sendMessage(composer.text, composer.image, { fromComposer: true });
	};

	// 失败后的通用重试：把出错回复之前最近的一条用户消息再发一次
	function retryLastUserMessage(errorMessageId: string) {
		const index = store.messages.findIndex((m) => m.id === errorMessageId);
		const lastUser = [...store.messages.slice(0, index)]
			.reverse()
			.find((m) => m.role === "user");
		if (lastUser)
			void sendMessage(lastUser.content, lastUser.imageAttachment ?? null, {
				turnId: lastUser.turnId,
			});
	}

	const followGap = async (gapId: string) => {
		if (token) await followKnowledgeGap(token, gapId);
	};

	const guidance =
		modelGuidance ??
		(needsSetup ? { errorCode: "MODEL_NOT_CONFIGURED" } : null);
	useUnsentMessage(
		user?.uid ?? null,
		guidance?.errorCode === "MODEL_NOT_CONFIGURED" && !isPending,
		composer,
		store.currentSessionId,
	);
	useHoldUnsentContent(
		showCanvas || Boolean(composer.text.trim() || composer.image),
	);
	// 画像已完成、还没有路径时，在输入框上方给出下一步；输入框本身一直都在。
	const hasProfile =
		hasCompleteProfileRef.current || Boolean(returningContext?.hasProfile);
	const hasPaths =
		facts?.hasPaths ??
		(returningContext ? returningContext.currentCourse !== null : true);
	const collecting = latestSessionMessage?.type === "collecting";
	const draftElsewhere =
		pendingDraft && pendingDraft.sessionId !== store.currentSessionId
			? pendingDraft
			: null;
	const draftHere =
		pendingDraft && pendingDraft.sessionId === store.currentSessionId
			? pendingDraft
			: null;
	const showPathStart =
		hasProfile &&
		!hasPaths &&
		!isLearningPathStage &&
		!collecting &&
		!isPending &&
		!guidance &&
		!pendingDraft;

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
					rotateX: widgetState === "EXPANDED" ? 0 : tilt.rotateX,
					rotateY: widgetState === "EXPANDED" ? 0 : tilt.rotateY,
					cursor: widgetState === "EXPANDED" ? "default" : "pointer",
				}}
			>
				{widgetState === "EXPANDED" ? (
					<section
						className="session-panel"
						aria-label={`AI ${chatTitle(returningContext, isLearningPathStage)}`}
					>
						<header className="session-header">
							<div className="session-title-cluster">
								<div className="agent-face" data-ai-state={aiMood}>
									<span className="agent-face-glow" aria-hidden="true" />
									<AiEyes />
								</div>
								<div className="session-title-copy">
									<span className="session-title">
										{chatTitle(returningContext, isLearningPathStage)}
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
							{(store.messages.length > 0 ||
								recoveryStatus === "loading" ||
								recoveryStatus === "waiting") && (
								<button
									type="button"
									className="session-icon-button session-new-button"
									disabled={isPending}
									title={isPending ? "AI 回复完才能开始新对话" : "新对话"}
									onClick={startNewConversation}
								>
									<SquarePen size={18} aria-hidden="true" />
									<span>新对话</span>
								</button>
							)}
							<button
								type="button"
								className="session-icon-button"
								aria-expanded={details.open}
								aria-controls={DETAILS_PANEL_ID}
								aria-label="执行详情"
								title="执行详情"
								data-active={details.open || undefined}
								onClick={details.toggle}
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
							data-details={details.present || undefined}
						>
							<main className="chat-column" aria-label="对话内容">
								<div className="chat-flow" ref={setChatFlow}>
									{store.messages.length === 0 && (
										<ChatEmptyState
											context={returningContext}
											draft={draftElsewhere}
											previousSessionId={previousSessionId}
											onReturn={openSession}
											onResumeDraft={(draft) => openSession(draft.sessionId)}
											onPick={(text) => {
												setComposer((current) => ({ ...current, text }));
												composerRef.current?.focus();
											}}
										/>
									)}
									{latestKnowledgeGapNotice && (
										<div className="knowledge-notice-banner">
											<div>
												<h3>{latestKnowledgeGapNotice.title}</h3>
												<p>{latestKnowledgeGapNotice.body}</p>
											</div>
											<Button size="sm" onClick={startPathDraft}>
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
										return (
											<ChatMessageItem
												key={message.id}
												message={message}
												isLatest={!hasSubsequentUserMessage}
												isPending={isPending}
												onSendReply={sendMessage}
												onFollowKnowledgeGap={followGap}
												onRetryLearningPath={retryLearningPath}
												onRetryLast={retryLastUserMessage}
											/>
										);
									})}
								</div>

								<div className="composer-container">
									{guidance && (
										<ModelGuidanceCard
											info={guidance}
											returnTo={currentReturnPath(store.currentSessionId)}
										/>
									)}
									{showPathStart && (
										<div className="composer-path-actions">
											<p>先出一份课程草案，你确认后才会生成学习路径。</p>
											<Button size="sm" onClick={startPathDraft}>
												生成学习路径
											</Button>
										</div>
									)}
									{draftHere && !isPending && !guidance && (
										<DraftConfirmBar
											status={draftHere.status}
											onReply={sendMessage}
										/>
									)}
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
									{recoveryStatus === "waiting" && (
										<div className="composer-path-actions" role="status">
											<p>AI 还在处理上一条消息，完成后显示在这里。</p>
										</div>
									)}
									{recoveryStatus === "loading" && (
										<div className="composer-path-actions" role="status">
											<p>正在读取对话…</p>
										</div>
									)}
									{recoveryStatus === "error" && (
										<div className="composer-path-actions" role="alert">
											<p>对话读取失败。</p>
											<Button size="sm" onClick={retryRecovery}>
												重新读取
											</Button>
											<Button
												size="sm"
												variant="secondary"
												onClick={abandonRecovery}
											>
												开始新对话
											</Button>
										</div>
									)}
									<ChatComposer
										sendBlocked={sendBlocked}
										draft={composer}
										isPending={isPending}
										inputRef={composerRef}
										onChange={setComposer}
										onSubmit={handleSubmit}
										onStop={stop}
										onOpenCanvas={() => setShowCanvas(true)}
									/>
								</div>
							</main>

							<AnimatePresence onExitComplete={details.onExitComplete}>
								{details.open && (
									<AgentDetailsPanel
										key="details"
										id={DETAILS_PANEL_ID}
										agentSteps={agentSteps}
										agentEvents={agentEvents}
										isPending={isPending}
									/>
								)}
							</AnimatePresence>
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
						setComposer((current) => ({ ...current, image: base64Data }));
						setShowCanvas(false);
					}}
					onClose={() => setShowCanvas(false)}
				/>
			)}
		</StyledWrapper>
	);
}
