import { AnimatePresence } from "framer-motion";
import { Pause, PenLine, Play, RotateCcw, Settings2 } from "lucide-react";
import {
	type FormEvent,
	type KeyboardEvent,
	type MouseEvent,
	useEffect,
	useRef,
	useState,
} from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "../../components/ui/Button";
import type { ActionNotice, ActionState } from "../../lib/ai-action";
import { Grow } from "../../lib/motion";
import { anchorProps } from "../../lib/presence";
import {
	LEAF_GENERATE_ANCHOR,
	type LeafGenerationSummary,
} from "./useLeafGeneration";

const MAX_FOCUS_CHARS = 2000;

interface LeafGenerateControlProps {
	state: ActionState | undefined;
	summary: LeafGenerationSummary;
	/** 本章有没完成的重新生成：可以接着做，也可以换个侧重点从头开始。 */
	regenerating: boolean;
	onStart: (mode: "generate" | "regenerate", focus?: string) => void;
	onPause: () => void;
}

type ButtonIntent = "generate" | "pause" | "resume" | "retry" | "regenerate";

function buttonIntent(
	state: ActionState | undefined,
	summary: LeafGenerationSummary,
	regenerating: boolean,
): ButtonIntent {
	const phase = state?.phase ?? "idle";
	if (phase === "submitting" || phase === "running") return "pause";
	if (summary.failed > 0) return "retry";
	if (phase === "paused") return "resume";
	if (phase === "settled" || phase === "succeeded") return "regenerate";
	// 重新生成被错误打断（登录过期、连接失败）：做了一半，仍是接着做，不是从零生成。
	return regenerating ? "resume" : "generate";
}

const INTENT_LABEL: Record<ButtonIntent, string> = {
	generate: "让 AI 生成本章内容",
	pause: "暂停生成",
	resume: "继续生成",
	retry: "重试未完成的小节",
	regenerate: "按侧重点重新生成",
};

const INTENT_ICON = {
	generate: <PenLine aria-hidden="true" />,
	pause: <Pause aria-hidden="true" />,
	resume: <Play aria-hidden="true" />,
	retry: <RotateCcw aria-hidden="true" />,
	regenerate: <PenLine aria-hidden="true" />,
} as const;

/** 状态行：一句如实的话，告诉学生现在到哪了。 */
export function statusText(
	state: ActionState | undefined,
	summary: LeafGenerationSummary,
): string | null {
	const phase = state?.phase ?? "idle";
	const progress =
		summary.total > 0 ? ` · ${summary.composed}/${summary.total} 节` : "";
	if (phase === "submitting")
		return state?.notice?.kind === "busy"
			? "排队中，稍后自动重试"
			: "正在交给 AI";
	if (phase === "running") return `生成中${progress}`;
	if (phase === "paused") return `已暂停${progress}`;
	if (phase === "partial") return `部分完成${progress}`;
	if (phase === "succeeded") return "本章已生成";
	return null;
}

function isSettingsAction(notice: ActionNotice): boolean {
	return (
		notice.action === "open_model_settings" ||
		notice.action === "reauthorize_provider"
	);
}

function NoticeLine({ notice }: { notice: ActionNotice }) {
	const navigate = useNavigate();
	const urgent = notice.kind === "error" || notice.kind === "busy_exhausted";
	return (
		<Grow className="leaf-gen-notice">
			<div data-kind={notice.kind} role={urgent ? "alert" : "status"}>
				<span>{notice.message}</span>
				{isSettingsAction(notice) ? (
					<Button
						variant="ghost"
						size="sm"
						icon={<Settings2 aria-hidden="true" />}
						onClick={() => navigate("/settings/models")}
					>
						去模型设置
					</Button>
				) : null}
			</div>
		</Grow>
	);
}

interface FocusPanelProps {
	onSubmit: (focus: string) => void;
	onClose: () => void;
}

/** 重新生成前问一句侧重点：打开即聚焦，Esc 关闭（VS-7）。 */
function FocusPanel({ onSubmit, onClose }: FocusPanelProps) {
	const [focus, setFocus] = useState("");
	const fieldRef = useRef<HTMLTextAreaElement>(null);
	useEffect(() => fieldRef.current?.focus(), []);
	const submit = (event: FormEvent) => {
		event.preventDefault();
		if (focus.trim()) onSubmit(focus.trim());
	};
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key === "Escape") onClose();
	};
	return (
		<Grow className="leaf-gen-focus">
			<form
				aria-label="重新生成的侧重点"
				onSubmit={submit}
				onKeyDown={onKeyDown}
			>
				<label htmlFor="leaf-gen-focus-field">下一版需要侧重哪里？</label>
				<textarea
					id="leaf-gen-focus-field"
					ref={fieldRef}
					value={focus}
					maxLength={MAX_FOCUS_CHARS}
					rows={3}
					placeholder="例如：多一些例子，少一些概念铺垫"
					onChange={(event) => setFocus(event.target.value)}
				/>
				<div className="leaf-gen-focus-actions">
					<Button variant="ghost" size="sm" onClick={onClose}>
						取消
					</Button>
					<Button
						type="submit"
						variant="primary"
						size="sm"
						disabled={!focus.trim()}
					>
						开始重新生成
					</Button>
				</div>
			</form>
		</Grow>
	);
}

