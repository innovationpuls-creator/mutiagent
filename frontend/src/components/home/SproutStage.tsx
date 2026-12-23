import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { updateStudentGrade } from "../../api/studentState";
import { useAiWidget } from "../../contexts/AiWidgetContext";
import { useAuth } from "../../contexts/AuthContext";
import { originProps } from "../../lib/motion";
import { buildLearningPathGenerationDraft } from "../../onboarding/learningPathFlow";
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
	run: (action: SproutAction) => void;
	busy: boolean;
}

/** 执行舞台上的操作：跳转、打开对话，或先更新年级再开始规划下一学年。 */
function useStageAction(onOutline: () => void) {
	const navigate = useNavigate();
	const { token } = useAuth();
	const { setWidgetState, openWithMessage, openSession } = useAiWidget();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const startNextYear = async (grade: string) => {
		if (!token || busy) return;
		setBusy(true);
		setError(null);
		try {
			await updateStudentGrade(token, grade);
			openWithMessage(buildLearningPathGenerationDraft(grade));
		} catch (err) {
			setError(err instanceof Error ? err.message : "年级更新失败，请稍后重试");
		} finally {
			setBusy(false);
		}
	};
	const run = (action: SproutAction) => {
		if (action.kind === "link") navigate(action.to);
		else if (action.kind === "open-ai") setWidgetState("EXPANDED");
		else if (action.kind === "start-path") openWithMessage(action.message);
		else if (action.kind === "resume-draft") openSession(action.sessionId);
		else if (action.kind === "next-year") void startNextYear(action.grade);
		else onOutline();
	};
	return { run, busy, error };
}

/** 主按钮：舞台唯一的实心按钮，下一页从它这里展开。 */
function PrimaryAction({ action, run, busy }: ActionProps) {
	return (
		<Button
			variant="primary"
			className="sprout-primary"
			loading={busy}
			onClick={() => run(action)}
		>
			<span className="sprout-primary-label">
				{action.label}
				<ArrowRight size={18} aria-hidden="true" />
			</span>
		</Button>
	);
}

/** 次要操作：一行文字链接；“查看完整大纲”是课程大纲浮层的起点。 */
function SecondaryAction({ action, run, busy }: ActionProps) {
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
			disabled={busy}
			onClick={() => run(action)}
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
	const { run, busy, error } = useStageAction(onOutline);
	return (
		<div className="sprout-stage" data-travel-part="">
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
				<PrimaryAction action={stage.primary} run={run} busy={busy} />
			</div>
			{error && (
				<p className="sprout-error" role="alert">
					{error}
				</p>
			)}
			{stage.secondary && (
				<p className="sprout-more">
					<SecondaryAction action={stage.secondary} run={run} busy={busy} />
				</p>
			)}
			{stage.path && <SproutPath nodes={stage.path} />}
		</div>
	);
}
