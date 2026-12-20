import { X } from "lucide-react";
import { useRef } from "react";
import { useNavigate } from "react-router-dom";
import { peekOriginElement, requestTurn, Surface } from "../../lib/motion";
import type {
	CanopyOverview,
	ChapterWeaknessData,
	ForestAttempt,
} from "../../types/forest";
import { Mascot } from "../brand/Mascot";
import { Button } from "../ui/Button";
import { useDialogAccessibility } from "../ui/useDialogAccessibility";
import "./forest-overlay.css";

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

	const hasNext = Boolean(nextUnlockedChapterId || nextCourseId) && passed;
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

			{/* 和登录卡一样：AI 角色坐在深墨卡的上沿，通过时笑眯眼（样板链路 R2 / R4） */}
			<Mascot
				className="forest-overlay-mascot"
				size="md"
				mode={passed ? "happy" : "worried"}
			/>
			<header className="forest-overlay-header">
				<p className="forest-overlay-kicker" data-passed={passed}>
					{passed ? "测验通过" : "继续加油"}
				</p>
				<h1 className="forest-overlay-score-title">
					<span className="score-num">{score}</span>
					<span className="score-unit">分</span>
				</h1>
				<p className="forest-overlay-status-desc">
					{passed
						? "这一章在成森里点亮了。"
						: "未达到通关分数，AI 已记录薄弱方向。"}
				</p>
			</header>
			{/* 成森进度：一排四个数字（与成森页首同一种排法），不再套卡片 */}
			<dl className="forest-overlay-stats" aria-label="成森进度">
				<div className="stat-item">
					<dt className="stat-label">点亮课程</dt>
					<dd className="stat-value">
						{
							canopyOverview.courses.filter(
								(course) => course.status === "completed",
							).length
						}{" "}
						/ {canopyOverview.courses.length}
					</dd>
				</div>
				<div className="stat-item">
					<dt className="stat-label">通关章节</dt>
					<dd className="stat-value">{canopyOverview.completed_count} 章</dd>
				</div>
				<div className="stat-item">
					<dt className="stat-label">通过章节均分</dt>
					<dd className="stat-value">
						{Math.round(canopyOverview.avg_score)} 分
					</dd>
				</div>
				<div className="stat-item">
					<dt className="stat-label">测验作答</dt>
					<dd className="stat-value">{canopyOverview.quiz_attempts} 次</dd>
				</div>
			</dl>
			<p className="forest-overlay-stage">成森 · {getGrowthStageName(stage)}</p>
			{weaknesses.length > 0 && (
				<section className="forest-weaknesses" aria-label="薄弱方向收录">
					<h2>薄弱方向收录</h2>
					<p>
						AI 已根据你本次错题定位以下知识点，并将在后续教学资源中自动侧重：
					</p>
					<div className="weakness-tag-list">
						{weaknesses.map((w) => (
							<span
								key={`${w.knowledge_point_id}:${w.knowledge_point_name}:${w.severity}`}
								className="weakness-tag"
								data-severe={w.severity >= 2}
							>
								{w.knowledge_point_name || w.knowledge_point_id}
							</span>
						))}
					</div>
				</section>
			)}
			<div className="forest-overlay-footer-actions">
				<Button variant={hasNext ? "dark" : "primary"} onClick={handleGoCanopy}>
					{passed ? "去成森看点亮" : "去成森"}
				</Button>
				{hasNext && <Button onClick={handleGoNext}>解锁下一章 →</Button>}
			</div>
		</Surface>
	);
}
