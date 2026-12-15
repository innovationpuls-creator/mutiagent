import {
	AnimatePresence,
	motion,
	useMotionValue,
	useSpring,
	useTransform,
} from "framer-motion";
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
import { useAiWidget } from "../../contexts/AiWidgetContext";
import { useAuth } from "../../contexts/AuthContext";
import { type Mood, presenceStore } from "../../lib/presence";
import { hasCompleteBasicProfileSessionMessage } from "../../lib/profileContract";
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
import type { ChatMessage } from "../../types/chat";
import { CourseKnowledgeCard } from "../learning/CourseKnowledgeCard";
import { LearningPathCard } from "../learning/LearningPathCard";
import { ModelGuidanceCard } from "../models/ModelGuidanceCard";
import { ModelQuickSwitcher } from "../models/ModelQuickSwitcher";
import { Button } from "../ui/Button";
import { HandwritingCanvas } from "../ui/HandwritingCanvas";
import { AgentDetailsPanel, useDetailsPanel } from "./AgentDetailsPanel";
import { AgentRunTimeline } from "./AgentRunTimeline";
import { AiEyes } from "./AiEyes";
import { StyledWrapper } from "./AiGreetingInput.styles";
import { AssistantMessage, SystemMessage } from "./AssistantMessage";
import { currentProgressLabel } from "./agentSteps";
import { ChatCard } from "./ChatCard";
import {
	ChatEmptyState,
	chatTitle,
	useReturningContext,
} from "./ChatEmptyState";
import { MessageBubble } from "./MessageBubble";
import { ProfileStepper } from "./ProfileStepper";
import { isStructuredMessage } from "./sessionTimeline";
import { useSessionTurn } from "./useSessionTurn";

const CHAT_PRESENCE_MOOD: Record<
	"error" | "thinking" | "happy" | "idle",
	Mood | null
> = {
	error: "worried",
	thinking: "working",
	happy: "happy",
	idle: null,
};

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
	const [globalError, setGlobalError] = useState<string | null>(null);
	const [showCanvas, setShowCanvas] = useState(false);
	const details = useDetailsPanel();
	const [imageAttachment, setImageAttachment] = useState<string | null>(null);
	const [hiddenPathActionsMessageId, setHiddenPathActionsMessageId] = useState<
		string | null
	>(null);
	const [knowledgeGapNotices, setKnowledgeGapNotices] = useState<
		KnowledgeGapNoticeRead[]
	>([]);

	const executionIdRef = useRef<string | null>(null);
	const hasCompleteProfileRef = useRef(false);
	const recoveryMetaRef = useRef<SessionRecoveryMeta | null>(null);
	const consumedPendingMessageIdRef = useRef<number | null>(null);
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
	const returningContext = useReturningContext(
		token,
		widgetState === "EXPANDED" && store.messages.length === 0,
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

	const { sendMessage, agentSteps, agentEvents, modelGuidance } =
		useSessionTurn({
			token,
			isPending,
			dispatch,
			setInputValue,
			setGlobalError,
			chatActions,
			clearInvalidSessionAnchor,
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
								<div className="chat-flow" ref={chatFlowRef}>
									{store.messages.length === 0 && (
										<ChatEmptyState
											context={returningContext}
											onPick={(text) => {
												setInputValue(text);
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
						setImageAttachment(base64Data);
						setShowCanvas(false);
					}}
					onClose={() => setShowCanvas(false)}
				/>
			)}
		</StyledWrapper>
	);
}
