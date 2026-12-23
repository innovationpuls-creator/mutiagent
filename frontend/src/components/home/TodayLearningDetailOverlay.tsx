import { X } from "lucide-react";
import { type RefObject, useEffect, useRef } from "react";
import { peekOriginElement, Surface } from "../../lib/motion";
import type { TodayLearning } from "../../types/profile";
import {
	getChildSections,
	getOrderedSections as getOrderedOutlineSections,
	getOutlineHours,
	getOutlineSummary,
	getReadableLearningSequence,
	getSectionDescription,
	getSectionHeading,
	getSectionLabel,
} from "../learning/courseKnowledgeHelpers";
import { StatusBadge } from "../ui/StatusBadge";
import { useDialogAccessibility } from "../ui/useDialogAccessibility";
import { type CourseProgress, nextStepText } from "./courseProgress";
import "./TodayLearningDetailOverlay.css";

export const TODAY_CARD_ORIGIN = "sprout-today-card";

interface TodayLearningDetailOverlayProps {
	isOpen: boolean;
	onClose: () => void;
	data: TodayLearning;
	/** 有章节进度时，下一步按真实进度写，不用路径生成时那句固定的 next_action。 */
	progress?: CourseProgress | null;
}

function progressStateLabel(
	progressState: NonNullable<
		TodayLearning["currentLearningCourse"]
	>["progress_state"],
): string {
	switch (progressState) {
		case "in_progress":
			return "进行中";
		case "completed":
			return "已完成";
	}
}

function renderList(items: string[]) {
	if (items.length === 0) {
		return <p className="today-detail-empty">等待课程 Agent 补充。</p>;
	}

	return (
		<ul>
			{items.map((item) => (
				<li key={item}>{item}</li>
			))}
		</ul>
	);
}

function renderOutlineSectionTree(
	sections: NonNullable<TodayLearning["currentCourseOutline"]>["sections"],
	parentId: string | null,
) {
	const children = getChildSections(sections, parentId);
	if (children.length === 0) {
		return null;
	}

	return (
		<div className="today-detail-outline-children">
			{children.map((section) => (
				<div className="today-detail-outline-child" key={section.section_id}>
					<strong>{getSectionHeading(section)}</strong>
					<p>{getSectionDescription(section)}</p>
					{section.key_knowledge_points.length > 0 &&
						renderList(section.key_knowledge_points)}
					{renderOutlineSectionTree(sections, section.section_id)}
				</div>
			))}
		</div>
	);
}

export function TodayLearningDetailOverlay({
	isOpen,
	onClose,
	data,
	progress = null,
}: TodayLearningDetailOverlayProps) {
	const closeRef = useRef<HTMLButtonElement>(null);
	const hasDetail = Boolean(
		data.currentCourseDetail && data.currentLearningCourse,
	);
	useDialogAccessibility({
		isOpen: isOpen && hasDetail,
		onClose,
		initialFocusRef: closeRef,
		returnFocus: () => peekOriginElement(TODAY_CARD_ORIGIN),
	});

	const shown = isOpen && hasDetail;
	useEffect(() => {
		if (shown) {
			document.documentElement.setAttribute("data-overlay-open", "true");
		}
		return () => {
			document.documentElement.removeAttribute("data-overlay-open");
		};
	}, [shown]);

	// 从今日学习卡升起，关闭时回到卡片（rise）。
	return (
		<Surface
			open={isOpen && hasDetail}
			origin={TODAY_CARD_ORIGIN}
			label="今日学习详情"
			scrimClassName="today-detail-portal"
			className="today-detail-panel"
			onDismiss={onClose}
		>
			{hasDetail ? (
				<TodayDetailBody
					data={data}
					progress={progress}
					onClose={onClose}
					closeRef={closeRef}
				/>
			) : null}
		</Surface>
	);
}

