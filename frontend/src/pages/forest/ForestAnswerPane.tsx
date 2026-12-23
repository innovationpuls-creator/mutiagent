import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { type ReactNode, type RefObject, useId, useRef } from "react";
import { MarkdownRenderer } from "../../components/markdown/MarkdownRenderer";
import { SlideToSubmit } from "../../components/ui/SlideToSubmit";
import { TextAreaField } from "../../components/ui/TextField";
import { FOREST_SUBMIT_ANCHOR } from "../../lib/ai-action";
import { useVerb } from "../../lib/motion";
import { anchorProps } from "../../lib/presence";
import { motionTokens } from "../../styles/motion-tokens";
import type {
	ForestAttempt,
	ForestQuiz,
	ForestQuizQuestion,
} from "../../types/forest";
import { ForestChoiceList } from "./ForestChoiceList";
import { ForestCodeAnswer } from "./ForestCodeAnswer";
import { ForestImageAnswer } from "./ForestImageAnswer";
import { QUESTION_TYPE_LABELS, stripRubric } from "./forestAnswers";

export interface ForestQuestionPanelProps {
	quiz: ForestQuiz;
	attempt: ForestAttempt | null;
	selectedQuestion: ForestQuizQuestion | null;
	selectedAnswer: unknown;
	promptRef?: RefObject<HTMLDivElement>;
	/** 已作答的题目 id：题号短条据此显示“已答”。 */
	answeredIds: ReadonlySet<string>;
	canSubmit: boolean;
	unansweredCount?: number;
	isSubmitting: boolean;
	/** 提交中当前步骤的文字，显示在滑块轨道上。 */
	submitProgress?: string | null;
	/** 每次提交失败加一：滑块回位并轻摇。 */
	submitFailureKey?: number;
	errorMessage: string | null;
	reduceMotion: boolean;
	/** 底栏左侧的保存状态（已保存到本机 · 14:31）。 */
	saveStatus?: ReactNode;
	/** 作答面最下面一行：草稿冲突、待确认提交时的操作按钮，以及复盘结论（不随作答区禁用）。 */
	footer?: ReactNode;
	/** 草稿未就绪、图片读取中、提交中、有待确认提交时整块作答区禁用。 */
	locked: boolean;
	onSelectQuestion(questionId: string): void;
	onUpdateAnswer(questionId: string, value: unknown): void;
	onImageReading?(reading: boolean): void;
	onSubmit(): void;
}

export interface ForestQuestionCardProps {
	question: ForestQuizQuestion;
	selectedAnswer: unknown;
	promptRef?: RefObject<HTMLDivElement>;
	reduceMotion: boolean;
	onUpdateAnswer(questionId: string, value: unknown): void;
	onImageReading?(reading: boolean): void;
}

function ForestAnswerInput({
	question,
	selectedAnswer,
	onUpdateAnswer,
	onImageReading,
}: Omit<ForestQuestionCardProps, "reduceMotion">) {
	const answerProps = { question, selectedAnswer, onUpdateAnswer };
	if (question.type === "single_choice")
		return <ForestChoiceList {...answerProps} />;
	if (question.type === "image_upload") {
		return (
			<ForestImageAnswer {...answerProps} onImageReading={onImageReading} />
		);
	}
	if (question.type === "code") return <ForestCodeAnswer {...answerProps} />;
	if (question.type === "short_answer") {
		return (
			<TextAreaField
				label="简答答案"
				rows={6}
				value={typeof selectedAnswer === "string" ? selectedAnswer : ""}
				onChange={(event) =>
					onUpdateAnswer(question.question_id, event.target.value)
				}
			/>
		);
	}
	return <p role="alert">暂不支持此题型。</p>;
}

