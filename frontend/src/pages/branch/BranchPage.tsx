import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
	mergeProgramCourses,
	normalizeProgramCourses,
} from "../../lib/studentCourses";
import "../../components/home/BlankPage.css";
import "./branch.css";
import "../student-workspace.css";
import { motion } from "framer-motion";
import { adminProgramApi } from "../../api/adminProgram";
import { fetchBranchOverview } from "../../api/branch";
import { fetchProfileDashboard } from "../../api/profile";
import { useAddToPath } from "../../components/learning/PathStart";
import { Button } from "../../components/ui/Button";
import { FeedbackState } from "../../components/ui/FeedbackState";
import { Tabs } from "../../components/ui/Tabs";
import { useAuth } from "../../contexts/AuthContext";
import { branchPathKey, useActionSucceeded } from "../../lib/ai-action";
import { useVerb } from "../../lib/motion";
import type { BranchOverview } from "../../types/branch";
import { BranchTrail } from "./BranchTrail";
import {
	type LoadOverviewOptions,
	YEAR_LABELS,
	YEAR_ORDER,
	type YearId,
	yearIdFromProfileGrade,
} from "./branchCourses";

export function BranchPage() {
	const reveal = useVerb("reveal");
	const navigate = useNavigate();
	const location = useLocation();
	const addToPath = useAddToPath();
	const { token, isAuthReady, user } = useAuth();
	const [overview, setOverview] = useState<BranchOverview | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [programMissing, setProgramMissing] = useState(false);
	const [loading, setLoading] = useState(true);
	const [activeYear, setActiveYear] = useState<YearId>("year_1");
	// 从对话里“查看学习路径”过来（刚生成）：课程在原位长出一次，再提示从哪里开始。
	const arrivedWithNewPath = location.state?.justGeneratedPath === true;
	const [grown, setGrown] = useState(arrivedWithNewPath ? 1 : 0);
	const [showCoachmark, setShowCoachmark] = useState(arrivedWithNewPath);
	const isMountedRef = useRef(true);

	const loadOverview = useCallback(
		async (options?: LoadOverviewOptions) => {
			if (!isAuthReady) {
				return;
			}

			if (!token) {
				setOverview(null);
				setLoading(false);
				setError("登录后可查看课程路径。");
				return;
			}

			if (!options?.background) {
				setLoading(true);
				setError(null);
			}

			try {
				const [nextOverview, dashboard, matchedProgram] = await Promise.all([
					fetchBranchOverview(token),
					// 画像和培养方案只是补充信息，单独失败时照常显示已有路径。
					fetchProfileDashboard(token).catch(() => null),
					adminProgramApi.getMatchedProgram(token).catch(() => undefined),
				]);

				const programCourses = matchedProgram
					? normalizeProgramCourses(matchedProgram.courses)
					: [];
				mergeProgramCourses(nextOverview, programCourses);

				if (!isMountedRef.current || options?.shouldIgnore?.()) {
					return;
				}
				setOverview(nextOverview);
				setError(null);
				setProgramMissing(matchedProgram === undefined);
				const mappedProfileYear = dashboard
					? yearIdFromProfileGrade(dashboard.profile.currentGrade)
					: null;
				const firstClickable = YEAR_ORDER.find(
					(yearId) => nextOverview.years[yearId]?.is_clickable,
				);
				const preferredYear =
					mappedProfileYear &&
					nextOverview.years[mappedProfileYear]?.is_clickable
						? mappedProfileYear
						: null;
				setActiveYear((currentYear) =>
					options?.background && nextOverview.years[currentYear]?.is_clickable
						? currentYear
						: (preferredYear ?? firstClickable ?? "year_1"),
				);
			} catch (loadError) {
				if (!isMountedRef.current || options?.shouldIgnore?.()) {
					return;
				}
				const message =
					loadError instanceof Error ? loadError.message : "课程路径加载失败";
				setOverview(null);
				setError(message);
			} finally {
				if (
					!options?.background &&
					isMountedRef.current &&
					!options?.shouldIgnore?.()
				) {
					setLoading(false);
				}
			}
		},
		[isAuthReady, token],
	);

	useEffect(() => {
		let cancelled = false;
		isMountedRef.current = true;
		void loadOverview({ shouldIgnore: () => cancelled });
		return () => {
			cancelled = true;
			isMountedRef.current = false;
		};
	}, [loadOverview]);

	// 对话里生成了新路径（运行时通知）：静默刷新，课程在原位长出一次。
	useActionSucceeded([branchPathKey(user?.uid ?? "anonymous")], () => {
		void loadOverview({ background: true });
		setGrown((n) => n + 1);
		setShowCoachmark(true);
	});

	// 大五只对有这一年课程的学生显示。
	const yearTabs = YEAR_ORDER.filter(
		(yearId) => yearId !== "year_5" || overview?.years.year_5,
	).map((yearId) => ({
		value: yearId,
		label: overview?.years[yearId]?.grade_name ?? YEAR_LABELS[yearId],
		disabled: !(overview?.years[yearId]?.is_clickable ?? false),
	}));
	const activeYearData = overview?.years[activeYear] ?? null;
	const yearSwitch = (
		<Tabs
			items={yearTabs}
			value={activeYear}
			onChange={setActiveYear}
			ariaLabel="年级切换"
			mode="segmented"
		/>
	);

	// 整页进入由页面层负责，这里不再自己淡入。
	return (
		<div className="home-page">
			<div className="home-content branch-content">
				{(loading || error) && (
					<nav className="branch-nav" data-travel-part="">
						{yearSwitch}
					</nav>
				)}

				<div className="branch-view-container" data-travel-part="">
					{loading ? (
						<FeedbackState
							variant="loading"
							title="正在加载课程路径"
							description="请稍候片刻。"
						/>
					) : error ? (
						<FeedbackState
							variant="error"
							title="课程路径暂时不可用"
							description={error}
							actions={
								token && (
									<Button
										variant="secondary"
										onClick={() => void loadOverview()}
									>
										重新加载
									</Button>
								)
							}
						/>
					) : (
						<motion.div
							key={activeYear}
							initial={reveal.pose({ opacity: 0, y: 16 })}
							animate={{ opacity: 1, y: 0 }}
							transition={reveal.enter}
							style={{ width: "100%" }}
						>
							<BranchTrail
								notice={
									programMissing && (
										<p className="student-program-missing" role="status">
											班级培养方案没有加载出来，下面只显示你的学习路径。
											<button type="button" onClick={() => void loadOverview()}>
												重新加载
											</button>
										</p>
									)
								}
								onAddToPath={addToPath}
								grown={grown}
								showCoachmark={showCoachmark}
								yearSwitch={yearSwitch}
								onCloseCoachmark={() => setShowCoachmark(false)}
								gradeName={
									activeYearData?.grade_name ?? YEAR_LABELS[activeYear]
								}
								courses={activeYearData?.courses ?? []}
								currentCourseId={activeYearData?.current_course_id ?? null}
								onOpenCourse={(course) => {
									navigate(
										`/leaf/${encodeURIComponent(course.course_node_id)}`,
									);
								}}
								allCourses={
									overview
										? YEAR_ORDER.flatMap(
												(yId) => overview.years[yId]?.courses ?? [],
											)
										: []
								}
							/>
						</motion.div>
					)}
				</div>
			</div>
		</div>
	);
}
