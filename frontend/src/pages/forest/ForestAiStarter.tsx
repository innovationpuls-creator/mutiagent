import type {
	ForestAttempt,
	ForestQuiz,
	ForestQuizQuestion,
} from "../../types/forest";

import { QUESTION_TYPE_LABELS } from "./forestAnswers";

interface Suggestion {
	label: string;
	prompt: string;
}

/** 作答中：助教只给思路（网关在未提交时按苏格拉底式引导，不给答案）。 */
function answeringSuggestions(type: ForestQuizQuestion["type"]): Suggestion[] {
	const first: Suggestion = {
		label: "这道题在考什么？",
		prompt:
			"这道题在考本章的哪个知识点？请只说考点和思考方向，不要告诉我答案。",
	};
	const hint: Suggestion = {
		label: "给我一个提示",
		prompt: "我卡住了，请给我下一步的提示，不要直接给答案。",
	};
	if (type === "code") {
		return [
			first,
			hint,
			{
				label: "我的代码思路对吗？",
				prompt:
					"请看看我现在的代码思路有没有方向性错误，只指出问题所在，不要替我写出完整代码。",
			},
		];
	}
	if (type === "image_upload") {
		return [
			first,
			{
				label: "要画出哪些要点？",
				prompt:
					"这道题的图里应该包含哪些关键要素？请只列要点，不要给出完整答案。",
			},
			hint,
		];
	}
	if (type === "short_answer") {
		return [
			first,
			hint,
			{
				label: "我的论述还缺什么？",
				prompt: "请指出我当前答案还需要说明的一个要点，不要替我写答案。",
			},
		];
	}
	return [
		first,
		hint,
		{
			label: "帮我排除一个选项",
			prompt:
				"请提示我哪个方向的选项可以先排除，并说明依据，但不要告诉我正确选项。",
		},
	];
}

/** 已判分：可以完整讲解。 */
function reviewSuggestions(lostPoints: boolean): Suggestion[] {
	return [
		{
			label: "讲讲这道题",
			prompt: "请结合当前题目、我的答案与判题结果，给出简洁解析。",
		},
		...(lostPoints
			? [
					{
						label: "我错在哪里？",
						prompt:
							"请对照判题结果，指出我这道题具体错在哪一步，以及该怎么改。",
					},
				]
			: []),
		{
			label: "再出一道类似的",
			prompt: "请按同一个知识点再出一道类似的练习题，先不要给答案。",
		},
	];
}

function lostPointsOn(
	attempt: ForestAttempt,
	question: ForestQuizQuestion,
): boolean {
	const results = attempt.grading_result.question_results;
	if (!Array.isArray(results)) return false;
	const result = results.find(
		(item) =>
			item !== null &&
			typeof item === "object" &&
			(item as { question_id?: unknown }).question_id === question.question_id,
	) as { score?: unknown } | undefined;
	return typeof result?.score === "number" && result.score < question.points;
}

export function ForestAiStarter({
	quiz,
	attempt,
	question,
	disabled,
	onAsk,
}: {
	quiz: ForestQuiz;
	attempt: ForestAttempt | null;
	question: ForestQuizQuestion | null;
	disabled: boolean;
	onAsk(prompt: string): void;
}) {
	const index = question
		? quiz.questions.findIndex(
				(item) => item.question_id === question.question_id,
			)
		: -1;
	const reviewing = attempt !== null;
	const suggestions = question
		? reviewing
			? reviewSuggestions(lostPointsOn(attempt, question))
			: answeringSuggestions(question.type)
		: [];

	return (
		<section className="forest-ai-starter" aria-label="可以问助教的问题">
			{question && index >= 0 ? (
				<p className="forest-ai-starter-context">
					<span className="forest-ai-starter-index">第 {index + 1} 题</span>
					<span>{QUESTION_TYPE_LABELS[question.type]}题</span>
					<span>{question.points} 分</span>
				</p>
			) : null}
			<p
				className="forest-ai-starter-mode"
				data-mode={reviewing ? "review" : "answering"}
			>
				{reviewing
					? "已判分：可以问完整解析和错因。"
					: "作答中：助教只给思路和提示，不会直接告诉你答案。"}
			</p>
			<ul className="forest-ai-starter-list">
				{suggestions.map((item) => (
					<li key={item.label}>
						<button
							type="button"
							className="forest-ai-starter-chip"
							disabled={disabled}
							onClick={() => onAsk(item.prompt)}
						>
							{item.label}
						</button>
					</li>
				))}
			</ul>
		</section>
	);
}
