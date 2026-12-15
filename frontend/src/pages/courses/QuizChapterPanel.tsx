import { Check, Lock } from "lucide-react";
import { Link } from "react-router-dom";
import { FeedbackState } from "../../components/ui/FeedbackState";
import { originProps, PAGE_ORIGIN } from "../../lib/motion";
import type { LeafChapterProgress, LeafCourseResponse } from "../../types/leaf";

function chapterTitle(detail: LeafCourseResponse, chapterId: string) {
	return (
		detail.sections.find((section) => section.section_id === chapterId)
			?.title ?? chapterId
	);
}

function ChapterRow({
	index,
	courseId,
	chapter,
	title,
}: {
	index: number;
	courseId: string;
	chapter: LeafChapterProgress;
	title: string;
}) {
	const passed = chapter.state === "passed";
	const locked = chapter.state === "locked";
	return (
		<li className="quiz-chapter" data-state={chapter.state}>
			<span className="quiz-chapter-index" aria-hidden="true">
				{passed ? <Check /> : locked ? <Lock /> : index + 1}
			</span>
			<div className="quiz-chapter-body">
				<h3>{title}</h3>
				<p>
					{passed ? "已通过" : locked ? "通过上一章后解锁" : "可测验"}
					{chapter.latest_attempt_id && (
						<span className="quiz-chapter-score">
							最好成绩 {chapter.best_score} 分
						</span>
					)}
				</p>
			</div>
			{!locked && (
				<Link
					className={`button button-sm ${passed ? "button-secondary" : "button-primary"}`}
					{...originProps(PAGE_ORIGIN)}
					to={`/forest/${encodeURIComponent(courseId)}?chapter_id=${encodeURIComponent(chapter.chapter_id)}`}
				>
					{passed ? "再次测验" : "开始测验"}
				</Link>
			)}
		</li>
	);
}

/** 测验页右栏：所选课程的章节测验进度。 */
export function QuizChapterPanel({
	courseId,
	detail,
}: {
	courseId: string;
	detail: LeafCourseResponse;
}) {
	const chapters = detail.chapter_progress ?? [];
	const passed = chapters.filter((chapter) => chapter.state === "passed");
	return (
		<>
			<header className="quiz-panel-head">
				<h2>{detail.course.course_or_chapter_theme}</h2>
				{chapters.length > 0 && (
					<span>
						已通过 {passed.length} / {chapters.length} 章
					</span>
				)}
			</header>
			{detail.access_state === "locked" ? (
				<p className="quiz-panel-note">{detail.locked_reason}</p>
			) : chapters.length === 0 ? (
				<FeedbackState
					variant="empty"
					title="这门课程还没有章节大纲"
					description="先在课程学习里生成大纲，章节测验会跟着出现。"
					actions={
						<Link
							className="button button-secondary button-sm"
							to={`/leaf/${encodeURIComponent(courseId)}`}
						>
							进入课程准备大纲
						</Link>
					}
				/>
			) : (
				<ol className="quiz-chapter-list">
					{chapters.map((chapter, index) => (
						<ChapterRow
							key={chapter.chapter_id}
							index={index}
							courseId={courseId}
							chapter={chapter}
							title={chapterTitle(detail, chapter.chapter_id)}
						/>
					))}
				</ol>
			)}
		</>
	);
}
