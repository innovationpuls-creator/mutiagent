import { motion } from "framer-motion";
import {
	Check,
	GitBranch,
	Leaf,
	type LucideIcon,
	Sprout,
	TreeDeciduous,
	Trees,
} from "lucide-react";
import { CoverArt } from "../../components/brand/CoverArt";
import { GrowthTreeSVG } from "../../components/canopy/GrowthTreeSVG";
import { ProgressRing } from "../../components/ui/ProgressRing";
import { StatFigures } from "../../components/ui/StatFigures";
import { useVerb } from "../../lib/motion";
import { getStaggerDelay } from "../../styles/motion-tokens";
import type { CanopyMilestone } from "../../types/canopy";
import { milestoneState, STAGE_COUNT } from "./canopyLayout";
import "./milestone-trail.css";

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
				<h1>你的成长</h1>
			</header>
			{/* 一个焦点：成长阶段的单道环，环心是这一阶的小树，下面写第几阶 */}
			<figure className="growth-badge">
				<ProgressRing
					className="growth-ring"
					stroke={3.7}
					rings={[{ key: "stage", value: growthStage / STAGE_COUNT }]}
				>
					<span className="growth-tree-panel">
						<GrowthTreeSVG
							key={loading ? "loading" : "ready"}
							stage={growthStage}
							grownFrom={loading ? undefined : seenStage}
						/>
					</span>
				</ProgressRing>
				<figcaption className="canopy-kicker">
					第 {growthStage} / {STAGE_COUNT} 阶 · {stageLabel}
				</figcaption>
			</figure>
			<StatFigures
				className="canopy-facts"
				items={[
					{
						key: "chapters",
						label: "已通过章节",
						value: completedCount,
						unit: "章",
					},
					{
						key: "rate",
						label: "点亮率",
						value: activeRate,
						unit: "%",
					},
					{
						key: "score",
						label: "章节平均分",
						value: quizAttempts > 0 ? avgScore : null,
						unit: "分",
					},
					{
						key: "attempts",
						label: "测验作答",
						value: quizAttempts,
						unit: "次",
					},
				]}
			/>
		</section>
	);
}

const STAGE_ICONS: LucideIcon[] = [
	Sprout,
	GitBranch,
	Leaf,
	TreeDeciduous,
	Trees,
];

/** “萌芽期 - 画像建立完成” → 阶段名和事件；没有分隔符时整句是事件。 */
function splitTitle(title: string): { stage: string; event: string } {
	const [stage, ...rest] = title.split(/\s+-\s+/);
	return rest.length > 0
		? { stage, event: rest.join(" - ") }
		: { stage: "", event: title };
}

function MilestonePuck({
	state,
	index,
	icon: Icon,
}: {
	state: string;
	index: number;
	icon: LucideIcon;
}) {
	return (
		<span className="mt-puck" aria-hidden="true">
			{state === "active" ? (
				<CoverArt
					className="mt-cover"
					size="mark"
					tone="coral"
					seed={(index + 1) / 7}
				>
					<Icon className="mt-cover-icon" />
				</CoverArt>
			) : (
				<Icon className="mt-icon" />
			)}
			{state === "reached" && (
				<span className="mt-check">
					<Check />
				</span>
			)}
		</span>
	);
}

/**
 * 成长里程（和萌芽学年路径、繁枝小路同一种关卡语言）：五个阶段关卡排成一条路，
 * 走过的是实线、没到的是圆点；到过的浅绿加勾，最近到达的是珊瑚色封面关卡，没到的灰掉。
 * 日期和上一站相同就不再写一遍。窄屏改为竖排。
 */
export function MilestoneTimeline({
	milestones,
}: {
	milestones: CanopyMilestone[];
}) {
	const reveal = useVerb("reveal");
	const reachedDates = milestones.filter((m) => m.reached).map((m) => m.date);
	// 都在同一天到达时日期写在标题旁一次，不在每一站重复
	const sharedDate =
		reachedDates.length > 0 && reachedDates.every((d) => d === reachedDates[0])
			? reachedDates[0]
			: null;
	return (
		<section
			className="timeline-card milestone-trail"
			data-travel-part=""
			aria-label="成长里程"
		>
			<header className="mt-head">
				<h3>成长里程</h3>
				<p>
					已到第 {reachedDates.length} / {milestones.length} 站
					{sharedDate && <time>{` · ${sharedDate}`}</time>}
				</p>
			</header>
			<ol className="mt-track">
				{milestones.map((milestone, index) => {
					const state = milestoneState(milestones, index);
					const { stage, event } = splitTitle(milestone.title);
					const prev = milestones[index - 1];
					const showDate =
						!sharedDate && milestone.reached && milestone.date !== prev?.date;
					return (
						<motion.li
							key={milestone.title}
							className="mt-step"
							data-state={state}
							aria-current={state === "active" ? "step" : undefined}
							initial={reveal.pose({ opacity: 0, y: 12 })}
							animate={{ opacity: 1, y: 0 }}
							transition={{
								...reveal.enter,
								delay: getStaggerDelay(index, 0.06, 0.3),
							}}
						>
							<MilestonePuck
								state={state}
								index={index}
								icon={STAGE_ICONS[index % STAGE_ICONS.length]}
							/>
							<div className="mt-text">
								{stage && <span className="mt-stage">{stage}</span>}
								<strong className="mt-event">{event}</strong>
								<p className="mt-desc">{milestone.desc}</p>
								{showDate && <time className="mt-date">{milestone.date}</time>}
							</div>
						</motion.li>
					);
				})}
			</ol>
		</section>
	);
}
