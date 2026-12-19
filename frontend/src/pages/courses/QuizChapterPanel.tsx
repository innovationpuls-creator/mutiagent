import { Check, Lock } from "lucide-react";
import { Link } from "react-router-dom";
import { CoverArt, coverSeed } from "../../components/brand/CoverArt";
import { courseMarkOf } from "../../components/brand/courseMark";
import { FeedbackState } from "../../components/ui/FeedbackState";
import { useCountUp } from "../../lib/motion";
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
			{/* 八角徽章（借鉴 Brilliant 的 Unit Check）：通过的写最好成绩，没解锁的上锁 */}
			<span className="quiz-chapter-index quiz-badge" aria-hidden="true">
				{passed && chapter.best_score != null ? (
					<strong>{chapter.best_score}</strong>
				) : passed ? (
					<Check />
				) : locked ? (
					<Lock />
				) : (
					index + 1
				)}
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
					to={`/forest/${encodeURIComponent(courseId)}?chapter_id=${encodeURIComponent(chapter.chapter_id)}`}
				>
					{passed ? "再次测验" : "开始测验"}
				</Link>
			)}
		</li>
	);
}

/**
 * 通过率环（借鉴 BoardUI 的评分环）：环是通过的章数占比，中间的数字从 0 数上来；
 * 旁边写已通过几章和通过章节的平均最好成绩。
 */
function PassRing({ chapters }: { chapters: LeafChapterProgress[] }) {
	const passed = chapters.filter((chapter) => chapter.state === "passed");
	const pct = Math.round((passed.length / chapters.length) * 100);
	const scores = passed
		.map((chapter) => chapter.best_score)
		.filter((score): score is number => typeof score === "number");
	const average =
		scores.length > 0
			? Math.round(
					scores.reduce((sum, score) => sum + score, 0) / scores.length,
				)
			: null;
	const shown = useCountUp(pct);
	return (
		<div className="quiz-panel-ring">
			<span className="quiz-ring" aria-hidden="true">
				<svg viewBox="0 0 48 48" aria-hidden="true">
					<circle className="quiz-ring-track" cx="24" cy="24" r="20" />
					{/* 0% 时不画：圆头描边在长度为 0 时仍会留一个点 */}
					{pct > 0 && (
						<circle
							className="quiz-ring-fill"
							cx="24"
							cy="24"
							r="20"
							pathLength={100}
							strokeDasharray={`${pct} 100`}
						/>
					)}
				</svg>
				<span className="quiz-ring-value">
					{shown}
					<small>%</small>
				</span>
			</span>
			<dl className="quiz-panel-facts">
				<div>
					<dt>已通过</dt>
					<dd>
						{passed.length} / {chapters.length} 章
					</dd>
				</div>
				<div>
					<dt>平均成绩</dt>
					<dd>{average === null ? "—" : `${average} 分`}</dd>
				</div>
			</dl>
		</div>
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
	const mark = courseMarkOf(detail.course.course_or_chapter_theme);
	return (
		<>
			<CoverArt
				className="quiz-panel-cover"
				tone={mark.tone}
				seed={coverSeed(courseId)}
			>
				<mark.icon className="quiz-panel-cover-icon" aria-hidden="true" />
			</CoverArt>
			<header className="quiz-panel-head">
				<div className="quiz-panel-title">
					<p className="quiz-panel-kicker">
						{chapters.length > 0 ? `${chapters.length} 章测验` : "章节测验"}
					</p>
					<h2 data-travel-key={`course:${detail.course.course_node_id}`}>
						{detail.course.course_or_chapter_theme}
					</h2>
				</div>
				{chapters.length > 0 && <PassRing chapters={chapters} />}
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
