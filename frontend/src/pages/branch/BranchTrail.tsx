import { motion } from "framer-motion";
import { Check, ChevronLeft, ChevronRight, Lock } from "lucide-react";
import { type CSSProperties, type ReactNode, useMemo, useState } from "react";
import { CoverArt, coverSeed } from "../../components/brand/CoverArt";
import { courseMarkOf } from "../../components/brand/courseMark";
import { PathStart } from "../../components/learning/PathStart";
import { Button } from "../../components/ui/Button";
import { BRANCH_PATH_ANCHOR } from "../../lib/ai-action";
import { useVerb } from "../../lib/motion";
import { anchorProps } from "../../lib/presence";
import { GENERAL_SOURCE_LABEL } from "../../lib/sourceMode";
import type { BranchCourseNode } from "../../types/branch";
import { PROGRAM_ONLY_REASON } from "../courses/catalogData";
import {
	defaultFocusCourseId,
	railAriaLabel,
	stageLabel,
} from "./branchCourses";
import { TrailLine } from "./TrailLine";
import "./branch-trail.css";

type TrailStyle = CSSProperties & Record<`--${string}`, number>;

/** 之字形：每门课相对中线的横向偏移（单位：格），8 门一个来回（借鉴 Brilliant 课程路径）。 */
const ZIGZAG = [0, 1, 1.6, 1, 0, -1, -1.6, -1];

function isOpen(course: BranchCourseNode) {
	return course.status === "completed" || course.status === "current";
}

/** 自定义课程的前置课学完了，它就算“正在学”（与旧舞台同一条规则）。 */
function resolveCourses(
	courses: BranchCourseNode[],
	allCourses: BranchCourseNode[],
): BranchCourseNode[] {
	return courses.map((course) => {
		if (!course.is_custom || !course.parent_preset_id || course.program_only)
			return course;
		const parent = allCourses.find(
			(item) => item.course_node_id === course.parent_preset_id,
		);
		return parent?.status === "completed" && course.status === "locked"
			? { ...course, status: "current" as const }
			: course;
	});
}

/** 学期写成“第 N 学期”；没有学期信息时不编造，按来源分段。 */
function unitLabel(course: BranchCourseNode, gradeName: string): string {
	if (course.is_custom) return "班级培养方案";
	const scope = course.time_arrangement?.semester_scope?.trim();
	if (!scope) return `${gradeName} · 为你规划`;
	return /^\d+$/.test(scope) ? `第 ${scope} 学期` : scope;
}

/** 按学期（或来源）分段：相邻且同段的课排在一条横幅下面。 */
function groupByUnit(courses: BranchCourseNode[], gradeName: string) {
	const groups: { label: string; items: BranchCourseNode[] }[] = [];
	for (const course of courses) {
		const label = unitLabel(course, gradeName);
		const last = groups.at(-1);
		if (last && last.label === label) last.items.push(course);
		else groups.push({ label, items: [course] });
	}
	return groups;
}

function statusText(course: BranchCourseNode) {
	if (course.status === "completed") return "已学完";
	if (course.status === "current") return "正在学";
	return course.program_only ? "未排进路径" : "待解锁";
}

