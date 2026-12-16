import { Check, Lock, Play } from "lucide-react";
import { originProps } from "../../lib/motion";
import type { ChapterNode, CourseNode } from "../../types/chat";
import type { TodayLearning } from "../../types/profile";
import {
	getOutlineHours,
	getOutlineSummary,
	getSectionDescription,
	getSectionHeading,
	getSectionLabel,
	getTopLevelSections,
} from "../learning/courseKnowledgeHelpers";
import { Button } from "../ui/Button";
import { StatusBadge } from "../ui/StatusBadge";
import {
	type ChapterProgressRow,
	type CourseProgress,
	nextStepText,
} from "./courseProgress";

/** 今日学习详情从这张卡片升起、关闭时回到它（TodayLearningDetailOverlay）。 */
export const TODAY_CARD_ORIGIN = "sprout-today-card";

interface TodayLearningCardProps {
	data: TodayLearning;
	/** 当前课程每章的生成与测验进度；拿不到时卡片只显示大纲。 */
	progress?: CourseProgress | null;
	onClick?: () => void;
	onStartLearning?: () => void;
	onStartQuiz?: (chapterId: string) => void;
}

/**
 * 副卡片 — 今日学习建议
 * 复刻 Headspace 右侧深色 "FOR TONIGHT" 卡片的版式
 */
export function TodayLearningCard({
	data,
	progress = null,
	onClick,
	onStartLearning,
	onStartQuiz,
}: TodayLearningCardProps) {
	const hasDetailAction = typeof onClick === "function";
	const hasStartAction = typeof onStartLearning === "function";
	const outlineSectionCount = data.currentCourseOutline?.sections.length ?? 0;
	const topLevelSections = data.currentCourseOutline
		? getTopLevelSections(data.currentCourseOutline).slice(0, 2)
		: [];
	const course = data.currentLearningCourse;
	// 路径里的 current_focus 常常只是"正在学习 <课程名>"，和标题重复；那时写课程目标。
	const description =
		course && course.current_focus.includes(course.course_or_chapter_theme)
			? course.course_goal || course.current_focus
			: (course?.current_focus ?? data.description);
	const quizChapter =
		progress?.next.kind === "quiz" ? progress.next.chapter : null;

	return (
		<div
			className="today-card"
			data-travel-part=""
			data-travel-card={
				data.currentLearningCourse
					? `course:${data.currentLearningCourse.course_node_id}`
					: ""
			}
			{...originProps(TODAY_CARD_ORIGIN)}
		>
			<div>
				<div className="today-card-whisper-row">
					<span className="today-card-whisper">今日推荐</span>
					{outlineSectionCount > 0 && (
						<StatusBadge variant="pill" surface="dark" tone="accent">
							已生成课程大纲
						</StatusBadge>
					)}
				</div>
			</div>

			<div>
				<h3
					className="today-card-title"
					data-travel-key={
						data.currentLearningCourse
							? `course:${data.currentLearningCourse.course_node_id}`
							: undefined
					}
				>
					{data.currentLearningCourse?.course_or_chapter_theme ?? data.title}
				</h3>
				<p className="today-card-desc">{description}</p>
				{progress && (
					<ProgressPreview progress={progress} onOpenDetail={onClick} />
				)}
				{!progress && data.currentCourseOutline && (
					<section
						className="today-card-outline-preview"
						aria-label="课程大纲主线"
					>
						<div className="today-card-outline-preview-head">
							<strong>课程大纲主线</strong>
							<span>{getOutlineHours(data.currentCourseOutline)}</span>
						</div>
						<p className="today-card-outline-summary">
							{getOutlineSummary(data.currentCourseOutline)}
						</p>
						<div className="today-card-outline-list">
							{topLevelSections.map((section) => (
								<article
									className="today-card-outline-item"
									key={section.section_id}
								>
									<span>{getSectionLabel(section.section_id)}</span>
									<div>
										<strong>{getSectionHeading(section)}</strong>
										<p>{getSectionDescription(section)}</p>
									</div>
								</article>
							))}
						</div>
					</section>
				)}
				{!data.currentCourseOutline && data.currentCourseDetail && (
					<ChapterPreview course={data.currentCourseDetail} />
				)}
			</div>

			<div className="today-card-footer">
				<div className="today-card-actions">
					{hasStartAction && (
						<Button
							variant="secondary"
							icon={<Play size={14} fill="currentColor" />}
							aria-label="继续学习"
							data-nav-from=".today-card"
							onClick={() => {
								onStartLearning();
							}}
						>
							继续学习
						</Button>
					)}
					{quizChapter && onStartQuiz && (
						<Button
							variant="dark"
							data-nav-from=".today-card"
							onClick={() => onStartQuiz(quizChapter.chapterId)}
						>
							做{quizChapter.label}测验
						</Button>
					)}
					{hasDetailAction && !quizChapter && (
						<Button
							variant="dark"
							aria-label="打开今日学习详情"
							onClick={() => {
								onClick?.();
							}}
						>
							查看详情
						</Button>
					)}
				</div>
				<span className="today-source-label">
					<span className="today-card-glow" aria-hidden="true" />
					{data.source}
				</span>
			</div>
		</div>
	);
}

