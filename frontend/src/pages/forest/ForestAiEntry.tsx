import { motion } from "framer-motion";
import { PenTool, X } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { Mascot } from "../../components/brand/Mascot";
import { MarkdownRenderer } from "../../components/markdown/MarkdownRenderer";
import {
	type ModelErrorInfo,
	ModelGuidanceCard,
} from "../../components/models/ModelGuidanceCard";
import { ModelQuickSwitcher } from "../../components/models/ModelQuickSwitcher";
import { MessageBubble } from "../../components/onboarding/MessageBubble";
import { Button } from "../../components/ui/Button";
import { HandwritingCanvas } from "../../components/ui/HandwritingCanvas";
import { whisperVariants } from "../../lib/motion";
import { registerPageMascot } from "../../lib/pageMascot";
import { motionTokens } from "../../styles/motion-tokens";
import type {
	ForestAttempt,
	ForestQuiz,
	ForestQuizQuestion,
} from "../../types/forest";
import { ForestAiStarter } from "./ForestAiStarter";
import type { ForestAiStatus, ForestMessage } from "./forestAnswers";
import "./forest-ai.css";

export interface ForestAiPanelProps {
	quiz: ForestQuiz | null;
	attempt: ForestAttempt | null;
	selectedQuestion: ForestQuizQuestion | null;
	aiStatus: ForestAiStatus;
	aiGuidance?: ModelErrorInfo | null;
	messages: ForestMessage[];
	reduceMotion: boolean;
	onAskForestAi(customMessage?: string, attachment?: string | null): void;
}

function ForestAiMessage({
	message,
	reduceMotion,
}: {
	message: ForestMessage;
	reduceMotion: boolean;
}) {
	if (message.role === "user") {
		return (
			<motion.div
				className="forest-message-bubble-user-container"
				variants={whisperVariants}
				initial={reduceMotion ? false : "initial"}
				animate="animate"
			>
				<MessageBubble
					content={message.content}
					imageAttachment={message.imageAttachment}
				/>
			</motion.div>
		);
	}
	return (
		<motion.div
			className="forest-message-bubble-assistant"
			variants={whisperVariants}
			initial={reduceMotion ? false : "initial"}
			animate="animate"
		>
			<MarkdownRenderer content={message.content} />
		</motion.div>
	);
}

function ForestAiMessages({
	messages,
	reduceMotion,
}: Pick<ForestAiPanelProps, "messages" | "reduceMotion">) {
	if (messages.length === 0) return null;
	return (
		<div className="forest-ai-messages-scroll">
			<div className="forest-ai-messages-list">
				{messages.map((message) => (
					<ForestAiMessage
						key={message.id}
						message={message}
						reduceMotion={reduceMotion}
					/>
				))}
			</div>
		</div>
	);
}

function ForestImagePreview({
	imageAttachment,
	onRemove,
}: {
	imageAttachment: string;
	onRemove(): void;
}) {
	return (
		<div className="image-preview-box">
			<img src={imageAttachment} alt="预览" className="preview-thumbnail" />
			<Button
				variant="icon"
				size="sm"
				className="delete-preview-button"
				aria-label="移除图片"
				icon={<X aria-hidden="true" />}
				onClick={onRemove}
			/>
		</div>
	);
}

interface ForestComposerFormProps {
	inputValue: string;
	isStreaming: boolean;
	canSend: boolean;
	onInputChange(value: string): void;
	onOpenCanvas(): void;
	onSend(): void;
}

function ForestComposerForm(props: ForestComposerFormProps) {
	const {
		inputValue,
		isStreaming,
		canSend,
		onInputChange,
		onOpenCanvas,
		onSend,
	} = props;
	return (
		<form
			className="chat-composer"
			onSubmit={(e) => {
				e.preventDefault();
				onSend();
			}}
		>
			<Button
				variant="icon"
				size="sm"
				className="pen-button"
				onClick={onOpenCanvas}
				title="手写画板"
				aria-label="手写画板"
				disabled={isStreaming}
				icon={<PenTool aria-hidden="true" />}
			/>
			<textarea
				value={inputValue}
				onChange={(e) => onInputChange(e.target.value)}
				rows={1}
				placeholder="向 AI 助教追问…"
				disabled={isStreaming}
				onKeyDown={(e) => {
					if (e.key === "Enter" && !e.shiftKey) {
						e.preventDefault();
						onSend();
					}
				}}
			/>
			<Button
				type="submit"
				size="sm"
				className="submit-button"
				disabled={!canSend}
			>
				发送
			</Button>
		</form>
	);
}

