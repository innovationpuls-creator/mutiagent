import { AnimatePresence, motion } from "framer-motion";
import { MarkdownRenderer } from "../../components/markdown/MarkdownRenderer";
import { Button } from "../../components/ui/Button";
import { SlideToSubmit } from "../../components/ui/SlideToSubmit";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { FOREST_SUBMIT_ANCHOR } from "../../lib/ai-action";
import { anchorProps } from "../../lib/presence";
import { motionTokens } from "../../styles/motion-tokens";
import type {
	ForestAttempt,
	ForestQuiz,
	ForestQuizQuestion,
	ForestQuizSession,
} from "../../types/forest";
import { ForestChoiceList } from "./ForestChoiceList";
import { ForestCodeAnswer } from "./ForestCodeAnswer";
import { ForestImageAnswer } from "./ForestImageAnswer";
import { getResultHeadline } from "./forestAnswers";

export interface ForestQuestionPanelProps {
	session: ForestQuizSession;
	quiz: ForestQuiz | null;
	attempt: ForestAttempt | null;
	selectedQuestion: ForestQuizQuestion | null;
	selectedAnswer: unknown;
	canSubmit: boolean;
	unansweredCount?: number;
	isSubmitting: boolean;
	/** 提交中当前步骤的文字，显示在滑块轨道上。 */
	submitProgress?: string | null;
	/** 每次提交失败加一：滑块回位并轻摇。 */
	submitFailureKey?: number;
	isGenerating: boolean;
	errorMessage: string | null;
	reduceMotion: boolean;
	onSelectQuestion(questionId: string): void;
	onUpdateAnswer(questionId: string, value: unknown): void;
	onImageReading?(reading: boolean): void;
	onGenerateQuiz(): void;
	onSubmit(): void;
}

export interface ForestQuestionCardProps {
	question: ForestQuizQuestion;
	selectedAnswer: unknown;
	reduceMotion: boolean;
	onUpdateAnswer(questionId: string, value: unknown): void;
	onImageReading?(reading: boolean): void;
}

const QUESTION_TYPE_LABELS: Record<ForestQuizQuestion["type"], string> = {
	single_choice: "单选题",
	code: "代码题",
	image_upload: "图片题",
};

/** 题干末尾的“评分要点”是给批改用的，不应展示给作答的学生。 */
function stripRubric(prompt: string): string {
	const match = prompt.match(
		/\n?\s*[（(【[]?\s*(评分要点|评分标准|评分细则)\s*[:：）)】\]]/,
	);
	return (
		match?.index === undefined ? prompt : prompt.slice(0, match.index)
	).trim();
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
	return <ForestCodeAnswer {...answerProps} />;
}

