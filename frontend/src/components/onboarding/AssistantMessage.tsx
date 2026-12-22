import styled from "styled-components";
import type { ChatMessage, QuestionBoxOption } from "../../types/chat";
import { AgentRunTimeline } from "./AgentRunTimeline";
import { StreamingText } from "./StreamingText";

interface SystemMessageProps {
	message: ChatMessage;
}

export function SystemMessage({ message }: SystemMessageProps) {
	return (
		<div
			style={{
				width: "fit-content",
				maxInlineSize: "min(100%, var(--container-narrow))",
				borderRadius: "var(--radius-md)",
				padding: "var(--space-8) var(--space-16)",
				background:
					message.status === "error"
						? "var(--color-error-bg)"
						: "var(--color-surface-inset)",
				color:
					message.status === "error"
						? "var(--color-error)"
						: "var(--color-text-secondary)",
				fontFamily: "var(--font-body)",
				fontSize: "var(--text-caption)",
				lineHeight: 1.6,
				alignSelf: "center",
			}}
		>
			{message.content}
		</div>
	);
}

interface AssistantMessageProps {
	message: ChatMessage;
	onSendReply?: (text: string) => void;
	onRetryLearningPath?: () => void;
	onRetryLast?: () => void;
	disabled?: boolean;
	showTimeline?: boolean;
}

function normalizeQuestionOption(
	option: QuestionBoxOption | string,
): QuestionBoxOption {
	if (typeof option !== "string") return option;
	return {
		label: option,
		value: option,
		description: "",
		target_fields: [],
		fills: {},
	};
}

export function AssistantMessage({
	message,
	onSendReply,
	onRetryLearningPath,
	onRetryLast,
	disabled,
	showTimeline = true,
}: AssistantMessageProps) {
	return (
		<div
			style={{
				display: "flex",
				flexDirection: "column",
				gap: "var(--space-8)",
			}}
		>
			{showTimeline && message.runTrace && message.runTrace.length > 0 && (
				<AgentRunTimeline steps={message.runTrace} status={message.status} />
			)}

			{message.status === "pending" && !message.content ? (
				<div
					style={{
						display: "flex",
						alignItems: "center",
						gap: "var(--space-8)",
						padding: "var(--space-12) var(--space-16)",
						borderRadius: "var(--radius-md)",
						background: "var(--color-surface-inset)",
						fontFamily: "var(--font-body)",
						fontSize: "var(--text-caption)",
						color: "var(--color-text-secondary)",
					}}
				>
					<span>处理中...</span>
				</div>
			) : message.content ? (
				<StreamingText content={message.content} status={message.status} />
			) : null}

			{message.agentAnswer?.questionBox && onSendReply && (
				<QuestionBoxPanel>
					<p>{message.agentAnswer.questionBox.question}</p>
					<div>
						{(
							message.agentAnswer.questionBox.options as Array<
								QuestionBoxOption | string
							>
						)
							.map(normalizeQuestionOption)
							.map((option) => (
								<button
									key={`${option.label}:${option.value}`}
									aria-label={option.label}
									type="button"
									disabled={disabled || !onSendReply}
									onClick={() => onSendReply?.(option.label)}
								>
									<span>{option.label}</span>
									{option.description ? (
										<small>{option.description}</small>
									) : null}
								</button>
							))}
					</div>
				</QuestionBoxPanel>
			)}

			{message.stopped && (
				<StoppedNote>
					<span>已停止，这条回复不完整。</span>
					{onRetryLast && (
						<button type="button" onClick={onRetryLast} disabled={disabled}>
							重新回答
						</button>
					)}
				</StoppedNote>
			)}

			{message.status === "error" && message.error && (
				<ErrorBlock>
					<div>{message.error}</div>
					{message.retryAction === "retry_learning_path" &&
					onRetryLearningPath ? (
						<RetryButton
							type="button"
							onClick={onRetryLearningPath}
							disabled={disabled}
						>
							重试生成学习路径
						</RetryButton>
					) : onRetryLast ? (
						<RetryButton
							type="button"
							onClick={onRetryLast}
							disabled={disabled}
						>
							重试
						</RetryButton>
					) : null}
				</ErrorBlock>
			)}
		</div>
	);
}

const QuestionBoxPanel = styled.div`
  display: grid;
  gap: var(--space-12);
  inline-size: fit-content;
  max-inline-size: min(100%, var(--container-narrow));
  font-family: var(--font-body);

  p {
    margin: 0;
    color: var(--color-text-primary);
    font-size: var(--text-body-sm);
    line-height: 1.8;
    text-wrap: pretty;
  }

  div {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-8);
  }

  button {
    display: inline-flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-4);
    min-block-size: calc(var(--space-40) + var(--space-4));
    border: 1px solid var(--color-border);
    border-radius: var(--radius-full);
    background: transparent;
    color: var(--color-text-primary);
    cursor: pointer;
    font-family: var(--font-body);
    font-size: var(--text-button);
    font-weight: var(--font-weight-medium);
    line-height: 1.4;
    padding: var(--space-12) var(--space-16);
    text-align: start;
    transition:
      transform var(--duration-fast) var(--ease-lazy),
      opacity var(--duration-fast) var(--ease-lazy);
  }

  button small {
    color: var(--color-text-muted);
    font-size: var(--text-caption);
    font-weight: var(--font-weight-regular);
    line-height: 1.5;
  }

  button:hover:not(:disabled) {
    transform: translateY(calc(var(--space-4) * -1));
  }

  button:disabled {
    cursor: not-allowed;
    opacity: 0.64;
  }

  @media (prefers-reduced-motion: reduce) {
    button {
      transition: opacity var(--duration-instant) ease;
      transform: none;
    }
  }
`;

const StoppedNote = styled.p`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-4) var(--space-12);
  margin: 0;
  color: var(--color-text-secondary);
  font-family: var(--font-body);
  font-size: var(--text-caption);

  button {
    min-block-size: calc(var(--space-40) + var(--space-4));
    border: none;
    background: transparent;
    color: var(--color-secondary);
    cursor: pointer;
    font: inherit;
    font-weight: var(--font-weight-medium);
    text-decoration: underline;
    text-underline-offset: var(--space-4);
  }

  button:disabled {
    cursor: not-allowed;
    opacity: 0.64;
  }
`;

const ErrorBlock = styled.div`
  display: grid;
  gap: var(--space-12);
  border-radius: var(--radius-md);
  padding: var(--space-8) var(--space-16);
  background: var(--color-error-bg);
  color: var(--color-error);
  font-family: var(--font-body);
  font-size: var(--text-caption);
  line-height: 1.6;
`;

const RetryButton = styled.button`
  inline-size: fit-content;
  border: none;
  border-radius: var(--radius-full);
  background: var(--color-primary);
  color: var(--color-text-inverse);
  padding: var(--space-12) var(--space-16);
  font-family: var(--font-body);
  font-size: var(--text-button);
  font-weight: var(--font-weight-medium);
  line-height: 1;
  cursor: pointer;
  box-shadow: var(--shadow-sm);
  transition:
    transform var(--duration-fast) var(--ease-lazy),
    opacity var(--duration-fast) var(--ease-lazy);

  &:hover:not(:disabled) {
    transform: translateY(calc(var(--space-4) * -1));
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.64;
  }

  @media (prefers-reduced-motion: reduce) {
    transition: opacity var(--duration-instant) ease;
    transform: none;
  }
`;
