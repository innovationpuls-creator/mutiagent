import { X } from "lucide-react";
import { useRef } from "react";
import { useNavigate } from "react-router-dom";
import { peekOriginElement, requestTurn, Surface } from "../../lib/motion";
import {
	ForestResultQuestions,
	reviewRows,
} from "../../pages/forest/ForestReview";
import {
	forestNextStep,
	formatClock,
	gradingSummary,
	passingScoreOf,
} from "../../pages/forest/forestResult";
import type {
	ForestQuizSession,
	ForestSubmitStreamDonePayload,
} from "../../types/forest";
import { Mascot } from "../brand/Mascot";
import { MarkdownRenderer } from "../markdown/MarkdownRenderer";
import { Button } from "../ui/Button";
import { useDialogAccessibility } from "../ui/useDialogAccessibility";
import "./forest-overlay.css";

interface ForestQuizOverlayProps {
	isOpen: boolean;
	onClose(): void;
	onRegenerate(): void;
	result: ForestSubmitStreamDonePayload;
	session: ForestQuizSession;
	questionIds: string[];
	origin: string;
}

export function ForestQuizOverlay({
	isOpen,
	onClose,
	onRegenerate,
	result,
	session,
	questionIds,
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
	const { attempt } = result;
	const { passed, score } = attempt;
	const next = forestNextStep({
		passed: passed || session.progress.state === "passed",
		courseNodeId: session.progress.course_node_id,
		chapterId: session.chapter.section_id,
		chapterTitle: session.chapter.title,
		courseTitle: session.course.course_or_chapter_theme,
		nextChapterId: result.next_unlocked_chapter_id,
		nextChapter: result.next_chapter,
		nextCourseId: result.next_course_id,
		nextCourseTitle:
			result.canopy_overview.courses.find(
				(course) => course.id === result.next_course_id,
			)?.title ?? null,
		weaknesses: result.weaknesses,
	});
	const submittedAt = formatClock(attempt.created_at);
	const highest = Math.max(score, session.progress.best_score);
	const summary = gradingSummary(attempt.grading_result);
	const rows = reviewRows(attempt, questionIds);
	const goTo = (url: string) => {
		onClose();
		if (url === "/canopy" && passed) requestTurn("chapter-complete");
		navigate(url);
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
			<Mascot
				className="forest-overlay-mascot"
				size="perch"
				mode={passed ? "happy" : "worried"}
				look="down"
				still
			/>
			<div className="forest-overlay-content">
				<div className="forest-overlay-main">
					<header>
						<p className="forest-overlay-kicker">
							已交卷{submittedAt && ` · ${submittedAt}`}
						</p>
						<p className="forest-overlay-score-title">
							<strong>{score}</strong>
							<span>/ 100 · {passed ? "已通过" : "未通过"}</span>
						</p>
						<p className="forest-overlay-meta">
							高于 {passingScoreOf(result.passing_score)} 分通过 · 本章最高{" "}
							{highest} 分
						</p>
					</header>
					<h2 className="forest-overlay-next">{next.say}</h2>
					{next.detail && <p className="forest-overlay-meta">{next.detail}</p>}
					<div className="forest-overlay-footer-actions">
						{next.actionTo && (
							<Button onClick={() => next.actionTo && goTo(next.actionTo)}>
								{next.actionLabel}
							</Button>
						)}
						{next.actionTo !== "/canopy" && (
							<Button variant="dark" onClick={() => goTo("/canopy")}>
								查看成森进度
							</Button>
						)}
						<Button variant="dark" onClick={onRegenerate}>
							换一套题重测
						</Button>
					</div>
				</div>
				{(summary || rows.length > 0) && (
					<section
						className="forest-overlay-breakdown forest-grading-body"
						aria-label="逐题批改"
					>
						<h3>{rows.length ? "逐题批改" : "批改摘要"}</h3>
						<ForestResultQuestions rows={rows} />
						{summary &&
							(rows.length ? (
								<details>
									<summary>查看完整批改</summary>
									<MarkdownRenderer content={summary} />
								</details>
							) : (
								<MarkdownRenderer content={summary} />
							))}
					</section>
				)}
			</div>
		</Surface>
	);
}
