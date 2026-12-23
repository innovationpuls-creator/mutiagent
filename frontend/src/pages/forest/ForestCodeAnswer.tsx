import { useId } from "react";
import type { ForestQuizQuestion } from "../../types/forest";

interface ForestCodeAnswerProps {
	question: ForestQuizQuestion;
	selectedAnswer: unknown;
	onUpdateAnswer(questionId: string, value: unknown): void;
}

/** 编辑区至少这么多行，写长了随内容长高（不出纵向滚动条，行号才能和代码对齐）。 */
const MIN_ROWS = 8;

/**
 * 代码题：深墨上一段等宽编辑区，上下两条分隔线框出，左边一列行号（按换行数算）。
 * 没有运行器，所以不放“运行样例”；不做实时高亮，作答框就是 textarea。
 */
export function ForestCodeAnswer({
	question,
	selectedAnswer,
	onUpdateAnswer,
}: ForestCodeAnswerProps) {
	const id = useId();
	const value = typeof selectedAnswer === "string" ? selectedAnswer : "";
	const lines = Math.max(value.split("\n").length, 1);
	// 多留一行：出现横向滚动条时最后一行也不会被挤出可视区（行号槽不跟随纵向滚动）。
	const rows = Math.max(lines + 1, MIN_ROWS);
	return (
		<div className="forest-code">
			<label className="stage-note forest-code-bar" htmlFor={id}>
				代码答案
			</label>
			<div className="forest-code-editor">
				<ol className="forest-code-gutter" aria-hidden="true">
					{Array.from({ length: lines }, (_, index) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: 行号本身就是序号
						<li key={index}>{index + 1}</li>
					))}
				</ol>
				<textarea
					id={id}
					className="forest-answer-box forest-code-input"
					value={value}
					rows={rows}
					wrap="off"
					spellCheck={false}
					autoCapitalize="off"
					autoCorrect="off"
					onChange={(event) =>
						onUpdateAnswer(question.question_id, event.target.value)
					}
					placeholder={question.starter_code}
				/>
			</div>
		</div>
	);
}
