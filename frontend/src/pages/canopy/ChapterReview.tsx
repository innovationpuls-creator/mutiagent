import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { fetchForestQuizSession } from "../../api/forest";
import type {
	ChapterProgressRow,
	CourseProgress,
} from "../../components/home/courseProgress";
import type { ChapterWeaknessData } from "../../types/forest";
import { DEFAULT_PASSING_SCORE } from "../../types/forest";
import { orderResults, parseQuestionResults } from "../forest/forestResult";
import type { PageFocus } from "./CanopyFirstScreen";
import { quizReviewUrl } from "./canopyQuizLinks";

/** 一章测验里失分的题（第几题、扣几分、批改原文）和失分知识点所在的小节。 */
export interface ChapterLoss {
	questions: Array<{ index: number; lost: number; feedback: string }>;
	sections: Array<{ id: string; title: string; points: string[] }>;
}

/** question_results 是模型产出的自由结构：解析不了的项跳过，只留确实扣了分的题。 */
export function chapterLoss(
	grading: Record<string, unknown> | null | undefined,
	questionIds: string[],
	weaknesses: ChapterWeaknessData[],
): ChapterLoss {
	const questions = orderResults(parseQuestionResults(grading), questionIds)
		.filter((result) => result.maxScore - result.score > 0)
		.map((result) => ({
			index: result.index,
			lost: Math.round((result.maxScore - result.score) * 10) / 10,
			feedback: result.feedback,
		}));
	const bySection = new Map<string, ChapterLoss["sections"][number]>();
	for (const weak of weaknesses) {
		if (!weak.section_id) continue;
		const entry = bySection.get(weak.section_id) ?? {
			id: weak.section_id,
			title: weak.section_title ?? "",
			points: [],
		};
		if (
			weak.knowledge_point_name &&
			!entry.points.includes(weak.knowledge_point_name)
		)
			entry.points.push(weak.knowledge_point_name);
		bySection.set(weak.section_id, entry);
	}
	return { questions, sections: [...bySection.values()] };
}

/** 成绩区看哪一章：测验没过看当前章，否则看序号最大的已通过章。 */
export function reviewChapter(
	progress: CourseProgress | null,
	retry: boolean,
): ChapterProgressRow | null {
	const chapters = progress?.chapters ?? [];
	if (retry) return chapters.find((c) => c.state === "available") ?? null;
	return chapters.filter((c) => c.state === "passed").at(-1) ?? null;
}

function useChapterLoss(
	token: string | null,
	courseId: string | null,
	chapter: ChapterProgressRow | null,
): ChapterLoss | null {
	const chapterId = chapter?.attempted ? chapter.chapterId : null;
	const [loss, setLoss] = useState<{ key: string; value: ChapterLoss } | null>(
		null,
	);
	const key = `${courseId}|${chapterId}`;
	useEffect(() => {
		if (!token || !courseId || !chapterId) return;
		let cancelled = false;
		fetchForestQuizSession(token, courseId, chapterId)
			.then((session) => {
				const ids = session.quiz?.questions.map((q) => q.question_id) ?? [];
				const value = chapterLoss(
					session.latest_attempt?.grading_result,
					ids,
					session.weaknesses,
				);
				if (!cancelled) setLoss({ key, value });
			})
			.catch(() => {
				/* 拿不到批改就不显示这一块 */
			});
		return () => {
			cancelled = true;
		};
	}, [token, courseId, chapterId, key]);
	return loss?.key === key ? loss.value : null;
}

const leafUrl = (courseId: string, sectionId?: string) =>
	`/leaf/${encodeURIComponent(courseId)}${sectionId ? `?section_id=${encodeURIComponent(sectionId)}` : ""}`;