const PREVIEW_CHAPTERS = 3;

/** 章节下的第一条要点；和章节名重复时不再显示一遍。 */
function chapterHint(chapter: ChapterNode) {
	return (
		chapter.key_points.find(
			(point) => !chapter.chapter_theme.includes(point.trim()),
		) ?? null
	);
}

/** 还没生成课程大纲时，用路径里这门课的章节填充卡片，不留一大块空白。 */
function ChapterPreview({ course }: { course: CourseNode }) {
	const chapters = course.chapter_nodes.slice(0, PREVIEW_CHAPTERS);
	if (chapters.length === 0) return null;
	const rest = course.chapter_nodes.length - chapters.length;
	return (
		<section className="today-card-outline-preview" aria-label="本课章节">
			<div className="today-card-outline-preview-head">
				<strong>本课章节</strong>
				<span>共 {course.chapter_nodes.length} 章</span>
			</div>
			<ol className="today-card-outline-list">
				{chapters.map((chapter, index) => {
					const point = chapterHint(chapter);
					return (
						<li
							className="today-card-outline-item"
							key={chapter.chapter_node_id}
						>
							<span>{String(index + 1).padStart(2, "0")}</span>
							<div>
								<strong>{chapter.chapter_theme}</strong>
								{point && <p>{point}</p>}
							</div>
						</li>
					);
				})}
			</ol>
			{rest > 0 && (
				<p className="today-card-outline-more">
					还有 {rest} 章，进入课程后逐章展开。
				</p>
			)}
		</section>
	);
}

function chapterMeta(chapter: ChapterProgressRow): string {
	if (chapter.state === "locked") return "通过前一章测验后解锁";
	if (chapter.state === "passed")
		return `测验已通过 · 最高 ${chapter.bestScore} 分`;
	return `内容 ${chapter.sectionsReady} / ${chapter.sectionsTotal} 节 · 测验未通过`;
}

const PROGRESS_CHAPTERS = 3;

/** 有进度数据时，卡片中段是这门课的章节进度和下一步，而不是大纲原文。 */
function ProgressPreview({
	progress,
	onOpenDetail,
}: {
	progress: CourseProgress;
	/** 卡片底部放了测验按钮时，"查看详情"收到这里，完整大纲仍然一点就到。 */
	onOpenDetail?: () => void;
}) {
	const { chapters } = progress;
	const passed = chapters.filter(
		(chapter) => chapter.state === "passed",
	).length;
	const focusIndex = Math.max(
		0,
		chapters.findIndex((chapter) => chapter.state === "available"),
	);
	const start = Math.min(
		focusIndex,
		Math.max(0, chapters.length - PROGRESS_CHAPTERS),
	);
	const shown = chapters.slice(start, start + PROGRESS_CHAPTERS);
	return (
		<section className="today-card-outline-preview" aria-label="本课进度">
			<div className="today-card-outline-preview-head">
				<strong>本课进度</strong>
				<span>
					已通过 {passed} / {chapters.length} 章
					{onOpenDetail && (
						<>
							{" · "}
							<button
								type="button"
								className="today-card-detail-link"
								onClick={onOpenDetail}
							>
								完整大纲
							</button>
						</>
					)}
				</span>
			</div>
			<p className="today-card-next">{nextStepText(progress)}</p>
			<ol className="today-card-outline-list">
				{shown.map((chapter) => (
					<li
						className="today-card-outline-item"
						data-state={chapter.state}
						key={chapter.chapterId}
					>
						<span aria-hidden="true">
							{chapter.state === "passed" ? (
								<Check size={14} />
							) : chapter.state === "locked" ? (
								<Lock size={14} />
							) : (
								chapter.chapterId.padStart(2, "0")
							)}
						</span>
						<div>
							<strong>
								{chapter.label} {chapter.title}
							</strong>
							<p>{chapterMeta(chapter)}</p>
						</div>
					</li>
				))}
			</ol>
		</section>
	);
}