function CourseDetail({
	course,
	index,
	previous,
	onOpen,
	onAddToPath,
	coachmark,
	total,
	direction,
	onStep,
}: {
	course: BranchCourseNode;
	index: number;
	previous: BranchCourseNode | null;
	onOpen: (course: BranchCourseNode) => void;
	onAddToPath: (courseName: string) => void;
	/** 这一年一共几门：页脚写“2 / 8”，上一门 / 下一门在头尾时停用 */
	total: number;
	/** 换课的方向：往后翻是 1，往前翻是 -1。正文从这一侧滑进来 */
	direction: number;
	onStep: (delta: number) => void;
	/** 刚生成路径时，在“进入学习”上方提示一次；点掉即关闭 */
	coachmark?: (() => void) | null;
}) {
	const time = course.time_arrangement;
	const points = course.key_points?.length ?? 0;
	const mark = courseMarkOf(course.course_node_id);
	const reveal = useVerb("reveal");
	return (
		<article
			className="trail-detail"
			data-status={course.status}
			data-travel-card={`course:${course.course_node_id}`}
		>
			<CoverArt
				className="trail-detail-art"
				tone={course.status === "locked" ? "mist" : mark.tone}
				seed={coverSeed(course.course_node_id)}
			>
				<motion.span
					key={course.course_node_id}
					className="trail-detail-mark"
					initial={reveal.pose({ opacity: 0, rotate: -24, scale: 0.8 })}
					animate={{ opacity: 1, rotate: 0, scale: 1 }}
					transition={reveal.enter}
				>
					<mark.icon aria-hidden="true" />
				</motion.span>
			</CoverArt>
			<motion.div
				key={course.course_node_id}
				className="trail-detail-body"
				initial={reveal.pose({ opacity: 0, x: direction * 28 })}
				animate={{ opacity: 1, x: 0 }}
				transition={reveal.enter}
			>
				<p className="trail-detail-kicker">
					{statusText(course)}
					{course.is_custom ? " · 培养方案" : ""}
				</p>
				<h2
					className="trail-detail-title"
					data-travel-key={`course:${course.course_node_id}`}
				>
					{course.course_or_chapter_theme}
				</h2>
				{course.course_goal && (
					<p className="trail-detail-goal">{course.course_goal}</p>
				)}
				<ul className="trail-detail-meta">
					{time?.semester_scope && <li>{time.semester_scope}</li>}
					{time?.duration && <li>{time.duration}</li>}
					{points > 0 && <li>{points} 个要点</li>}
					{course.source_mode === "general" && <li>{GENERAL_SOURCE_LABEL}</li>}
				</ul>
				{coachmark && isOpen(course) && (
					<button type="button" className="trail-coachmark" onClick={coachmark}>
						点击此处，开启第一章学习
					</button>
				)}
				{course.program_only ? (
					<>
						<p className="trail-detail-locked" role="status">
							{PROGRAM_ONLY_REASON}
						</p>
						<Button
							variant="secondary"
							onClick={() => onAddToPath(course.course_or_chapter_theme)}
						>
							加入学习路径
						</Button>
					</>
				) : isOpen(course) ? (
					<Button variant="primary" onClick={() => onOpen(course)}>
						{course.status === "completed" ? "回顾这门课" : "进入学习"}
					</Button>
				) : (
					<p className="trail-detail-locked" role="status">
						<Lock size={14} aria-hidden="true" />
						{previous
							? `学完「${previous.course_or_chapter_theme}」后解锁`
							: "完成前面的课程后解锁"}
					</p>
				)}
			</motion.div>
			<nav className="trail-detail-pager" aria-label="切换课程">
				<button
					type="button"
					className="trail-detail-step"
					aria-label="上一门课程"
					disabled={index <= 0}
					onClick={() => onStep(-1)}
				>
					<ChevronLeft aria-hidden="true" />
				</button>
				<span className="trail-detail-count">
					<strong>{index + 1}</strong> / {total}
				</span>
				<button
					type="button"
					className="trail-detail-step"
					aria-label="下一门课程"
					disabled={index >= total - 1}
					onClick={() => onStep(1)}
				>
					<ChevronRight aria-hidden="true" />
				</button>
			</nav>
		</article>
	);
}

/**
 * 繁枝 demo：Brilliant 课程页的版式。
 * 左边固定一张选中课程的卡（立体图标、课名、目标、学期与学时、进入按钮），
 * 右边按学期分段的之字形课程路径：学完的打勾，正在学的发光，没解锁的发灰。
 */
