import type { ReactNode } from "react";
import type { ForestQuizSession } from "../../types/forest";
import { passingScoreOf } from "./forestResult";

interface ForestSheetProps {
	label: string;
	/** 有会话时眉题写章节、课程和通过线；加载中、加载失败时没有。 */
	session?: ForestQuizSession;
	/** 眉题右边：AI 助教入口（角色 + 一行说明）。 */
	entry?: ReactNode;
	/** 状态色调：测验没过时偏冷（文档 16 H4）。 */
	tone?: "warm" | "cool";
	/** 作答面之后的内容（AI 对话层、结果托盘）。 */
	aside?: ReactNode;
	children: ReactNode;
}

/** 眉题：第一章测验 · 课程名 · 高于 70 分通过。 */
function sheetEyebrow(session: ForestQuizSession) {
	return (
		<>
			{session.chapter.title}测验 · {session.course.course_or_chapter_theme} ·{" "}
			<em>高于 {passingScoreOf(session.passing_score)} 分通过</em>
		</>
	);
}

/**
 * 成林的版心：960 居中，四周露出光场；作答面上方只有一行眉题和 AI 入口，
 * 角色的下沿藏到作答面背后（和登录卡同一种栖法）。
 */
export function ForestSheet({
	label,
	session,
	entry,
	tone = "warm",
	aside,
	children,
}: ForestSheetProps) {
	return (
		<section className="forest-quiz-page" aria-label={label}>
			<div className="stage-tint" data-tone={tone} aria-hidden="true" />
			<div className="forest-sheet">
				<header className="forest-sheet-head" data-entry={Boolean(entry)}>
					{session && (
						<h1 className="stage-eyebrow forest-sheet-title">
							{sheetEyebrow(session)}
						</h1>
					)}
					{entry}
				</header>
				{children}
				{aside}
			</div>
		</section>
	);
}
