import { useMemo } from "react";
import { GrowthReportPanel } from "../../components/canopy/GrowthReportPanel";
import { useGrowthReport } from "../../components/canopy/useGrowthReport";
import { useSeenStage } from "../../components/canopy/useSeenStage";
import { FeedbackState } from "../../components/ui/FeedbackState";
import { useAuth } from "../../contexts/AuthContext";
import { PageWrapper } from "./CanopyPage.styles";
import { CanopyStats, MilestoneTimeline } from "./CanopySections";
import { mapCoursesToSlots, STAGE_LABELS } from "./canopyLayout";
import { KnowledgeNetwork } from "./KnowledgeNetwork";
import { useCanopyOverview } from "./useCanopyOverview";

export function CanopyPage() {
	const { token, isAuthReady, user } = useAuth();
	const growthReport = useGrowthReport(token, user?.uid ?? null);
	const { overview, loading, error } = useCanopyOverview(token, isAuthReady);
	const { growthStage, activeRate, qualityScores } = overview;
	const seenStage = useSeenStage(
		user?.uid,
		loading || error ? null : growthStage,
	);
	const positionedCourses = useMemo(
		() => mapCoursesToSlots(overview.courses),
		[overview.courses],
	);
	const stageLabel = STAGE_LABELS[growthStage] ?? STAGE_LABELS[1];

	return (
		<PageWrapper aria-label="成森知识雨林页面">
			<div className="forest-ambient-sun" aria-hidden="true" />
			<div className="forest-paper-canvas" aria-hidden="true" />

			{/* 整页进入由页面层负责（普通进入或翻页），这里不再自己动。 */}
			<div className="canopy-layout">
				<section className="graph-section" aria-label="知识雨林图谱">
					<header className="section-header">
						<h2>知识雨林图谱</h2>
						<p>
							当前阶段：{stageLabel} · 雨林点亮率 {activeRate}%
						</p>
						{/* 生成入口在报告卡里（原地写出）；这里只给一个跳转链接，由学生自己决定是否过去。 */}
						<a className="canopy-report-link" href="#growth-report">
							AI 成长报告
						</a>
					</header>

					<div className="network-container">
						{loading ? (
							<FeedbackState
								className="canopy-feedback"
								variant="loading"
								title="正在加载成森进度"
								description="请稍候片刻。"
							/>
						) : error ? (
							<FeedbackState
								className="canopy-feedback"
								variant="error"
								title="成森进度暂时不可用"
								description={error}
							/>
						) : positionedCourses.length === 0 ? (
							<FeedbackState
								className="canopy-feedback"
								variant="empty"
								title="还没有点亮的课程"
								description="完成画像评估并开始学习第一门课程后，课程会在这里按年级生长出来。"
							/>
						) : (
							<KnowledgeNetwork
								courses={positionedCourses}
								qualityScores={qualityScores}
							/>
						)}
					</div>
				</section>

				<CanopyStats
					stageLabel={stageLabel}
					activeRate={activeRate}
					growthStage={growthStage}
					loading={loading}
					seenStage={seenStage}
					completedCount={overview.completedCount}
					avgScore={overview.avgScore}
					focusedHours={overview.focusedHours}
				/>

				<GrowthReportPanel
					report={growthReport.report}
					action={growthReport.action}
					busy={growthReport.busy}
					error={growthReport.error}
					disabled={!isAuthReady || !token}
					onGenerate={() => {
						void growthReport.generate();
					}}
				/>
				<MilestoneTimeline milestones={overview.milestones} />
			</div>
		</PageWrapper>
	);
}
