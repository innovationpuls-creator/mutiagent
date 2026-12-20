import { type RefObject, useEffect, useMemo, useRef } from "react";
import { GrowthReportPanel } from "../../components/canopy/GrowthReportPanel";
import { useGrowthReport } from "../../components/canopy/useGrowthReport";
import { useSeenStage } from "../../components/canopy/useSeenStage";
import { FeedbackState } from "../../components/ui/FeedbackState";
import { useAuth } from "../../contexts/AuthContext";
import "./canopy.css";
import "./canopy-stage.css";
import { CanopyFirstScreen } from "./CanopyFirstScreen";
import { CanopyStats, MilestoneTimeline } from "./CanopySections";
import { mapCoursesToSlots, STAGE_LABELS } from "./canopyLayout";
import { KnowledgeNetwork } from "./KnowledgeNetwork";
import { useCanopyOverview } from "./useCanopyOverview";

/**
 * 图谱在首屏下方：正在学课程的呼吸光一直在跑，滚出视口时给节点标上 data-offscreen，
 * 样式里把它的动画停下（PF-4 不允许离屏动画运行）。没有 IntersectionObserver 时不做事。
 */
function usePauseOffscreen(
	root: RefObject<HTMLElement | null>,
	selector: string,
	deps: unknown,
) {
	useEffect(() => {
		const el = root.current;
		if (!el || typeof IntersectionObserver === "undefined") return;
		const observer = new IntersectionObserver((entries) => {
			for (const entry of entries) {
				entry.target.toggleAttribute("data-offscreen", !entry.isIntersecting);
			}
		});
		for (const node of el.querySelectorAll(selector)) observer.observe(node);
		return () => observer.disconnect();
	}, [root, selector, deps]);
}

export function CanopyPage() {
	const { token, isAuthReady, user } = useAuth();
	const growthReport = useGrowthReport(token, user?.uid ?? null);
	const { overview, loading, error, reload } = useCanopyOverview(
		token,
		isAuthReady,
	);
	const { growthStage, activeRate } = overview;
	const seenStage = useSeenStage(
		user?.uid,
		loading || error ? null : growthStage,
	);
	const positionedCourses = useMemo(
		() => mapCoursesToSlots(overview.courses),
		[overview.courses],
	);
	const stageLabel = STAGE_LABELS[growthStage] ?? STAGE_LABELS[1];
	const networkRef = useRef<HTMLDivElement>(null);
	usePauseOffscreen(networkRef, ".course-node-in_progress", positionedCourses);

	return (
		<section className="canopy-page" aria-label="成森知识雨林页面">
			{/* 整页进入由页面层负责（普通进入或翻页），这里不再自己动。 */}
			<CanopyFirstScreen
				token={token}
				uid={user?.uid}
				overview={overview}
				loading={!isAuthReady || loading}
				error={error}
				onRetry={reload}
			/>
			<div className="cn-legacy">
				<div className="canopy-layout">
					<section
						className="graph-section"
						data-travel-part=""
						aria-label="知识雨林图谱"
					>
						<header className="section-header">
							<h2>知识雨林图谱</h2>
							{/* 阶段和点亮率已经写在页头的成长环里，这里只说图谱本身 */}
							<p>
								已点亮{" "}
								{
									overview.courses.filter(
										(course) => course.status === "completed",
									).length
								}{" "}
								/ {overview.courses.length} 门课程 · 学完一门，亮起一棵
							</p>
							{/* 生成入口在报告卡里（原地写出）；这里只给一个跳转链接，由学生自己决定是否过去。 */}
							<a className="canopy-report-link" href="#growth-report">
								AI 成长报告
							</a>
						</header>

						<div ref={networkRef} className="network-container">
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
								<KnowledgeNetwork courses={positionedCourses} />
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
					<MilestoneTimeline milestones={overview.milestones} />
				</div>
			</div>
		</section>
	);
}
