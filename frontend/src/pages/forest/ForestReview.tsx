import { MarkdownRenderer } from "../../components/markdown/MarkdownRenderer";
import type { ForestAttempt } from "../../types/forest";
import { getResultHeadline } from "./forestAnswers";
import { gradingSummary } from "./forestResult";

/**
 * 复盘行：已有作答时（刚交卷关掉结果，或重新进入已做过的章节），作答面底部一行结论，
 * 下面是可展开的完整批改（Markdown）。没有作答时不出现。
 */
export function ForestReviewLine({
	attempt,
}: {
	attempt: ForestAttempt | null;
}) {
	if (!attempt) return null;
	const summary = gradingSummary(attempt.grading_result);
	return (
		<div className="forest-review" data-passed={attempt.passed}>
			<p className="forest-review-headline">{getResultHeadline(attempt)}</p>
			{summary && (
				<details className="forest-grading">
					<summary>查看完整批改</summary>
					<div className="forest-grading-body">
						<MarkdownRenderer content={summary} />
					</div>
				</details>
			)}
		</div>
	);
}
