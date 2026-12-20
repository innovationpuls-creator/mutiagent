import type { ForestQuizQuestion } from "../../types/forest";

interface ForestChoiceListProps {
	question: ForestQuizQuestion;
	selectedAnswer: unknown;
	onUpdateAnswer(questionId: string, value: unknown): void;
}

export function ForestChoiceList({
	question,
	selectedAnswer,
	onUpdateAnswer,
}: ForestChoiceListProps) {
	return (
		<div className="forest-options" role="radiogroup" aria-label="选择答案">
			{question.options.map((option) => (
				<label key={option.option_id} className="forest-option">
					<input
						type="radio"
						name={question.question_id}
						value={option.option_id}
						checked={selectedAnswer === option.option_id}
						onChange={() =>
							onUpdateAnswer(question.question_id, option.option_id)
						}
					/>
					<span>{option.text}</span>
				</label>
			))}
		</div>
	);
}
