import { ArrowRight } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useAiWidget } from "../../contexts/AiWidgetContext";
import { originProps } from "../../lib/motion";
import { PageAiMascot } from "../brand/PageAiMascot";
import { Button } from "../ui/Button";
import { SproutPath } from "./SproutPath";
import type { SproutAction, SproutStage as Stage } from "./sproutStageModel";
import { TODAY_CARD_ORIGIN } from "./TodayLearningDetailOverlay";

/** 共享元素转场的键：课程名从这里飞到叶茂的标题。 */
function travelKey(courseId: string | null): string | undefined {
	return courseId ? `course:${courseId}` : undefined;
}

function Eyebrow({ stage }: { stage: Stage }) {
	const { lead, course, tail } = stage.eyebrow;
	return (
		<p className="stage-eyebrow sprout-eyebrow">
			{lead}
			{course && (
				<>
					<span aria-hidden="true"> · </span>
					<em data-travel-key={travelKey(stage.courseId)}>{course}</em>
				</>
			)}
			{tail && (
				<>
					<span aria-hidden="true"> · </span>
					{tail}
				</>
			)}
		</p>
	);
}

interface ActionProps {
	action: SproutAction;
	onOutline: () => void;
}

/** 主按钮：舞台唯一的实心按钮，按下时从整块舞台长成下一页。 */
function PrimaryAction({ action, onOutline }: ActionProps) {
	const navigate = useNavigate();
	const { setWidgetState } = useAiWidget();
	const onClick = () => {
		if (action.kind === "link") navigate(action.to);
		else if (action.kind === "open-ai") setWidgetState("EXPANDED");
		else onOutline();
	};
	return (
		<Button
			variant="primary"
			className="sprout-primary"
			data-nav-from=".sprout-stage"
			onClick={onClick}
		>
			<span className="sprout-primary-label">
				{action.label}
				<ArrowRight size={18} aria-hidden="true" />
			</span>
		</Button>
	);
}

/** 次要操作：一行文字链接；“查看完整大纲”是课程大纲浮层的起点。 */
function SecondaryAction({ action, onOutline }: ActionProps) {
	if (action.kind === "link")
		return (
			<Link className="sprout-more-link" to={action.to}>
				{action.label}
			</Link>
		);
	return (
		<button
			type="button"
			className="sprout-more-link"
			onClick={onOutline}
			{...(action.kind === "outline" ? originProps(TODAY_CARD_ORIGIN) : {})}
		>
			{action.label}
		</button>
	);
}

/**
 * 萌芽首屏舞台：角色（AI 入口）→ 眉题 → 96px 大句“现在做什么” → 一行原因 → 主按钮 → 次要链接 → 三节点路径。
 * 每个状态都是这一套版式，只换字和目标（sproutStageModel）。
 */
export function SproutStage({
	stage,
	onOutline,
}: {
	stage: Stage;
	onOutline: () => void;
}) {
	return (
		<div
			className="sprout-stage"
			data-travel-part=""
			data-travel-card={travelKey(stage.courseId)}
		>
			<PageAiMascot
				size="stage"
				look="down"
				mode={stage.mood}
				label="打开 AI 学习助手"
				className="sprout-mascot"
			/>
			<Eyebrow stage={stage} />
			<h1 className="stage-say sprout-say">{stage.say}</h1>
			<p className="stage-lead sprout-lead">{stage.lead}</p>
			<div className="sprout-acts">
				<PrimaryAction action={stage.primary} onOutline={onOutline} />
			</div>
			{stage.secondary && (
				<p className="sprout-more">
					<SecondaryAction action={stage.secondary} onOutline={onOutline} />
				</p>
			)}
			{stage.path && <SproutPath nodes={stage.path} />}
		</div>
	);
}
