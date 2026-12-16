import { motion } from "framer-motion";
import { GrowthTreeSVG } from "../../components/canopy/GrowthTreeSVG";
import { useCountUp, useVerb } from "../../lib/motion";
import { getStaggerDelay } from "../../styles/motion-tokens";
import type { CanopyMilestone } from "../../types/canopy";
import { milestoneState } from "./canopyLayout";

/** 成长树与三项统计。 */
export function CanopyStats({
	stageLabel,
	activeRate,
	growthStage,
	loading,
	seenStage,
	completedCount,
	avgScore,
	quizAttempts,
}: {
	stageLabel: string;
	activeRate: number;
	growthStage: number;
	loading: boolean;
	seenStage: number | undefined;
	completedCount: number;
	avgScore: number;
	quizAttempts: number;
}) {
	return (
		<section className="stats-section" aria-label="成森统计指标">
			<header className="card-header">
				<h3>成长树</h3>
				<p>
					{stageLabel} · 点亮率 <Count value={activeRate} />%
				</p>
			</header>
			<div className="growth-tree-panel">
				<GrowthTreeSVG
					key={loading ? "loading" : "ready"}
					stage={growthStage}
					grownFrom={loading ? undefined : seenStage}
				/>
			</div>
			<dl className="canopy-facts">
				<div>
					<dt>已通过章节</dt>
					<dd>
						<Count value={completedCount} />
					</dd>
				</div>
				<div>
					<dt>通过章节平均分</dt>
					<dd>
						{quizAttempts > 0 ? (
							<>
								<Count value={avgScore} />分
							</>
						) : (
							"—"
						)}
					</dd>
				</div>
				<div>
					<dt>测验作答</dt>
					<dd>
						<Count value={quizAttempts} />次
					</dd>
				</div>
			</dl>
		</section>
	);
}

/** 统计数字从 0 数到当前值；读屏读的是最终值，不跟着逐个数。 */
function Count({ value }: { value: number }) {
	const shown = useCountUp(value);
	return (
		<span className="motion-count">
			<span className="sr-only">{value}</span>
			<span aria-hidden="true">{shown}</span>
		</span>
	);
}

/** 成长里程：依次显现。 */
export function MilestoneTimeline({
	milestones,
}: {
	milestones: CanopyMilestone[];
}) {
	const reveal = useVerb("reveal");
	return (
		<section
			className="timeline-card"
			data-travel-part=""
			aria-label="成长里程"
		>
			<header className="card-header">
				<h3>成长里程</h3>
			</header>
			<div className="milestones-list">
				{milestones.map((milestone, index) => {
					const state = milestoneState(milestones, index);
					return (
						<motion.div
							key={milestone.title}
							className={`milestone-item milestone-${state}`}
							initial={reveal.pose({ opacity: 0, y: 8 })}
							animate={reveal.pose({ opacity: 1, y: 0 })}
							transition={{
								...reveal.enter,
								delay: getStaggerDelay(index, 0.045, 0.22),
							}}
						>
							<span className="milestone-dot" aria-hidden="true" />
							<span className="date">{milestone.date}</span>
							<div className="details">
								<strong>{milestone.title}</strong>
								<p>{milestone.desc}</p>
							</div>
						</motion.div>
					);
				})}
			</div>
		</section>
	);
}
