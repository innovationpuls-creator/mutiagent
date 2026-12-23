import { PenTool, Square, X } from "lucide-react";
import { type RefObject, useEffect } from "react";
import { ModelQuickSwitcher } from "../models/ModelQuickSwitcher";
import type { ComposerDraft } from "./useSessionTurn";

const HINT_ID = "ai-composer-hint";
const MAX_HEIGHT = 160;

interface ChatComposerProps {
	draft: ComposerDraft;
	sendBlocked?: boolean;
	isPending: boolean;
	inputRef: RefObject<HTMLTextAreaElement>;
	onChange: (draft: ComposerDraft) => void;
	onSubmit: () => void;
	onStop: () => void;
	onOpenCanvas: () => void;
}

function ImagePreview({ src, onRemove }: { src: string; onRemove(): void }) {
	return (
		<div className="image-preview-box">
			<img src={src} alt="Preview" className="preview-thumbnail" />
			<button
				type="button"
				className="delete-preview-button"
				onClick={onRemove}
				aria-label="删除图片"
			>
				<X size={12} aria-hidden="true" />
			</button>
		</div>
	);
}

/** 回复进行中是停止，其余时候是发送；同一个位置，不会同时出现。 */
function SendOrStop({
	isPending,
	canSend,
	onStop,
}: {
	isPending: boolean;
	canSend: boolean;
	onStop: () => void;
}) {
	if (isPending) {
		return (
			<button
				key="stop"
				type="button"
				className="submit-button"
				data-mode="stop"
				onClick={onStop}
				aria-label="停止回复"
				title="停止回复"
			>
				<Square size={14} fill="currentColor" aria-hidden="true" />
			</button>
		);
	}
	return (
		<button
			key="send"
			type="submit"
			className="submit-button"
			disabled={!canSend}
			aria-label="发送消息"
		>
			<span aria-hidden="true">+</span>
		</button>
	);
}

/** 对话输入区。始终可用，不会被别的操作按钮替换。 */
export function ChatComposer({
	draft,
	sendBlocked = false,
	isPending,
	inputRef,
	onChange,
	onSubmit,
	onStop,
	onOpenCanvas,
}: ChatComposerProps) {
	// biome-ignore lint/correctness/useExhaustiveDependencies: 文字变化（含程序填入）后重算高度
	useEffect(() => {
		const input = inputRef.current;
		if (!input) return;
		input.style.height = "";
		if (!draft.text) return;
		input.style.height = "auto";
		input.style.height = `${Math.min(input.scrollHeight, MAX_HEIGHT)}px`;
	}, [draft.text, inputRef]);

	return (
		<>
			{draft.image && (
				<ImagePreview
					src={draft.image}
					onRemove={() => onChange({ ...draft, image: null })}
				/>
			)}
			<form
				className="chat-composer"
				aria-describedby={HINT_ID}
				onSubmit={(event) => {
					event.preventDefault();
					if (!sendBlocked) onSubmit();
				}}
			>
				<div className="composer-model">
					<ModelQuickSwitcher />
				</div>
				<textarea
					aria-label="发送给 AI 的消息"
					rows={1}
					ref={inputRef}
					placeholder="输入你的学习情况..."
					value={draft.text}
					disabled={isPending}
					onChange={(event) => onChange({ ...draft, text: event.target.value })}
					onKeyDown={(event) => {
						if (event.key !== "Enter" || event.shiftKey) return;
						// 输入法选词时的回车不是发送
						if (event.nativeEvent.isComposing) return;
						event.preventDefault();
						if (!sendBlocked) onSubmit();
					}}
				/>
				<button
					type="button"
					className="pen-button"
					disabled={isPending}
					onClick={onOpenCanvas}
					aria-label="手写/绘图输入"
				>
					<PenTool className="w-4 h-4" />
				</button>
				<SendOrStop
					isPending={isPending}
					canSend={!sendBlocked && Boolean(draft.text.trim() || draft.image)}
					onStop={onStop}
				/>
			</form>
			<p className="sr-only" id={HINT_ID}>
				Enter 发送 · Shift+Enter 换行
			</p>
		</>
	);
}