export function BranchTrail({
	gradeName,
	courses,
	currentCourseId,
	allCourses = [],
	onOpenCourse,
	onAddToPath,
	notice,
	grown = 0,
	showCoachmark = false,
	onCloseCoachmark,
	yearSwitch,
}: {
	/** 年级切换放进页头右侧，和标题同一行（借鉴 Brilliant 课程页的页头） */
	yearSwitch?: ReactNode;
	grown?: number;
	showCoachmark?: boolean;
	onCloseCoachmark?: () => void;
	gradeName: string;
	courses: BranchCourseNode[];
	currentCourseId: string | null;
	allCourses?: BranchCourseNode[];
	onOpenCourse: (course: BranchCourseNode) => void;
	onAddToPath: (courseName: string) => void;
	/** 标题下的一行提示，例如培养方案没有加载出来。 */
	notice?: ReactNode;
}) {
	const resolved = useMemo(
		() => resolveCourses(courses, allCourses),
		[courses, allCourses],
	);
	const [focusedId, setFocusedIdRaw] = useState<string | null>(null);
	const [direction, setDirection] = useState(0);
	const activeId =
		focusedId && resolved.some((c) => c.course_node_id === focusedId)
			? focusedId
			: defaultFocusCourseId(resolved, currentCourseId);
	const activeIndex = resolved.findIndex((c) => c.course_node_id === activeId);
	const active = resolved[activeIndex] ?? null;
	/** 选中另一门课：记下是往前还是往后，详情从那一侧滑进来 */
	const setFocusedId = (id: string) => {
		const next = resolved.findIndex((c) => c.course_node_id === id);
		setDirection(next >= activeIndex ? 1 : -1);
		setFocusedIdRaw(id);
	};
	const step = (delta: number) => {
		const next = resolved[activeIndex + delta];
		if (next) setFocusedId(next.course_node_id);
	};

	if (resolved.length === 0) {
		return (
			<div className="trail-empty">
				{yearSwitch && <div className="trail-switch">{yearSwitch}</div>}
				<PathStart title="这个年级还没有课程路径" />
			</div>
		);
	}

	let order = -1;
	const hasPath = resolved.some((course) => !course.program_only);
	return (
		<section className="trail" aria-label={`${gradeName}课程路径`}>
			<header className="trail-head">
				<div>
					<h1 className="trail-title">你的路径</h1>
					<p className="trail-caption">{stageLabel(resolved)}</p>
					{notice}
				</div>
				{yearSwitch && <div className="trail-switch">{yearSwitch}</div>}
			</header>
			{!hasPath && <PathStart title="这个年级还没有学习路径" />}
			<div className="trail-grid">
				<div className="trail-side">
					{active && (
						<CourseDetail
							course={active}
							index={activeIndex}
							previous={resolved[activeIndex - 1] ?? null}
							onOpen={onOpenCourse}
							onAddToPath={onAddToPath}
							total={resolved.length}
							direction={direction}
							onStep={step}
							coachmark={
								showCoachmark && active.status === "current"
									? (onCloseCoachmark ?? (() => undefined))
									: null
							}
						/>
					)}
				</div>
				<div
					key={grown}
					className="trail-path"
					data-grown={grown > 0 ? grown : undefined}
					{...anchorProps(BRANCH_PATH_ANCHOR)}
				>
					{groupByUnit(resolved, gradeName).map((group) => (
						<div className="trail-unit" key={`${group.label}-${order}`}>
							<UnitBanner label={group.label} items={group.items} />
							<ol className="trail-stops">
								<TrailLine
									walked={walkedCount(group.items)}
									layoutKey={group.items
										.map((c) => `${c.course_node_id}:${c.status}`)
										.join("|")}
								/>
								{group.items.map((course) => {
									order += 1;
									const index = order;
									const selected = course.course_node_id === activeId;
									return (
										<li
											key={course.course_node_id}
											className="trail-stop"
											data-status={course.status}
											style={
												{
													"--x": ZIGZAG[index % ZIGZAG.length],
													"--i": index,
												} as TrailStyle
											}
										>
											<button
												type="button"
												className="trail-puck"
												aria-pressed={selected}
												aria-label={railAriaLabel(gradeName, index, course)}
												// 第一次点选中、在左侧看详情；再点一次已选中的课程直接进入学习
												onClick={() => {
													if (selected && isOpen(course)) onOpenCourse(course);
													else setFocusedId(course.course_node_id);
												}}
											>
												<PuckFace course={course} />
												{course.status === "completed" && (
													<span className="trail-puck-badge" aria-hidden="true">
														<Check size={12} />
													</span>
												)}
											</button>
											<span className="trail-stop-name" aria-hidden="true">
												{course.course_or_chapter_theme}
											</span>
											{course.status === "current" && (
												<span className="trail-stop-now" aria-hidden="true">
													正在学
												</span>
											)}
										</li>
									);
								})}
							</ol>
						</div>
					))}
				</div>
			</div>
		</section>
	);
}

/**
 * 关卡的脸（和萌芽学年路径同一种）：正在学的那门是课程色调的网格渐变封面加白色线条图标，
 * 其余是单色线条图标，颜色只表示学完 / 没解锁（在 CSS 里给）。
 */
function PuckFace({ course }: { course: BranchCourseNode }) {
	const mark = courseMarkOf(course.course_node_id);
	if (course.status !== "current")
		return <mark.icon className="trail-puck-icon" aria-hidden="true" />;
	return (
		<CoverArt
			className="trail-puck-cover"
			size="mark"
			tone={mark.tone}
			seed={coverSeed(course.course_node_id)}
		>
			<mark.icon className="trail-puck-cover-icon" aria-hidden="true" />
		</CoverArt>
	);
}

/** 小路的实线画到哪：学完的课程，再加上正在学的那一门（走到了它跟前）。 */
function walkedCount(items: BranchCourseNode[]): number {
	const done = items.filter((c) => c.status === "completed").length;
	return items.some((c) => c.status === "current") ? done + 1 : done;
}

/**
 * 学期段的单元头（借鉴 Duolingo 的单元横幅与 BoardUI 的分段进度）：
 * 网格渐变的底，大字段名，下面一条按课程分段的进度条，学完的段是实色。
 */
function UnitBanner({
	label,
	items,
}: {
	label: string;
	items: BranchCourseNode[];
}) {
	const done = items.filter((c) => c.status === "completed").length;
	return (
		<header className="trail-banner">
			<p className="trail-banner-title">{label}</p>
			<p className="trail-banner-count">
				已学完 <strong>{done}</strong> / {items.length} 门
			</p>
			<ol className="trail-banner-segments" aria-hidden="true">
				{items.map((course) => (
					<li key={course.course_node_id} data-state={course.status} />
				))}
			</ol>
		</header>
	);
}
