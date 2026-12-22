import type { ReactNode } from "react";
import type { ChatMessage } from "../../types/chat";
import { CourseKnowledgeCard } from "../learning/CourseKnowledgeCard";
import { LearningPathCard } from "../learning/LearningPathCard";
import { AgentRunTimeline } from "./AgentRunTimeline";
import { AssistantMessage, SystemMessage } from "./AssistantMessage";
import { ChatCard } from "./ChatCard";
import { MessageBubble } from "./MessageBubble";
import { isStructuredMessage } from "./sessionTimeline";

interface ChatMessageItemProps {
	message: ChatMessage;
	/** 之后没有学生的新消息：卡片上的按钮仍然可用。 */
	isLatest: boolean;
	isPending: boolean;
	showProfileTransition: boolean;
	onSendReply: (text: string) => void;
	onFollowKnowledgeGap: (gapId: string) => Promise<void>;
	onRetryLearningPath: () => void;
	onRetryLast: (messageId: string) => void;
}

function LearningOutput({ message }: { message: ChatMessage }) {
	return (
		<div className="assistant-structured-stack">
			{message.learningPath && <LearningPathCard path={message.learningPath} />}
			{message.courseKnowledge && (
				<CourseKnowledgeCard outline={message.courseKnowledge} />
			)}
		</div>
	);
}

function assistantContent(props: ChatMessageItemProps): ReactNode {
	const { message, isLatest, isPending } = props;
	if (message.learningPath || message.courseKnowledge) {
		return <LearningOutput message={message} />;
	}
	const disabled = !isLatest || isPending;
	const onSendReply = isLatest ? props.onSendReply : undefined;
	if (message.sessionMessage && isStructuredMessage(message.sessionMessage)) {
		return (
			<ChatCard
				message={message.sessionMessage}
				onSendReply={onSendReply}
				onFollowKnowledgeGap={isLatest ? props.onFollowKnowledgeGap : undefined}
				disabled={disabled}
				partialData={message.partialData ?? null}
				showProfileTransition={isLatest && props.showProfileTransition}
			/>
		);
	}
	const retryPath = message.retryAction === "retry_learning_path";
	const canRetryLast =
		isLatest && !retryPath && (message.status === "error" || message.stopped);
	return (
		<AssistantMessage
			message={message}
			onSendReply={onSendReply}
			onRetryLearningPath={retryPath ? props.onRetryLearningPath : undefined}
			onRetryLast={
				canRetryLast ? () => props.onRetryLast(message.id) : undefined
			}
			disabled={disabled}
			showTimeline={false}
		/>
	);
}

/** 对话里的一条消息：学生气泡、系统提示，或带智能体时间线的回复。 */
export function ChatMessageItem(props: ChatMessageItemProps) {
	const { message } = props;
	if (message.role === "user") {
		return (
			<MessageBubble
				content={message.content}
				imageAttachment={message.imageAttachment}
			/>
		);
	}
	if (message.role === "system") return <SystemMessage message={message} />;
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
			{assistantContent(props)}
		</div>
	);
}
