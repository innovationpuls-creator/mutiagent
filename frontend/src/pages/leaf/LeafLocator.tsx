import { memo } from "react";
import { useNavigate } from "react-router-dom";
import type { LeafCourseResponse, LeafSection } from "../../types/leaf";
import { getLeafSectionLabel } from "./leafContentParser";
import { buildLeafLocator, chapterQuizState } from "./leafOpenerModel";

const TICK_STATE_TEXT = {
	current: "正在读",
	ready: "已有内容",
	empty: "还没有内容",
} as const;

interface LeafLocatorProps {
	response: LeafCourseResponse;
	section: LeafSection;
	onOpenToc: () => void;
	onSelectSection: (sectionId: string) => void;
}

function quizPath(courseNodeId: string, chapterId: string): string {
	return `/forest/${encodeURIComponent(courseNodeId)}?chapter_id=${encodeURIComponent(chapterId)}`;
}

/**
 * 首屏下沿的一行定位：本章目录、第 n / N 节、每节一格刻度（当前 / 已有内容 / 还没有内容）、下一节。
 * 本章最后一节时右端是章节测验（测验未解锁时不放）。
 */
export const LeafLocator = memo(function LeafLocator({
	response,
	section,
	onOpenToc,
	onSelectSection,
}: LeafLocatorProps) {
	const navigate = useNavigate();
	const locator = buildLeafLocator(response, section);
	if (!locator) return null;
	const { next, chapterId, chapterLabel } = locator;
	const quiz = next ? null : chapterQuizState(response, chapterId);
	return (
		<nav className="leaf-loc" aria-label="本章小节">
			<button
				type="button"
				className="leaf-link leaf-loc-toc"
				onClick={onOpenToc}
			>
				本章目录
			</button>
			<span className="leaf-loc-n">
				第 {locator.index} / {locator.total} 节
			</span>
			<ol className="leaf-loc-ticks">
				{locator.ticks.map((tick) => (
					<li
						key={tick.sectionId}
						data-state={tick.state}
						title={`${tick.label} ${tick.title}`}
					>
						<span className="sr-only">
							{tick.label} {TICK_STATE_TEXT[tick.state]}
						</span>
					</li>
				))}
			</ol>
			{next ? (
				<button
					type="button"
					className="leaf-link leaf-loc-next"
					onClick={() => onSelectSection(next.section_id)}
				>
					下一节 {getLeafSectionLabel(next.section_id)} ›
				</button>
			) : quiz && quiz.kind !== "locked" ? (
				<button
					type="button"
					className="leaf-link leaf-loc-next"
					onClick={() =>
						navigate(quizPath(response.course.course_node_id, chapterId))
					}
				>
					{chapterLabel}测验 ›
				</button>
			) : null}
		</nav>
	);
});
