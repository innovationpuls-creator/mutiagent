import { ArrowRight, Check, Lock } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { CoverArt, coverSeed } from "../../components/brand/CoverArt";
import { courseMarkOf } from "../../components/brand/courseMark";
import { StatFigures } from "../../components/ui/StatFigures";
import { GENERAL_SOURCE_LABEL } from "../../lib/sourceMode";
import type { BranchCourseNode } from "../../types/branch";
import {
	COURSE_STATE_LABEL,
	completedCount,
	courseSchedule,
	courseState,
	type GradeGroup,
	lockReason,
} from "./catalogData";

/** 页头下的进度：两个大数字（借鉴 Apple Fitness 的摘要），正在学哪门交给下面的课程卡。 */
export function CatalogSummary({ groups }: { groups: GradeGroup[] }) {
	const path = groups.flatMap((group) => group.path);
	const program = groups.flatMap((group) => group.program);
	const stats = [
		["路径课程已学完", path],
		["培养方案已学完", program],
	].filter((stat): stat is [string, BranchCourseNode[]] => stat[1].length > 0);
	return (
		<StatFigures
			className="catalog-summary"
			items={stats.map(([label, list]) => ({
				key: label,
				label,
				value: completedCount(list),
				total: list.length,
				unit: "门",
			}))}
		/>
	);
}

/**
 * 课程学习页顶部：正在学的这门课（和繁枝的课程卡同一种样子，横过来）。
 * 左边文字和唯一的主按钮，右边一块按状态着色的插画区。
 */
export function CurrentCourseCard({ course }: { course: BranchCourseNode }) {
	const points = (course.key_points ?? []).slice(0, 3);
	const mark = courseMarkOf(course.course_node_id);
	const schedule = courseSchedule(course);
	const done = course.status === "completed";
	return (
		<section
			className="current-course"
			data-status={course.status}
			data-travel-card={`course:${course.course_node_id}`}
			aria-label="正在学习的课程"
		>
			<div className="current-course-body">
				<p className="current-course-overline">
					{done ? "已学完，可以回顾" : "正在学习"}
					{schedule && <span> · {schedule}</span>}
					{course.source_mode === "general" && (
						<span> · {GENERAL_SOURCE_LABEL}</span>
					)}
				</p>
				<h2 data-travel-key={`course:${course.course_node_id}`}>
					{course.course_or_chapter_theme}
				</h2>
				<p className="current-course-goal">{course.course_goal}</p>
				{points.length > 0 && (
					<ul className="current-course-points" aria-label="本课重点">
						{points.map((point) => (
							<li key={point}>{point}</li>
						))}
					</ul>
				)}
				<Link
					className="button button-primary current-course-cta"
					to={`/leaf/${encodeURIComponent(course.course_node_id)}`}
				>
					{done ? "回顾课程" : "继续学习"}
					<ArrowRight aria-hidden="true" />
				</Link>
			</div>
			<CoverArt
				className="current-course-art"
				tone={mark.tone}
				seed={coverSeed(course.course_node_id)}
			>
				<mark.icon aria-hidden="true" />
			</CoverArt>
		</section>
	);
}

/** 只标出“已完成”和“尚未解锁”；“可学习”是默认状态，不在每一行前面再点一个橙点。 */
function StateMark({ course }: { course: BranchCourseNode }) {
	const state = courseState(course);
	if (state === "open" || course.program_only) return null;
	return (
		<span className="course-card-state" data-state={state}>
			<span className="course-card-mark" aria-hidden="true">
				{state === "completed" ? (
					<Check />
				) : state === "locked" ? (
					<Lock />
				) : null}
			</span>
			{COURSE_STATE_LABEL[state]}
		</span>
	);
}

function CourseCard({
	course,
	all,
	selected,
	action,
}: {
	course: BranchCourseNode;
	all: BranchCourseNode[];
	selected: boolean;
	action: ReactNode;
}) {
	const state = courseState(course);
	const schedule = courseSchedule(course);
	const DiscIcon = courseMarkOf(course.course_node_id).icon;
	return (
		<li
			className="course-card"
			data-travel-card={`course:${course.course_node_id}`}
			data-state={state}
			data-selected={selected || undefined}
		>
			<span className="course-card-disc" aria-hidden="true">
				<DiscIcon aria-hidden="true" />
			</span>
			<div className="course-card-head">
				<StateMark course={course} />
				{schedule && <span className="course-card-schedule">{schedule}</span>}
				{course.source_mode === "general" && (
					<span className="course-card-schedule">{GENERAL_SOURCE_LABEL}</span>
				)}
			</div>
			<h3 data-travel-key={`course:${course.course_node_id}`}>
				{course.course_or_chapter_theme}
			</h3>
			<p className="course-card-goal">{course.course_goal}</p>
			<div className="course-card-foot">
				{state === "locked" && (
					<p className="course-card-lock">{lockReason(course, all)}</p>
				)}
				{(state !== "locked" || course.program_only) && action}
			</div>
		</li>
	);
}

/** 一个年级的课程：标题行写明进度，课程排成卡片网格。 */
export function GradeSection({
	group,
	all,
	selectedId = null,
	collapseLocked = false,
	renderAction,
}: {
	group: GradeGroup;
	all: BranchCourseNode[];
	selectedId?: string | null;
	/** 选择列表里锁定课程点不了：收进一行"还有 N 门未解锁"，不占地方。 */
	collapseLocked?: boolean;
	renderAction: (course: BranchCourseNode) => ReactNode;
}) {
	const headingId = `grade-${group.gradeId}`;
	const locked = collapseLocked
		? group.path.filter((course) => course.status === "locked")
		: [];
	const shownPath = group.path.filter((course) => !locked.includes(course));
	const grid = (courses: BranchCourseNode[], label: string) => (
		<ul className="course-grid" aria-label={label}>
			{courses.map((course) => (
				<CourseCard
					key={course.course_node_id}
					course={course}
					all={all}
					selected={selectedId === course.course_node_id}
					action={renderAction(course)}
				/>
			))}
		</ul>
	);
	return (
		<section className="grade-section" aria-labelledby={headingId}>
			<header className="grade-section-head">
				<h2 id={headingId}>{group.gradeName}</h2>
				{/* 每类一行：一列大字下面两行小字，不再挤成一句断在奇怪的地方 */}
				<ul className="grade-section-stats">
					{group.path.length > 0 && (
						<li>
							路径已学完 {completedCount(group.path)} / {group.path.length} 门
						</li>
					)}
					{group.program.length > 0 && (
						<li>
							培养方案已学完 {completedCount(group.program)} /{" "}
							{group.program.length} 门
						</li>
					)}
				</ul>
			</header>
			{shownPath.length > 0 &&
				grid(shownPath, `${group.gradeName}为你规划的课程`)}
			{locked.length > 0 && (
				<details className="locked-courses">
					<summary>
						<Lock aria-hidden="true" />
						还有 {locked.length} 门课程尚未解锁
					</summary>
					<ul>
						{locked.map((course) => (
							<li key={course.course_node_id}>
								<span>{course.course_or_chapter_theme}</span>
								<span>{lockReason(course, all)}</span>
							</li>
						))}
					</ul>
				</details>
			)}
			{group.program.length > 0 && (
				<div className="grade-program">
					<p className="grade-program-label">班级培养方案</p>
					{grid(group.program, `${group.gradeName}班级培养方案课程`)}
				</div>
			)}
		</section>
	);
}
