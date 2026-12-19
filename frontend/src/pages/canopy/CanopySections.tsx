import { motion } from "framer-motion";
import { GrowthTreeSVG } from "../../components/canopy/GrowthTreeSVG";
import { useCountUp, useVerb } from "../../lib/motion";
import { getStaggerDelay } from "../../styles/motion-tokens";
import type { CanopyMilestone } from "../../types/canopy";
import { milestoneState, STAGE_COUNT } from "./canopyLayout";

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
			<header className="card-header canopy-hero">
				<p className="canopy-kicker">
					第 {growthStage} / {STAGE_COUNT} 阶 · {stageLabel}
				</p>
				<h1>你的成长</h1>
			</header>
			<GrowthRings
				rings={[
					{
						key: "stage",
						label: "成长阶段",
						value: growthStage / STAGE_COUNT,
						text: `${growthStage} / ${STAGE_COUNT}`,
					},
					{
						key: "rate",
						label: "点亮率",
						value: activeRate / 100,
						text: `${activeRate}%`,
					},
					{
						key: "score",
						label: "平均分",
						value: quizAttempts > 0 ? avgScore / 100 : 0,
						text: quizAttempts > 0 ? `${avgScore}` : "—",
					},
				]}
			/>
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
				<div data-ring="score">
					<dt>章节平均分</dt>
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

/**
 * 成长环（借鉴 Apple 健身的活动圆环）：阶段、点亮率、平均分三道同心环，
 * 颜色和下面三项数字前的圆点一一对应。纯展示，数字本身在 dl 里给读屏。
 */
function GrowthRings({
	rings,
}: {
	rings: { key: string; label: string; value: number; text: string }[];
}) {
	return (
		<div className="growth-rings-block">
			<svg className="growth-rings" viewBox="0 0 120 120" aria-hidden="true">
				{rings.map((ring, index) => {
					const r = 52 - index * 13;
					const v = Math.max(0, Math.min(1, ring.value));
					return (
						<g key={ring.key} data-ring={ring.key}>
							<circle className="growth-ring-track" cx="60" cy="60" r={r} />
							<circle
								className="growth-ring-fill"
								cx="60"
								cy="60"
								r={r}
								pathLength={100}
								strokeDasharray={`${v * 100} 100`}
							/>
						</g>
					);
				})}
			</svg>
			<ul className="growth-rings-legend" aria-hidden="true">
				{rings.map((ring) => (
					<li key={ring.key} data-ring={ring.key}>
						<span>{ring.label}</span>
						<strong>{ring.text}</strong>
					</li>
				))}
			</ul>
		</div>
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
							animate={{ opacity: 1, y: 0 }}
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
