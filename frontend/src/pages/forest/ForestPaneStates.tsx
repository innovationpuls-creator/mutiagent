import { motion } from "framer-motion";
import type { ReactNode, RefObject } from "react";
import { Link } from "react-router-dom";
import { Button } from "../../components/ui/Button";
import { useVerb } from "../../lib/motion";
import type { ForestQuiz, ForestQuizSession } from "../../types/forest";

interface ForestPaneMessageProps {
	/** 读屏用的状态名。 */
	label: string;
	title: string;
	note?: string | null;
	/** loading / generating：读屏播报，按钮区可以为空。 */
	busy?: boolean;
	tone?: "error";
	/** 进场由动词按档位处理，这里只为兼容调用方保留。 */
	reduceMotion?: boolean;
	children?: ReactNode;
	headingRef?: RefObject<HTMLHeadingElement>;
	footer?: ReactNode;
}

/**
 * 作答面的状态版：加载、出错、未解锁、没有题、出题中都放进同一块深墨里，
 * 一句状态（40 号）+ 一行说明 + 操作，版面和作答时一致，不再换成另一张卡。
 */
export function ForestPaneMessage({
	label,
	title,
	note,
	busy = false,
	tone,
	children,
	headingRef,
	footer,
}: ForestPaneMessageProps) {
	const reveal = useVerb("reveal");
	return (
		<motion.div
			className="forest-question-panel forest-pane-message brand-ink"
			data-travel-part="self"
			data-tone={tone}
			aria-label={label}
			initial={reveal.pose({ opacity: 0, y: 16 })}
			animate={{ opacity: 1, y: 0, transition: reveal.enter }}
		>
			<h2
				className="forest-pane-say"
				role={busy ? "status" : undefined}
				ref={headingRef}
				tabIndex={headingRef ? -1 : undefined}
			>
				{title}
			</h2>
			{note && (
				<p className="forest-pane-note" role={tone ? "alert" : undefined}>
					{note}
				</p>
			)}
			{children && <div className="forest-pane-actions">{children}</div>}
			{footer}
		</motion.div>
	);
}

export function ForestBackLink() {
	return (
		<Link className="forest-text-button" to="/forest">
			返回章节列表
		</Link>
	);
}

interface ForestQuizAbsentProps {
	session: ForestQuizSession;
	quiz: ForestQuiz | null;
	isGenerating: boolean;
	errorMessage: string | null;
	reduceMotion: boolean;
	onGenerate(regenerate: boolean): void;
	onReload(): void;
	headingRef?: RefObject<HTMLHeadingElement>;
	footer?: ReactNode;
}

/** 还不能作答的几种情况：未解锁、没有题、正在出题、出题失败。能作答时返回 null。 */
export function ForestQuizAbsent(props: ForestQuizAbsentProps) {
	const { session, quiz, isGenerating, errorMessage, reduceMotion } = props;
	const common = { reduceMotion };
	if (session.progress.state === "locked") {
		return (
			<ForestPaneMessage
				{...common}
				label="章节尚未解锁"
				title={`${session.chapter.title}尚未解锁`}
				note="通过上一章测验后可以作答。"
			>
				<ForestBackLink />
			</ForestPaneMessage>
		);
	}
	if (isGenerating || quiz?.status === "generating") {
		return <ForestGenerating {...props} />;
	}
	if (quiz?.status === "error" || (quiz && quiz.questions.length === 0)) {
		return <ForestGenerationFailed {...props} />;
	}
	if (quiz) return null;
	return (
		<ForestPaneMessage
			{...common}
			footer={props.footer}
			label="这一章还没有测验题"
			title="这一章还没有测验题"
			note={errorMessage ?? "生成后开始作答，约 30–60 秒。"}
			tone={errorMessage ? "error" : undefined}
		>
			<Button onClick={() => props.onGenerate(false)}>生成测验</Button>
			<ForestBackLink />
		</ForestPaneMessage>
	);
}

function ForestGenerating({
	quiz,
	isGenerating,
	reduceMotion,
	onReload,
	headingRef,
	footer,
}: ForestQuizAbsentProps) {
	return (
		<ForestPaneMessage
			reduceMotion={reduceMotion}
			label="正在出题"
			title="正在出题"
			headingRef={headingRef}
			footer={footer}
			note="约 30–60 秒，请留在本页。"
			busy
		>
			{isGenerating ? (
				<Button disabled>生成中</Button>
			) : (
				// 别处触发的出题（quiz.status = generating）：本页不知道何时完成，给一个刷新。
				quiz && <Button onClick={onReload}>重新加载</Button>
			)}
		</ForestPaneMessage>
	);
}

function ForestGenerationFailed({
	quiz,
	errorMessage,
	reduceMotion,
	onGenerate,
	headingRef,
	footer,
}: ForestQuizAbsentProps) {
	const reason =
		errorMessage || quiz?.generation_error || "这次没有生成出题目。";
	return (
		<ForestPaneMessage
			reduceMotion={reduceMotion}
			label="出题失败"
			title="出题失败"
			headingRef={headingRef}
			footer={footer}
			note={reason}
			tone="error"
		>
			<Button onClick={() => onGenerate(true)}>重新生成</Button>
			<ForestBackLink />
		</ForestPaneMessage>
	);
}