export function ForestQuestionCard({
	question,
	selectedAnswer,
	reduceMotion,
	onUpdateAnswer,
	onImageReading,
}: ForestQuestionCardProps) {
	return (
		<motion.article
			key={question.question_id}
			className="forest-question-card"
			initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
			animate={reduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
			exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
			transition={motionTokens.fast}
		>
			<div className="forest-question-meta">
				<StatusBadge variant="pill" tone="neutral" showDot={false}>
					{QUESTION_TYPE_LABELS[question.type]}
				</StatusBadge>
				<StatusBadge variant="pill" tone="accent" showDot={false}>
					{question.points} 分
				</StatusBadge>
			</div>
			{/* biome-ignore lint/a11y/useSemanticElements: 题干是 Markdown 块级内容，不能放进 <h2> */}
			<div className="forest-question-prompt" role="heading" aria-level={2}>
				<MarkdownRenderer
					content={stripRubric(question.prompt)}
					enableMath={true}
					enableSyntaxHighlight={true}
				/>
			</div>

			<ForestAnswerInput
				question={question}
				selectedAnswer={selectedAnswer}
				onUpdateAnswer={onUpdateAnswer}
				onImageReading={onImageReading}
			/>
		</motion.article>
	);
}

/** 判题给出的逐题批改：哑光纸面上的可折叠段落，正文按 Markdown 渲染（不再把原文塞进窄栏）。 */
function GradingSummary({ attempt }: { attempt: ForestAttempt | null }) {
	const summary = attempt?.grading_result.summary;
	if (typeof summary !== "string" || !summary.trim()) return null;
	return (
		<details className="forest-grading">
			<summary>逐题批改</summary>
			<div className="forest-grading-body">
				<MarkdownRenderer content={summary} />
			</div>
		</details>
	);
}

type ForestSubmitActionsProps = Pick<
	ForestQuestionPanelProps,
	| "attempt"
	| "unansweredCount"
	| "canSubmit"
	| "isSubmitting"
	| "submitProgress"
	| "submitFailureKey"
	| "onSubmit"
>;

function ForestSubmitActions({
	attempt,
	unansweredCount = 0,
	canSubmit,
	isSubmitting,
	submitProgress = null,
	submitFailureKey = 0,
	onSubmit,
}: ForestSubmitActionsProps) {
	return (
		<div className="forest-actions">
			{/* 未答完时只在滑块里说一次“还有 N 题未作答”，这里不再重复 */}
			{(attempt || unansweredCount === 0) && (
				<p>{getResultHeadline(attempt)}</p>
			)}
			<div
				className="forest-submit-anchor"
				{...anchorProps(FOREST_SUBMIT_ANCHOR)}
			>
				<SlideToSubmit
					label="提交测验"
					origin={FOREST_SUBMIT_ANCHOR}
					onSubmit={onSubmit}
					disabled={!canSubmit}
					disabledText={
						unansweredCount > 0
							? `还有 ${unansweredCount} 题未作答`
							: "暂时不能提交"
					}
					busy={isSubmitting || Boolean(submitProgress)}
					busyText={submitProgress ?? "正在提交…"}
					failureKey={submitFailureKey}
				/>
			</div>
		</div>
	);
}

function ForestQuestionTabs({
	quiz,
	selectedQuestion,
	onSelectQuestion,
}: Pick<ForestQuestionPanelProps, "selectedQuestion" | "onSelectQuestion"> & {
	quiz: ForestQuiz;
}) {
	return (
		<nav className="forest-question-tabs" aria-label="题目列表">
			{quiz.questions.map((question, index) => (
				<button
					key={question.question_id}
					type="button"
					className={
						question.question_id === selectedQuestion?.question_id
							? "is-active"
							: ""
					}
					onClick={() => onSelectQuestion(question.question_id)}
				>
					{index + 1}
				</button>
			))}
		</nav>
	);
}

function ForestEmptyQuiz({
	isGenerating,
	onGenerateQuiz,
}: Pick<ForestQuestionPanelProps, "isGenerating" | "onGenerateQuiz">) {
	return (
		<div className="forest-empty-quiz">
			<h2>这一章还没有题目</h2>
			<p>生成后即可开始作答，AI 助教会结合当前题目为你讲解。</p>
			<Button onClick={onGenerateQuiz} disabled={isGenerating}>
				{isGenerating ? "生成中" : "生成测验"}
			</Button>
			{isGenerating && (
				<p role="status">
					AI 正在根据本章内容出题，通常需要半分钟到一分钟，请先不要离开本页。
				</p>
			)}
		</div>
	);
}

function ForestQuizQuestions(
	props: ForestQuestionPanelProps & { quiz: ForestQuiz },
) {
	const {
		quiz,
		selectedQuestion,
		onSelectQuestion,
		selectedAnswer,
		reduceMotion,
		onUpdateAnswer,
		onImageReading,
		attempt,
	} = props;
	return (
		<>
			<ForestQuestionTabs
				quiz={quiz}
				selectedQuestion={selectedQuestion}
				onSelectQuestion={onSelectQuestion}
			/>
			<AnimatePresence mode="wait">
				{selectedQuestion && (
					<ForestQuestionCard
						question={selectedQuestion}
						selectedAnswer={selectedAnswer}
						reduceMotion={reduceMotion}
						onUpdateAnswer={onUpdateAnswer}
						onImageReading={onImageReading}
					/>
				)}
			</AnimatePresence>

			<ForestSubmitActions {...props} />
			<GradingSummary attempt={attempt} />
		</>
	);
}

export function ForestQuestionPanel(props: ForestQuestionPanelProps) {
	const {
		session,
		quiz,
		reduceMotion,
		errorMessage,
		isGenerating,
		onGenerateQuiz,
	} = props;
	return (
		<motion.div
			className="forest-question-panel"
			initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 16 }}
			animate={reduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
			transition={motionTokens.editorial}
		>
			<header className="forest-panel-header">
				<span>章节测验</span>
				<h1>{session.chapter.title}</h1>
				<p>{session.course.course_or_chapter_theme}</p>
			</header>

			{quiz ? (
				<ForestQuizQuestions {...props} quiz={quiz} />
			) : (
				<ForestEmptyQuiz
					isGenerating={isGenerating}
					onGenerateQuiz={onGenerateQuiz}
				/>
			)}

			{errorMessage && (
				<p className="forest-inline-error" role="alert">
					{errorMessage}
				</p>
			)}
		</motion.div>
	);
}
