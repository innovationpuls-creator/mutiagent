import { useEffect, useRef } from "react";
import { MarkdownRenderer } from "../../components/markdown/MarkdownRenderer";
import type { ForestAttempt, ForestQuiz } from "../../types/forest";
import { getResultHeadline } from "./forestAnswers";
import {
	gradingSummary,
	orderResults,
	parseQuestionResults,
} from "./forestResult";

export function matchingReviewQuiz(
	attempt: ForestAttempt | null | undefined,
	quiz: ForestQuiz | null | undefined,
): ForestQuiz | null {
	return attempt?.quiz_version &&
		quiz &&
		quiz.quiz_id === attempt.quiz_id &&
		quiz.quiz_version === attempt.quiz_version &&
		quiz.questions.length > 0
		? quiz
		: null;
}

export function reviewRows(attempt: ForestAttempt, questionIds: string[]) {
	const ids = new Set(questionIds);
	return orderResults(
		parseQuestionResults(attempt.grading_result).filter(({ questionId }) =>
			ids.has(questionId),
		),
		questionIds,
	);
}

export function ForestResultQuestions({
	rows,
}: {
	rows: ReturnType<typeof orderResults>;
}) {
	if (!rows.length) return null;
	return (
		<ol className="forest-result-questions">
			{rows.map((row) => (
				<li key={row.questionId}>
					<div className="forest-result-question-score">
						<span>第 {row.index} 题</span>
						<strong>
							{row.score} / {row.maxScore}
						</strong>
					</div>
					{row.score < row.maxScore && (
						<>
							<meter
								aria-label={`第 ${row.index} 题得分`}
								max={row.maxScore}
								value={row.score}
							/>
							{row.feedback && (
								<details>
									<summary>查看失分原因</summary>
									<MarkdownRenderer content={row.feedback} />
								</details>
							)}
						</>
					)}
				</li>
			))}
		</ol>
	);
}

/**
 * 复盘行：已有作答时（刚交卷关掉结果，或重新进入已做过的章节），作答面底部一行结论，
 * 下面是可展开的完整批改（Markdown）。没有作答时不出现。
 */
export function ForestReviewLine({
	attempt,
	questionIds,
	expanded,
	previous,
}: {
	attempt: ForestAttempt | null;
	questionIds: string[];
	expanded: boolean;
	previous: boolean;
}) {
	const reviewRef = useRef<HTMLDivElement>(null);
	const hasAttempt = attempt !== null;
	useEffect(() => {
		if (expanded && hasAttempt) reviewRef.current?.focus();
	}, [expanded, hasAttempt]);
	if (!attempt) return null;
	const summary = gradingSummary(attempt.grading_result);
	const rows = reviewRows(attempt, questionIds);
	const headline = getResultHeadline(attempt);
	return (
		<div
			className="forest-review"
			id="quiz-review"
			ref={reviewRef}
			tabIndex={-1}
			data-passed={attempt.passed}
		>
			<p className="forest-review-headline">
				{previous ? headline.replace("本次", "上次") : headline}
			</p>
			{(summary || rows.length > 0) && (
				<details className="forest-grading" open={expanded || undefined}>
					<summary>查看完整批改</summary>
					<div className="forest-grading-body">
						<ForestResultQuestions rows={rows} />
						{summary && <MarkdownRenderer content={summary} />}
					</div>
				</details>
			)}
		</div>
	);
}