function SectionRows({
	courseId,
	loss,
}: {
	courseId: string;
	loss: ChapterLoss;
}) {
	return (
		<ol className="cn-review-list">
			{loss.sections.map((section) => (
				<li key={section.id}>
					<span className="cn-review-key">{section.id}</span>
					<div>
						<b>{section.title || `${section.id} 小节`}</b>
						{section.points.length > 0 && (
							<p className="stage-note">
								失分知识点：{section.points.join("、")}
							</p>
						)}
					</div>
					<Link className="cn-link" to={leafUrl(courseId, section.id)}>
						重读 {section.id}
					</Link>
				</li>
			))}
		</ol>
	);
}

function QuestionRows({
	courseId,
	chapterId,
	loss,
}: {
	courseId: string;
	chapterId: string;
	loss: ChapterLoss;
}) {
	return (
		<ol className="cn-review-list">
			{loss.questions.map((question) => (
				<li key={question.index}>
					<span className="cn-review-key">{question.index}</span>
					<div>
						<b>
							第 {question.index} 题 · 扣 {question.lost} 分
						</b>
						{question.feedback && (
							<p className="stage-note cn-review-feedback">
								{question.feedback}
							</p>
						)}
					</div>
					<Link className="cn-link" to={quizReviewUrl(courseId, chapterId)}>
						查看批改
					</Link>
				</li>
			))}
		</ol>
	);
}

/** 在学态：最近一次测验的扣分题；小节能对上时按小节写“重读 1.3”。没有扣分就不渲染。 */
function LossReview({
	token,
	courseId,
	chapter,
}: {
	token: string | null;
	courseId: string;
	chapter: ChapterProgressRow;
}) {
	const loss = useChapterLoss(token, courseId, chapter);
	if (!loss || (loss.questions.length === 0 && loss.sections.length === 0))
		return null;
	const count = loss.questions.length;
	return (
		<section className="cn-review" id="chapter-review" data-travel-part="">
			<p className="stage-eyebrow">
				{chapter.label}测验扣分题{count > 0 ? `（${count} 题）` : ""}
			</p>
			{loss.sections.length > 0 ? (
				<SectionRows courseId={courseId} loss={loss} />
			) : (
				<QuestionRows
					courseId={courseId}
					chapterId={chapter.chapterId}
					loss={loss}
				/>
			)}
			{loss.sections.length > 0 && count > 0 && (
				<Link
					className="cn-link"
					to={quizReviewUrl(courseId, chapter.chapterId)}
				>
					查看批改（{count} 题扣分）
				</Link>
			)}
		</section>
	);
}

/** 学完态：每章一格，写最高分和批改入口。 */
function ScoreReview({
	courseId,
	progress,
	passing,
}: {
	courseId: string;
	progress: CourseProgress;
	passing: number;
}) {
	return (
		<section
			className="cn-review cn-review--scores"
			id="chapter-review"
			data-travel-part=""
		>
			<p className="stage-eyebrow">章节测验成绩 · 通过线 {passing} 分</p>
			<ol className="cn-review-list">
				{progress.chapters.map((chapter) => (
					<li key={chapter.chapterId}>
						<span className="cn-review-key">{chapter.bestScore}</span>
						<div>
							<b>
								{chapter.label} {chapter.title}
							</b>
							<p className="stage-note">最高分</p>
						</div>
						<Link
							className="cn-link"
							to={quizReviewUrl(courseId, chapter.chapterId)}
						>
							查看批改
						</Link>
					</li>
				))}
			</ol>
		</section>
	);
}

/** 首屏下面的成绩区：在学看扣分题，学完看各章成绩。 */
export function ChapterReview({
	token,
	focus,
	data,
}: PageFocus & { token: string | null }) {
	const courseId = focus?.courseId;
	if (!focus || !data?.progress || !courseId) return null;
	if (focus.kind === "done")
		return (
			<ScoreReview
				courseId={courseId}
				progress={data.progress}
				passing={data.records[0]?.passing_score ?? DEFAULT_PASSING_SCORE}
			/>
		);
	const chapter = reviewChapter(data.progress, focus.kind === "retry-quiz");
	if (!chapter) return null;
	return (
		<LossReview
			key={`${courseId}:${chapter.chapterId}`}
			token={token}
			courseId={courseId}
			chapter={chapter}
		/>
	);
}
