import { Check } from "lucide-react";
import type { ForestQuizQuestion } from "../../types/forest";

interface ForestChoiceListProps {
	question: ForestQuizQuestion;
	selectedAnswer: unknown;
	onUpdateAnswer(questionId: string, value: unknown): void;
}

const LETTERS = "ABCDEFGH";

/** 选项字母：option_id 本身是单个字母时用它，否则按顺序编 A、B、C…。 */
function optionKey(optionId: string, index: number): string {
	return /^[A-Z]$/i.test(optionId)
		? optionId.toUpperCase()
		: (LETTERS[index] ?? String(index + 1));
}

/**
 * 单选：整行是一个可点区域（label 包 radio，读屏名就是选项原文），行间一条分隔线，
 * 只有选中的那一行铺珊瑚。字母用 CSS 生成，不进 label 文本。
 */
export function ForestChoiceList({
	question,
	selectedAnswer,
	onUpdateAnswer,
}: ForestChoiceListProps) {
	return (
		<div className="forest-options" role="radiogroup" aria-label="选择答案">
			{question.options.map((option, index) => {
				const checked = selectedAnswer === option.option_id;
				return (
					<label
						key={option.option_id}
						className="forest-option"
						data-checked={checked || undefined}
					>
						<input
							type="radio"
							className="forest-option-input"
							name={question.question_id}
							value={option.option_id}
							checked={checked}
							onChange={() =>
								onUpdateAnswer(question.question_id, option.option_id)
							}
						/>
						<span
							className="forest-option-key"
							data-key={optionKey(option.option_id, index)}
							aria-hidden="true"
						/>
						<span className="forest-option-text">{option.text}</span>
						<Check className="forest-option-mark" aria-hidden="true" />
					</label>
				);
			})}
		</div>
	);
}