function ForestAiComposer({
	quiz,
	aiStatus,
	onAskForestAi,
}: Pick<ForestAiPanelProps, "quiz" | "aiStatus" | "onAskForestAi">) {
	const [showCanvas, setShowCanvas] = useState(false);
	const [imageAttachment, setImageAttachment] = useState<string | null>(null);
	const [inputValue, setInputValue] = useState("");

	const isStreaming = aiStatus === "streaming";
	const canSend = !isStreaming && Boolean(inputValue.trim() || imageAttachment);
	const send = () => {
		if (!canSend) return;
		onAskForestAi(inputValue, imageAttachment);
		setInputValue("");
		setImageAttachment(null);
	};

	return (
		<>
			{quiz && (
				<div className="forest-composer-container">
					<ModelQuickSwitcher />

					{imageAttachment && (
						<ForestImagePreview
							imageAttachment={imageAttachment}
							onRemove={() => setImageAttachment(null)}
						/>
					)}
					<ForestComposerForm
						inputValue={inputValue}
						isStreaming={isStreaming}
						canSend={canSend}
						onInputChange={setInputValue}
						onOpenCanvas={() => setShowCanvas(true)}
						onSend={send}
					/>
				</div>
			)}

			{showCanvas && (
				<HandwritingCanvas
					onSave={(data) => {
						setImageAttachment(data);
						setShowCanvas(false);
					}}
					onClose={() => setShowCanvas(false)}
				/>
			)}
		</>
	);
}

export function ForestAiPanel({
	quiz,
	attempt,
	selectedQuestion,
	aiStatus,
	aiGuidance,
	messages,
	reduceMotion,
	onAskForestAi,
}: ForestAiPanelProps) {
	return (
		<motion.aside
			className="forest-ai-panel"
			data-empty={messages.length === 0}
			initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
			animate={reduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
			transition={motionTokens.routeStudent}
			aria-label="AI 助教对话解析"
		>
			<header className="forest-ai-header">
				<span>AI 助教</span>
			</header>

			<ForestAiMessages messages={messages} reduceMotion={reduceMotion} />
			{/* 还没有题目：深墨面板不空着，先说清题目生成后助教能做什么 */}
			{!quiz && (
				<p className="forest-ai-waiting">
					题目生成后，可以向 AI 助教询问考点和解题思路。
				</p>
			)}
			{messages.length === 0 && quiz && (
				<ForestAiStarter
					quiz={quiz}
					attempt={attempt}
					question={selectedQuestion}
					disabled={aiStatus === "streaming"}
					onAsk={(prompt) => onAskForestAi(prompt)}
				/>
			)}

			{aiGuidance && <ModelGuidanceCard info={aiGuidance} />}

			<ForestAiComposer
				quiz={quiz}
				aiStatus={aiStatus}
				onAskForestAi={onAskForestAi}
			/>
		</motion.aside>
	);
}

export function ForestTutorEntry({
	resultOpen,
	...props
}: ForestAiPanelProps & { resultOpen: boolean }) {
	const trigger = useRef<HTMLElement>(null);
	useLayoutEffect(() => {
		const element = trigger.current;
		return element && !resultOpen ? registerPageMascot(element) : undefined;
	}, [resultOpen]);

	return (
		<details
			className="forest-ai-disclosure"
			data-result-open={resultOpen || undefined}
			onKeyDown={(event) => {
				if (event.key !== "Escape" || !event.currentTarget.open) return;
				event.stopPropagation();
				event.currentTarget.open = false;
				trigger.current?.focus();
			}}
		>
			<summary ref={trigger}>
				<span>{props.attempt ? "查看 AI 解析" : "问 AI 助教"}</span>
				<Mascot size="perch" look="down-left" still />
			</summary>
			<ForestAiPanel {...props} />
		</details>
	);
}
