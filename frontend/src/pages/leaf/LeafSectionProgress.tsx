import {
	LEAF_STEPS,
	leafUnitId,
	type UnitState,
	useActionUnit,
} from "../../lib/ai-action";
import { leafStepLabel } from "./useLeafGeneration";

const RADIUS = 7;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
/** 四段之间留一点缝，读得出是“四步”。 */
const GAP = 1.6;
const SEGMENT = CIRCUMFERENCE / LEAF_STEPS.length - GAP;

const STATE_LABEL: Record<UnitState, string> = {
	seed: "未开始",
	growing: "生成中",
	ready: "完成",
	failed: "未完成",
	skipped: "已跳过",
};

function Segment({
	actionKey,
	sectionId,
	index,
}: {
	actionKey: string;
	sectionId: string;
	index: number;
}) {
	const step = LEAF_STEPS[index] ?? "markdown";
	const unit = useActionUnit(actionKey, leafUnitId(sectionId, step));
	const state = unit?.state ?? "seed";
	return (
		<circle
			className="leaf-progress-segment"
			data-state={state}
			r={RADIUS}
			cx="9"
			cy="9"
			strokeDasharray={`${SEGMENT} ${CIRCUMFERENCE - SEGMENT}`}
			strokeDashoffset={-(index * (SEGMENT + GAP))}
		>
			<title>{`${leafStepLabel(step)}：${STATE_LABEL[state]}`}</title>
		</circle>
	);
}

/**
 * 导航上的四段进度环：每段只订阅自己的单元，别的小节变化时不重渲染（RT-8）。
 * 只改透明度与颜色类名，不动几何（MQ-1）。
 */
export function LeafSectionProgress({
	actionKey,
	sectionId,
}: {
	actionKey: string;
	sectionId: string;
}) {
	return (
		<svg className="leaf-progress-ring" viewBox="0 0 18 18" aria-hidden="true">
			{LEAF_STEPS.map((step, index) => (
				<Segment
					key={step}
					actionKey={actionKey}
					sectionId={sectionId}
					index={index}
				/>
			))}
		</svg>
	);
}
