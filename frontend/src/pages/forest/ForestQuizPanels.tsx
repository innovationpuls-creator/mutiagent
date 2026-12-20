import { Link } from "react-router-dom";
import { Button } from "../../components/ui/Button";
import {
	FeedbackState,
	type FeedbackStateVariant,
} from "../../components/ui/FeedbackState";

export type { ForestAiPanelProps } from "./ForestAiEntry";
export { ForestAiPanel } from "./ForestAiEntry";
export type {
	ForestQuestionCardProps,
	ForestQuestionPanelProps,
} from "./ForestAnswerPane";
export { ForestQuestionCard, ForestQuestionPanel } from "./ForestAnswerPane";
export { readImageAnswer } from "./ForestImageAnswer";
export type {
	ForestAiStatus,
	ForestAnswerDraft,
	ForestMessage,
	ForestPageStatus,
} from "./forestAnswers";
export {
	buildAiContext,
	getAnswerValue,
	getResultHeadline,
	getResultText,
	getUploadedFileName,
	initAnswers,
	toAnswerRecord,
} from "./forestAnswers";

export interface EmptyForestStateProps {
	variant: FeedbackStateVariant;
	title: string;
	message: string;
	ariaLabel: string;
}

export function EmptyForestState({
	variant,
	title,
	message,
	ariaLabel,
}: EmptyForestStateProps) {
	return (
		<section className="forest-quiz-page" aria-label={ariaLabel}>
			<FeedbackState
				className="forest-empty-state"
				variant={variant}
				title={title}
				description={message}
				actions={
					<>
						<Link className="button button-secondary button-sm" to="/forest">
							返回章节列表
						</Link>
						<Button size="sm" onClick={() => window.location.reload()}>
							重新加载
						</Button>
					</>
				}
			/>
		</section>
	);
}
