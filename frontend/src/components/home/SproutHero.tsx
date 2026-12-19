import { type ReactNode, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { fetchProfileDashboard } from "../../api/profile";
import { useAiWidget } from "../../contexts/AiWidgetContext";
import { useAuth } from "../../contexts/AuthContext";
import {
	branchPathKey,
	SPROUT_PROFILE_ANCHOR,
	sproutProfileKey,
	useActionSucceeded,
} from "../../lib/ai-action";
import { Grow } from "../../lib/motion";
import { anchorProps } from "../../lib/presence";
import type { ProfileDashboardData } from "../../types/profile";
import { Button } from "../ui/Button";
import { FeedbackState } from "../ui/FeedbackState";
import { useCourseProgress } from "./courseProgress";
import { ProfileCard } from "./ProfileCard";
import { ProfileDetailOverlay } from "./ProfileDetailOverlay";
import { TodayLearningDetailOverlay } from "./TodayLearningDetailOverlay";
import { TodaySteps } from "./TodaySteps";
import { greetingFor } from "./todayStepsModel";
import { YearPathStrip } from "./YearPathStrip";
import "./SproutHero.css";
import "./sprout-v2.css";

/**
 * 获取当前时段的中文问候语
 */
function getGreeting(): string {
	const hour = new Date().getHours();
	if (hour < 6) return "夜深了";
	if (hour < 12) return "早上好";
	if (hour < 14) return "中午好";
	if (hour < 18) return "下午好";
	return "晚上好";
}

/**
 * 获取当前星期的中文名
 */
function getDateLine(): string {
	const days = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
	const now = new Date();
	return `${days[now.getDay()]} · ${now.getMonth() + 1} 月 ${now.getDate()} 日`;
}

/** 画像卡：对话里更新画像后在原位长出一次（grow），首屏不播放。 */
function ProfileSlot({
	grown,
	children,
}: {
	grown: number;
	children: ReactNode;
}) {
	if (grown === 0) return <>{children}</>;
	return (
		<Grow key={grown} className="hero-profile-grow">
			{children}
		</Grow>
	);
}

/**
 * SproutHero — 萌芽页面的 Hero 仪表板
 *
 * 复刻 Headspace 的版式和信息层级：
 * 1. 问候区 — 个性化 whisper + 大标题
 * 2. 辅助信息条 — 完成度 · 专业 · 阶段
 * 3. 双卡区 — 画像主卡 + 今日学习副卡
 * 4. 底部推荐行 — 3 列柔色小卡
 */
export function SproutHero() {
	const auth = useAuth();
	const navigate = useNavigate();
	const { setWidgetState } = useAiWidget();
	const [params, setParams] = useSearchParams();
	const [data, setData] = useState<ProfileDashboardData | null>(null);
	const [retry, setRetry] = useState(0);
	// 对话里画像或学习路径生成成功：重新取数，画像卡在原位长出新内容一次。
	const [grown, setGrown] = useState(0);
	const uid = auth.user?.uid ?? "anonymous";
	useActionSucceeded([sproutProfileKey(uid), branchPathKey(uid)], () => {
		setGrown((n) => n + 1);
		setRetry((n) => n + 1);
	});
	const [error, setError] = useState<string | null>(null);
	const [isOverlayOpen, setIsOverlayOpen] = useState(false);
	const [isTodayOverlayOpen, setIsTodayOverlayOpen] = useState(false);
	const courseProgress = useCourseProgress(
		auth.token,
		data?.todayLearning.currentLearningCourse?.course_node_id ?? null,
	);

	const username = auth.user?.username ?? "同学";

	useEffect(() => {
		if (!auth.token) {
			setError("请先登录后查看画像数据。");
			return;
		}

		const token = auth.token;
		void retry;
		let alive = true;
		const loadDashboard = () => {
			fetchProfileDashboard(token)
				.then((dashboard) => {
					if (!alive) return;
					setData(dashboard);
					setError(null);
				})
				.catch((err) => {
					if (!alive) return;
					setError(err instanceof Error ? err.message : "画像数据加载失败");
				});
		};

		loadDashboard();

		return () => {
			alive = false;
		};
	}, [auth.token, retry]);

	useEffect(() => {
		if (params.get("panel") === "profile" && data) setIsOverlayOpen(true);
	}, [params, data]);

	if (error) {
		return (
			<section className="sprout-hero">
				<FeedbackState
					variant="error"
					title="学习概览暂时不可用"
					description={error}
					actions={
						<Button variant="secondary" onClick={() => setRetry((n) => n + 1)}>
							重新加载
						</Button>
					}
				/>
			</section>
		);
	}

	/* 加载态：静态占位（不跑循环动画，不常驻合成图层） */
	if (!data) {
		return (
			<section className="sprout-hero" aria-busy="true">
				<div className="hero-greeting-zone" data-travel-part="">
					<div className="hero-skeleton-line" aria-hidden="true" />
				</div>
			</section>
		);
	}

	const currentLearningCourse = data.todayLearning.currentLearningCourse;
	const canStartCurrentLearning = Boolean(
		currentLearningCourse &&
			currentLearningCourse.progress_state !== "completed",
	);
	const currentCourseId = currentLearningCourse?.course_node_id ?? "";

	return (
		<section className="sprout-hero sprout-v2">
			<div className="sprout-v2-grid">
				<div className="sprout-v2-main">
					{/* ── 页头（借鉴 Headspace Today）：问候就是标题，下面一句是 AI 伙伴按进度说的话 ── */}
					<div className="hero-greeting-zone">
						<p className="hero-whisper">{getDateLine()}</p>
						<h1 className="hero-title">
							{getGreeting()}，{username}
						</h1>
						<p className="hero-lede">
							{canStartCurrentLearning
								? greetingFor(courseProgress).text
								: data.hasCompleteProfile
									? "准备好了，去路径里迈出下一步。"
									: "先和我聊几句，我才知道怎么帮你排课。"}
						</p>
					</div>

					{(!data.hasCompleteProfile || !canStartCurrentLearning) && (
						<div className="hero-primary-actions">
							{!data.hasCompleteProfile && (
								<Button
									variant="primary"
									onClick={() => setWidgetState("EXPANDED")}
								>
									完善学习画像
								</Button>
							)}
							{!canStartCurrentLearning && data.hasCompleteProfile && (
								<Button variant="primary" onClick={() => navigate("/branch")}>
									查看学习路径
								</Button>
							)}
						</div>
					)}

					{/* ── 主任务：今天这几步（借鉴 Headspace Today） ── */}
					{currentLearningCourse && (
						<TodaySteps
							course={currentLearningCourse}
							progress={courseProgress}
							onPath={() => navigate("/branch")}
							onOpenDetail={() => setIsTodayOverlayOpen(true)}
							onQuiz={(chapterId) =>
								navigate(
									`/forest/${encodeURIComponent(currentCourseId)}?chapter_id=${encodeURIComponent(chapterId)}`,
								)
							}
							onLearn={
								canStartCurrentLearning
									? () =>
											navigate(`/leaf/${encodeURIComponent(currentCourseId)}`)
									: undefined
							}
						/>
					)}
				</div>

				{/* ── 侧栏：画像（AI 伙伴只在右下角，页面里不再放第二个） ── */}
				<aside className="sprout-v2-rail" aria-label="学习画像">
					<div
						className="hero-profile-slot"
						data-travel-part=""
						{...anchorProps(SPROUT_PROFILE_ANCHOR)}
					>
						<ProfileSlot grown={grown}>
							<ProfileCard
								profile={data.profile}
								completeness={data.profileCompleteness}
								summaryText={data.profileSummaryText}
								onClick={() => setIsOverlayOpen(true)}
							/>
						</ProfileSlot>
					</div>
				</aside>
			</div>

			{/* ── 这一学年的路径：真实进度，不再是三张复述画像的推荐卡 ── */}
			<YearPathStrip data={data.todayLearning} />

			{/* 两个详情都从各自的卡片升起；常驻挂载，关闭时才能飞回卡片。 */}
			<ProfileDetailOverlay
				isOpen={isOverlayOpen}
				onClose={() => {
					setIsOverlayOpen(false);
					if (params.has("panel")) {
						const next = new URLSearchParams(params);
						next.delete("panel");
						setParams(next, { replace: true });
					}
				}}
				profile={data.profile}
			/>
			<TodayLearningDetailOverlay
				isOpen={isTodayOverlayOpen}
				onClose={() => setIsTodayOverlayOpen(false)}
				data={data.todayLearning}
				progress={courseProgress}
			/>
		</section>
	);
}