/** 一道题：左题干、右作答。换题时只淡入淡出加 8px 位移（减少动效时只淡入淡出）。 */
export function ForestQuestionCard({
	question,
	selectedAnswer,
	reduceMotion,
	promptRef,
	onUpdateAnswer,
	onImageReading,
}: ForestQuestionCardProps) {
	return (
		<motion.article
			key={question.question_id}
			className="forest-question-card"
			data-type={question.type}
			initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
			animate={reduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
			exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
			transition={motionTokens.fast}
		>
			<div className="forest-question-stem">
				{/* biome-ignore lint/a11y/useSemanticElements: 题干是 Markdown 块级内容，不能放进 <h2> */}
				<div
					className="forest-question-prompt"
					role="heading"
					aria-level={2}
					ref={promptRef}
					tabIndex={promptRef ? -1 : undefined}
				>
					<MarkdownRenderer
						content={stripRubric(question.prompt)}
						enableMath={true}
						enableSyntaxHighlight={true}
					/>
				</div>
				{question.type === "image_upload" && question.image_prompt && (
					<p className="stage-note forest-question-hint">
						{question.image_prompt}
					</p>
				)}
			</div>
			<div className="forest-question-answer">
				<ForestAnswerInput
					question={question}
					selectedAnswer={selectedAnswer}
					onUpdateAnswer={onUpdateAnswer}
					onImageReading={onImageReading}
				/>
			</div>
		</motion.article>
	);
}

type StepsProps = Pick<
	ForestQuestionPanelProps,
	"quiz" | "selectedQuestion" | "answeredIds" | "onSelectQuestion"
>;

/** 题号进度：每题一段短条（读屏名是题号），当前题拉长并铺珊瑚，已答的提亮。 */
function ForestQuestionSteps({
	quiz,
	selectedQuestion,
	answeredIds,
	onSelectQuestion,
}: StepsProps) {
	const current = quiz.questions.findIndex(
		(question) => question.question_id === selectedQuestion?.question_id,
	);
	const doneId = useId();
	return (
		<nav className="forest-steps" aria-label="题目列表">
			<span id={doneId} hidden>
				已答
			</span>
			{quiz.questions.map((question, index) => (
				<button
					key={question.question_id}
					type="button"
					className="forest-step"
					aria-current={index === current ? "step" : undefined}
					data-done={answeredIds.has(question.question_id) || undefined}
					aria-describedby={
						answeredIds.has(question.question_id) ? doneId : undefined
					}
					onClick={() => onSelectQuestion(question.question_id)}
				>
					<span className="sr-only">{index + 1}</span>
				</button>
			))}
			<span className="stage-note forest-steps-count" aria-hidden="true">
				<span className="forest-wide">第 </span>
				{current + 1} / {quiz.questions.length}
				<span className="forest-wide"> 题</span>
			</span>
		</nav>
	);
}

type SubmitProps = Pick<
	ForestQuestionPanelProps,
	| "unansweredCount"
	| "canSubmit"
	| "isSubmitting"
	| "submitProgress"
	| "submitFailureKey"
	| "onSubmit"
>;

function ForestSubmit({
	unansweredCount = 0,
	canSubmit,
	isSubmitting,
	submitProgress = null,
	submitFailureKey = 0,
	onSubmit,
}: SubmitProps) {
	return (
		<div
			className="forest-submit-anchor"
			{...anchorProps(FOREST_SUBMIT_ANCHOR)}
		>
			<SlideToSubmit
				label="提交测验"
				tone="ink"
				origin={FOREST_SUBMIT_ANCHOR}
				onSubmit={onSubmit}
				disabled={!canSubmit}
				disabledText={
					unansweredCount > 0
						? `还有 ${unansweredCount} 题未答`
						: "暂时不能提交"
				}
				busy={isSubmitting || Boolean(submitProgress)}
				busyText={submitProgress ?? "正在提交…"}
				failureKey={submitFailureKey}
			/>
		</div>
	);
}

/** 底栏：左边上一题和保存状态，右边下一题和滑动提交。 */
function ForestPaneFoot(props: ForestQuestionPanelProps) {
	const { quiz, selectedQuestion, saveStatus, onSelectQuestion } = props;
	const index = quiz.questions.findIndex(
		(question) => question.question_id === selectedQuestion?.question_id,
	);
	const previous = index > 0 ? quiz.questions[index - 1] : null;
	const next = quiz.questions[index + 1] ?? null;
	const foot = useRef<HTMLDivElement>(null);
	// 用“下一题”走到末题（或“上一题”到首题）时，被点的按钮会消失：焦点落到另一个方向的按钮上。
	const moveTo = (questionId: string) => {
		onSelectQuestion(questionId);
		requestAnimationFrame(() => {
			if (document.activeElement && document.activeElement !== document.body)
				return;
			foot.current?.querySelector<HTMLElement>("[data-step-button]")?.focus();
		});
	};
	return (
		<div className="forest-pane-foot" ref={foot}>
			<div className="forest-pane-foot-start">
				{previous && (
					<button
						type="button"
						className="forest-text-button"
						data-step-button=""
						onClick={() => moveTo(previous.question_id)}
					>
						上一题
					</button>
				)}
				{saveStatus}
			</div>
			<div className="forest-actions">
				{next && (
					<button
						type="button"
						className="forest-next-button"
						data-step-button=""
						onClick={() => moveTo(next.question_id)}
					>
						下一题
						<ArrowRight aria-hidden="true" />
					</button>
				)}
				<ForestSubmit {...props} />
			</div>
		</div>
	);
}

/** 题眉：第 2 题 · 单选 · 30 分。 */
function questionEyebrow(quiz: ForestQuiz, question: ForestQuizQuestion) {
	const index = quiz.questions.indexOf(question) + 1;
	return `第 ${index} 题 · ${QUESTION_TYPE_LABELS[question.type]} · ${question.points} 分`;
}

/**
 * 作答面：这一页唯一的深墨（文档 16 H3），随内容长高。
 * 顶上一行题眉与题号进度，中间左题干右作答，底栏上一题 / 保存状态 / 下一题 / 滑动提交。
 */
export function ForestQuestionPanel(props: ForestQuestionPanelProps) {
	const { quiz, selectedQuestion, reduceMotion, errorMessage, footer, locked } =
		props;
	const reveal = useVerb("reveal");
	return (
		<motion.div
			className="forest-question-panel brand-ink"
			data-travel-part="self"
			data-type={selectedQuestion?.type}
			initial={reveal.pose({ opacity: 0, y: 16 })}
			animate={{ opacity: 1, y: 0, transition: reveal.enter }}
		>
			<fieldset className="forest-answer-fieldset" disabled={locked}>
				<legend className="sr-only">作答</legend>
				<div className="forest-pane-top">
					<p className="stage-eyebrow">
						<em>
							{selectedQuestion ? questionEyebrow(quiz, selectedQuestion) : ""}
						</em>
					</p>
					<ForestQuestionSteps {...props} />
				</div>
				<AnimatePresence mode="wait">
					{selectedQuestion && (
						<ForestQuestionCard
							question={selectedQuestion}
							promptRef={props.promptRef}
							selectedAnswer={props.selectedAnswer}
							reduceMotion={reduceMotion}
							onUpdateAnswer={props.onUpdateAnswer}
							onImageReading={props.onImageReading}
						/>
					)}
				</AnimatePresence>
				<ForestPaneFoot {...props} />
			</fieldset>
			{errorMessage && (
				<p className="forest-inline-error" role="alert">
					{errorMessage}
				</p>
			)}
			{footer}
		</motion.div>
	);
}
