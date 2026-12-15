import { X } from "lucide-react";
import { useRef } from "react";
import { useNavigate } from "react-router-dom";
import { peekOriginElement, requestTurn, Surface } from "../../lib/motion";
import type {
	CanopyOverview,
	ChapterWeaknessData,
	ForestAttempt,
} from "../../types/forest";
import { GrowthTreeSVG } from "../canopy/GrowthTreeSVG";
import { Button } from "../ui/Button";
import { StatusBadge } from "../ui/StatusBadge";
import { useDialogAccessibility } from "../ui/useDialogAccessibility";

interface ForestQuizOverlayProps {
	isOpen: boolean;
	onClose(): void;
	attempt: ForestAttempt;
	canopyOverview: CanopyOverview;
	nextUnlockedChapterId: string | null;
	nextCourseId: string | null;
	courseNodeId: string;
	weaknesses: ChapterWeaknessData[];
	/** 结果表面从这个起点控件升起，关闭后焦点回到它。 */
	origin: string;
}

function getGrowthStageName(stage: number): string {
	switch (stage) {
		case 1:
			return "萌芽期 — 树苗初现";
		case 2:
			return "幼株期 — 展开绿叶";
		case 3:
			return "繁枝期 — 分叉成长";
		case 4:
			return "成木期 — 结构稳定";
		case 5:
			return "叶茂期 — 浓荫渐成";
		case 6:
			return "成林期 — 硕果累累";
		default:
			return "雨林生机";
	}
}

export function ForestQuizOverlay({
	isOpen,
	onClose,
	attempt,
	canopyOverview,
	nextUnlockedChapterId,
	nextCourseId,
	courseNodeId,
	weaknesses,
	origin,
}: ForestQuizOverlayProps) {
	const closeRef = useRef<HTMLButtonElement>(null);
	useDialogAccessibility({
		isOpen,
		onClose,
		initialFocusRef: closeRef,
		returnFocus: () => peekOriginElement(origin),
	});
	const navigate = useNavigate();

	const score = attempt.score;
	const passed = attempt.passed;
	const stage = canopyOverview.growth_stage || 1;

	const handleGoCanopy = () => {
		onClose();
		// 通关才“翻页”进入成森（里程碑），否则普通进入。
		if (passed) requestTurn("chapter-complete");
		navigate("/canopy");
	};

	const handleGoNext = () => {
		onClose();
		if (nextUnlockedChapterId) {
			navigate(`/leaf/${courseNodeId}?section_id=${nextUnlockedChapterId}`);
		} else if (nextCourseId) {
			navigate(`/leaf/${nextCourseId}`);
		}
	};

	return (
		<Surface
			open={isOpen}
			origin={origin}
			label="测验结果"
			scrimClassName="forest-overlay-backdrop"
			className="forest-overlay-panel"
		>
			<button
				type="button"
				className="forest-overlay-close-btn"
				onClick={onClose}
				aria-label="关闭"
				ref={closeRef}
			>
				<X size={16} aria-hidden="true" />
			</button>

			<header className="forest-overlay-header">
				<StatusBadge tone={passed ? "success" : "warning"}>
					{passed ? "测验通过" : "继续加油"}
				</StatusBadge>
				<h1 className="forest-overlay-score-title">
					<span className="score-num">{score}</span>
					<span className="score-unit">分</span>
				</h1>
				<p className="forest-overlay-status-desc">
					{passed
						? "恭喜通关！本次测验表现优异。"
						: "未达到通关分数，AI 已记录薄弱方向。"}
				</p>
			</header>

			<div className="forest-overlay-content-grid">
				{/* Left Column: Growth Tree Visualization */}
				<div className="forest-overlay-tree-section">
					<div className="tree-container">
						<GrowthTreeSVG stage={stage} />
					</div>
					<StatusBadge variant="pill" tone="success">
						{getGrowthStageName(stage)}
					</StatusBadge>
				</div>

				{/* Right Column: Canopy Metrics & Adaptive Notes */}
				<div className="forest-overlay-stats-section">
					<div className="forest-stats-summary-card">
						<h2>雨林成森进度</h2>
						<div className="stats-row">
							<div className="stat-item">
								<span className="stat-label">点亮课程</span>
								<span className="stat-value">
									{
										canopyOverview.courses.filter(
											(course) => course.status === "completed",
										).length
									}{" "}
									/ {canopyOverview.courses.length}
								</span>
							</div>
							<div className="stat-item">
								<span className="stat-label">通关章节</span>
								<span className="stat-value">
									{canopyOverview.completed_count} 章
								</span>
							</div>
						</div>
						<div className="stats-row" style={{ marginTop: "var(--space-12)" }}>
							<div className="stat-item">
								<span className="stat-label">通过章节均分</span>
								<span className="stat-value">
									{Math.round(canopyOverview.avg_score)} 分
								</span>
							</div>
							<div className="stat-item">
								<span className="stat-label">测验作答</span>
								<span className="stat-value">
									{canopyOverview.quiz_attempts} 次
								</span>
							</div>
						</div>
					</div>

					{/* Weaknesses Adaptive Section */}
					{weaknesses.length > 0 && (
						<div className="forest-weaknesses-card">
							<h3>薄弱方向收录</h3>
							<p>
								AI
								已根据你本次错题定位以下知识点，并将在后续教学资源中自动侧重：
							</p>
							<div className="weakness-tag-list">
								{weaknesses.map((w) => (
									<StatusBadge
										key={`${w.knowledge_point_id}:${w.knowledge_point_name}:${w.severity}`}
										variant="pill"
										tone={w.severity >= 2 ? "warning" : "neutral"}
										showDot={false}
									>
										{w.knowledge_point_name || w.knowledge_point_id}
									</StatusBadge>
								))}
							</div>
						</div>
					)}
				</div>
			</div>

			{/* Action CTAs */}
			<div className="forest-overlay-footer-actions">
				<Button variant="secondary" onClick={handleGoCanopy}>
					返回雨林
				</Button>

				{(nextUnlockedChapterId || nextCourseId) && passed && (
					<Button onClick={handleGoNext}>解锁下一章 →</Button>
				)}
			</div>
		</Surface>
	);
}