/**
 * 双击保护：第一下让按钮换了含义（生成 → 暂停），紧跟的第二下是同一个手势的余波，
 * 不当作新的意图。只看“同一按钮上两次点击”的间隔，不影响页面刚加载时的点击。
 */
const DOUBLE_CLICK_MS = 400;

function useDoubleClickGuard() {
	const last = useRef<{ at: number; intent: ButtonIntent } | null>(null);
	return (intent: ButtonIntent, at: number): boolean => {
		const echo =
			last.current !== null &&
			last.current.intent !== intent &&
			at - last.current.at < DOUBLE_CLICK_MS;
		if (!echo) last.current = { at, intent };
		return echo;
	};
}

/** 按钮的点击语义与“侧重点”面板的开合。 */
function useGenerateIntent({
	state,
	summary,
	regenerating,
	onStart,
	onPause,
}: LeafGenerateControlProps) {
	const intent = buttonIntent(state, summary, regenerating);
	const [focusOpen, setFocusOpen] = useState(false);
	const triggerRef = useRef<HTMLButtonElement>(null);
	/** 打开面板的按钮：取消后焦点回到它。 */
	const openerRef = useRef<HTMLButtonElement | null>(null);
	const toggleFocus = (event: MouseEvent<HTMLButtonElement>) => {
		openerRef.current = event.currentTarget;
		setFocusOpen((open) => !open);
	};
	const needsFocus = state?.notice?.kind === "needs_focus";
	useEffect(() => {
		if (needsFocus) setFocusOpen(true);
	}, [needsFocus]);
	const isEcho = useDoubleClickGuard();
	return {
		intent,
		focusOpen,
		triggerRef,
		needsFocus,
		toggleFocus,
		onClick(event: MouseEvent<HTMLButtonElement>) {
			if (isEcho(intent, event.timeStamp)) return;
			if (intent === "pause") onPause();
			else if (intent === "regenerate") toggleFocus(event);
			else {
				setFocusOpen(false);
				onStart("generate");
			}
		},
		closeFocus() {
			setFocusOpen(false);
			(openerRef.current ?? triggerRef.current)?.focus();
		},
		submitFocus(focus: string) {
			setFocusOpen(false);
			onStart("regenerate", focus);
		},
	};
}

export function LeafGenerateControl(props: LeafGenerateControlProps) {
	const { state, summary, regenerating } = props;
	const control = useGenerateIntent(props);
	const { intent } = control;
	const status = statusText(state, summary);
	const notice =
		state?.notice && !control.needsFocus && state.notice.kind !== "busy"
			? state.notice
			: null;
	return (
		<div className="leaf-gen-control">
			<div className="leaf-gen-row">
				{status ? (
					<span className="leaf-gen-status" data-phase={state?.phase}>
						{status}
					</span>
				) : null}
				<Button
					ref={control.triggerRef}
					// 只有“还没生成”时生成是这一页要做的事（珊瑚）；重新生成、暂停都是次要动作，
					// 珊瑚留给页尾“读完这一节”的下一步（样板链路 R5）。
					variant={
						intent === "generate"
							? "primary"
							: intent === "pause"
								? "secondary"
								: "ghost"
					}
					size="sm"
					icon={INTENT_ICON[intent]}
					aria-expanded={
						intent === "regenerate" ? control.focusOpen : undefined
					}
					onClick={control.onClick}
					{...anchorProps(LEAF_GENERATE_ANCHOR)}
				>
					{INTENT_LABEL[intent]}
				</Button>
				{regenerating && (intent === "resume" || intent === "retry") ? (
					<Button
						variant="ghost"
						size="sm"
						icon={INTENT_ICON.regenerate}
						aria-expanded={control.focusOpen}
						onClick={control.toggleFocus}
					>
						换个侧重点重新生成
					</Button>
				) : null}
			</div>
			<AnimatePresence initial={false}>
				{notice ? (
					<NoticeLine
						key={`${notice.kind}:${notice.message}`}
						notice={notice}
					/>
				) : null}
				{control.focusOpen ? (
					<FocusPanel
						key="focus"
						onClose={control.closeFocus}
						onSubmit={control.submitFocus}
					/>
				) : null}
			</AnimatePresence>
		</div>
	);
}
