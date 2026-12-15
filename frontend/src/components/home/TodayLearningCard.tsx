import { Play } from "lucide-react";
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

/** 今日学习详情从这张卡片升起、关闭时回到它（TodayLearningDetailOverlay）。 */
export const TODAY_CARD_ORIGIN = "sprout-today-card";

interface TodayLearningCardProps {
	data: TodayLearning;
	onClick?: () => void;
	onStartLearning?: () => void;
}

/**
 * 副卡片 — 今日学习建议
 * 复刻 Headspace 右侧深色 "FOR TONIGHT" 卡片的版式
 */
export function TodayLearningCard({
	data,
	onClick,
	onStartLearning,
}: TodayLearningCardProps) {
	const hasDetailAction = typeof onClick === "function";
	const hasStartAction = typeof onStartLearning === "function";
	const outlineSectionCount = data.currentCourseOutline?.sections.length ?? 0;
	const topLevelSections = data.currentCourseOutline
		? getTopLevelSections(data.currentCourseOutline).slice(0, 2)
		: [];

	return (
		<div className="today-card" {...originProps(TODAY_CARD_ORIGIN)}>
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
				<h3 className="today-card-title">
					{data.currentLearningCourse?.course_or_chapter_theme ?? data.title}
				</h3>
				<p className="today-card-desc">
					{data.currentLearningCourse?.current_focus ?? data.description}
				</p>
				{outlineSectionCount > 0 && (
					<p className="today-card-outline-meta">
						共 {outlineSectionCount} 个章节节点，已可展开查看详细学习顺序。
					</p>
				)}
				{data.currentCourseOutline && (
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
							onClick={() => {
								onStartLearning();
							}}
						>
							继续学习
						</Button>
					)}
					{hasDetailAction && (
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
