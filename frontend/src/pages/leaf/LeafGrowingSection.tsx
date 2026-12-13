import {
	AlertCircle,
	Check,
	Clapperboard,
	FileText,
	Layers,
	MinusCircle,
	Shapes,
} from "lucide-react";
import type { ReactNode } from "react";
import {
	LEAF_STEPS,
	type LeafStep,
	leafUnitId,
	type Unit,
	useActionUnit,
} from "../../lib/ai-action";
import { Grow } from "../../lib/motion";
import { leafStepLabel } from "./useLeafGeneration";

const STEP_ICON: Record<LeafStep, ReactNode> = {
	markdown: <FileText aria-hidden="true" />,
	video: <Clapperboard aria-hidden="true" />,
	animation: <Shapes aria-hidden="true" />,
	compose: <Layers aria-hidden="true" />,
};

const STEP_WORKING: Record<LeafStep, string> = {
	markdown: "正在写这一节的讲解",
	video: "正在找合适的教学视频",
	animation: "正在做交互动画",
	compose: "正在把文字、视频和动画排进页面",
};

function stepText(
	unit: Unit | undefined,
	step: LeafStep,
	paused: boolean,
): string {
	const state = unit?.state ?? "seed";
	if (state === "growing") return STEP_WORKING[step];
	if (state === "ready") return "完成";
	if (unit?.reason) return unit.reason;
	if (state === "failed") return "这一步没有完成，可以重试。";
	return paused ? "等待继续" : "排队中";
}

function StepRow({
	actionKey,
	sectionId,
	step,
	paused,
}: {
	actionKey: string;
	sectionId: string;
	step: LeafStep;
	paused: boolean;
}) {
	const unit = useActionUnit(actionKey, leafUnitId(sectionId, step));
	const state = unit?.state ?? "seed";
	const mark =
		state === "ready" ? (
			<Check aria-hidden="true" />
		) : state === "failed" ? (
			<AlertCircle aria-hidden="true" />
		) : state === "skipped" ? (
			<MinusCircle aria-hidden="true" />
		) : null;
	return (
		<li className="leaf-grow-step" data-state={state}>
			<span className="leaf-grow-step-icon">{STEP_ICON[step]}</span>
			<span className="leaf-grow-step-label">{leafStepLabel(step)}</span>
			<span className="leaf-grow-step-text" title={unit?.reason ?? undefined}>
				{stepText(unit, step, paused)}
			</span>
			<span className="leaf-grow-step-mark">{mark}</span>
		</li>
	);
}

interface LeafGrowingSectionProps {
	actionKey: string;
	sectionId: string;
	paused: boolean;
}

/** 一节内容在原位“长出来”的过程：四个阶段各占一行（docs/ui-design/12 §11）。 */
export function LeafGrowingSection({
	actionKey,
	sectionId,
	paused,
}: LeafGrowingSectionProps) {
	return (
		<Grow className="leaf-grow">
			<p className="leaf-grow-title">
				{paused ? "这一节已暂停，已完成的部分都保存好了" : "AI 正在生成这一节"}
			</p>
			<ol className="leaf-grow-steps" aria-label="生成步骤">
				{LEAF_STEPS.map((step) => (
					<StepRow
						key={step}
						actionKey={actionKey}
						sectionId={sectionId}
						step={step}
						paused={paused}
					/>
				))}
			</ol>
		</Grow>
	);
}