function TodayDetailBody({
	data,
	progress,
	onClose,
	closeRef,
}: {
	data: TodayLearning;
	progress: CourseProgress | null;
	onClose: () => void;
	closeRef: RefObject<HTMLButtonElement>;
}) {
	if (!data.currentCourseDetail || !data.currentLearningCourse) return null;
	const course = data.currentCourseDetail;
	const current = data.currentLearningCourse;
	const orderedSections = data.currentCourseOutline
		? getOrderedOutlineSections(data.currentCourseOutline)
		: [];
	const topLevelSections = orderedSections.filter(
		(section) => section.parent_section_id === null,
	);
	const learningSequence = data.currentCourseOutline
		? getReadableLearningSequence(data.currentCourseOutline)
		: course.learning_sequence;

	return (
		<>
			<header className="today-detail-header">
				<span>今日推荐 · 当前课程</span>
				<button
					ref={closeRef}
					type="button"
					onClick={onClose}
					aria-label="关闭今日学习详情"
				>
					<X size={16} aria-hidden="true" />
				</button>
			</header>

			<section className="today-detail-hero">
				<StatusBadge
					className="today-detail-status"
					surface="dark"
					tone={
						current.progress_state === "in_progress" ? "success" : "neutral"
					}
				>
					{progressStateLabel(current.progress_state)}
				</StatusBadge>
				<h2>{current.course_or_chapter_theme}</h2>
				{!current.current_focus.includes(current.course_or_chapter_theme) && (
					<strong>{current.current_focus}</strong>
				)}
				{(progress || current.next_action) && (
					<p className="next-action-tip">
						{progress ? nextStepText(progress) : current.next_action}
					</p>
				)}
			</section>

			<section className="today-detail-grid">
				<div className="today-detail-section">
					<h3>课程目标</h3>
					<p>{course.course_goal}</p>
				</div>

				<div className="today-detail-section">
					<h3>时间安排</h3>
					<p>
						{course.time_arrangement.semester_scope} ·{" "}
						{course.time_arrangement.duration}
					</p>
					<p className="sub-text">{course.time_arrangement.pace_reason}</p>
				</div>

				<div className="today-detail-section">
					<h3>重点</h3>
					{renderList(course.key_points)}
				</div>

				<div className="today-detail-section">
					<h3>难点</h3>
					{renderList(course.difficult_points)}
				</div>

				<div className="today-detail-section">
					<h3>推荐学习步骤</h3>
					{renderList(learningSequence)}
				</div>

				<div className="today-detail-section">
					<h3>验收标准</h3>
					{renderList(course.acceptance_criteria)}
				</div>

				{data.currentCourseOutline && (
					<>
						<div className="today-detail-section">
							<h3>课程大纲说明</h3>
							<p>{getOutlineSummary(data.currentCourseOutline)}</p>
							<p className="sub-text">
								预计总投入：{getOutlineHours(data.currentCourseOutline)}
							</p>
						</div>

						<div className="today-detail-section today-detail-section--wide">
							<h3>章节主线</h3>
							<div className="today-detail-outline-stack">
								{topLevelSections.map((section) => (
									<article
										className="today-detail-outline-card"
										key={section.section_id}
									>
										<div className="today-detail-outline-head">
											<span>{getSectionLabel(section.section_id)}</span>
											<div>
												<strong>{getSectionHeading(section)}</strong>
												<p>{getSectionDescription(section)}</p>
											</div>
										</div>
										{section.key_knowledge_points.length > 0 &&
											renderList(section.key_knowledge_points)}
										{renderOutlineSectionTree(
											orderedSections,
											section.section_id,
										)}
									</article>
								))}
							</div>
						</div>
					</>
				)}
			</section>

			<section className="today-detail-following">
				<h3>同年级完整学习路径</h3>
				{data.gradeCourses.length === 0 ? (
					<p className="today-detail-empty">等待学习路径 Agent 补充。</p>
				) : (
					<ol className="today-detail-grade-courses">
						{data.gradeCourses.map((item) => (
							<li
								key={item.course_node_id}
								className={
									item.course_node_id === current.course_node_id
										? "is-current"
										: undefined
								}
							>
								<span>{item.course_or_chapter_theme}</span>
								{item.course_node_id === current.course_node_id && (
									<small>当前课程</small>
								)}
							</li>
						))}
					</ol>
				)}
			</section>

			<section className="today-detail-following today-detail-following--subtle">
				<h3>同年级后续课程</h3>
				{data.followingCourses.length === 0 ? (
					<p className="today-detail-empty">当前年级后续课程已完成。</p>
				) : (
					<ol>
						{data.followingCourses.map((item) => (
							<li key={item.course_node_id}>{item.course_or_chapter_theme}</li>
						))}
					</ol>
				)}
			</section>
		</>
	);
}
