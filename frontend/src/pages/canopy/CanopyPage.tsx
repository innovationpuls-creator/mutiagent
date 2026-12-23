import { Link } from "react-router-dom";
import { GrowthReportPanel } from "../../components/canopy/GrowthReportPanel";
import { useGrowthReport } from "../../components/canopy/useGrowthReport";
import { useSeenStage } from "../../components/canopy/useSeenStage";
import { useAuth } from "../../contexts/AuthContext";
import "./canopy.css";
import "./canopy-stage.css";
import "./canopy-quiet.css";
import { CanopyFirstScreen, usePageFocus } from "./CanopyFirstScreen";
import { CanopyStats, MilestoneTimeline } from "./CanopySections";
import { ChapterReview } from "./ChapterReview";
import { STAGE_LABELS } from "./canopyLayout";
import { KnowledgeNetwork } from "./KnowledgeNetwork";
import { useCanopyOverview } from "./useCanopyOverview";

export function CanopyPage() {
	const { token, isAuthReady, user } = useAuth();
	const growthReport = useGrowthReport(token, user?.uid ?? null);
	const { overview, loading, error, reload } = useCanopyOverview(
		token,
		isAuthReady,
	);
	const { growthStage, activeRate } = overview;
	const ready = isAuthReady && !loading && !error;
	const pageFocus = usePageFocus(token, user?.uid, overview, ready);
	const seenStage = useSeenStage(
		user?.uid,
		loading || error ? null : growthStage,
	);
	const stageLabel = STAGE_LABELS[growthStage] ?? STAGE_LABELS[1];

	return (
		<section className="canopy-page" aria-label="成森知识雨林页面">
			{/* 整页进入由页面层负责（普通进入或翻页），这里不再自己动。 */}
			<CanopyFirstScreen
				{...pageFocus}
				signedIn={Boolean(token)}
				error={error}
				onRetry={reload}
			/>
			<div className="cn-quiet">
				{ready && overview.courses.length > 0 && (
					<section
						className="cn-map-section"
						aria-labelledby="canopy-map-title"
						data-travel-part=""
					>
						<header>
							<h2 id="canopy-map-title">课程图谱</h2>
							<Link className="cn-link" to="/branch">
								查看学习路径
							</Link>
						</header>
						<KnowledgeNetwork
							courses={overview.courses}
							focusId={pageFocus.data?.courseId}
						/>
					</section>
				)}
				<ChapterReview token={token} {...pageFocus} />
				<CanopyStats
					stageLabel={stageLabel}
					activeRate={activeRate}
					growthStage={growthStage}
					loading={loading}
					seenStage={seenStage}
					completedCount={overview.completedCount}
					avgScore={overview.avgScore}
					quizAttempts={overview.quizAttempts}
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
				{overview.milestones.length > 0 && (
					<MilestoneTimeline milestones={overview.milestones} />
				)}
			</div>
		</section>
	);
}
