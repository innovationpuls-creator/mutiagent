import type { ForestQuizQuestion } from "../../types/forest";

interface ForestCodeAnswerProps {
	question: ForestQuizQuestion;
	selectedAnswer: unknown;
	onUpdateAnswer(questionId: string, value: unknown): void;
}

export function ForestCodeAnswer({
	question,
	selectedAnswer,
	onUpdateAnswer,
}: ForestCodeAnswerProps) {
	return (
		<textarea
			className="forest-answer-box"
			aria-label="代码答案"
			value={typeof selectedAnswer === "string" ? selectedAnswer : ""}
			onChange={(event) =>
				onUpdateAnswer(question.question_id, event.target.value)
			}
			placeholder={
				question.type === "code" ? question.starter_code : question.image_prompt
			}
		/>
	);
}
