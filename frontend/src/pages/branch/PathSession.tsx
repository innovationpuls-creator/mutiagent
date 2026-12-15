import { useEffect, useMemo, useState } from "react";
import { BRANCH_PATH_ANCHOR } from "../../lib/ai-action";
import { useMotionTier } from "../../lib/motion";
import { anchorProps } from "../../lib/presence";
import type { BranchCourseNode } from "../../types/branch";
import { VineCanvas } from "./BranchStageArt";
import { BranchYearRail } from "./BranchYearRail";
import {
	defaultFocusCourseId,
	highlightPathsFor,
	pickStageCourses,
	railAriaLabel,
	stageLabel,
	toStageCourseSet,
} from "./branchCourses";
import { CenterCourseCard, SideCourseCard } from "./StageCourseCard";

export function PathSession({
	gradeName,
	courses,
	currentCourseId,
	onOpenCourse,
	showCoachmark,
	onCloseCoachmark,
	allCourses = [],
	grown = 0,
}: {
	gradeName: string;
	courses: BranchCourseNode[];
	currentCourseId: string | null;
	onOpenCourse: (course: BranchCourseNode) => void;
	showCoachmark?: boolean;
	onCloseCoachmark?: () => void;
	allCourses?: BranchCourseNode[];
	/** 新路径生成后递增：舞台上的课程在原位长出一次（M6 路径原地生长）。 */
	grown?: number;
}) {
	const ambient = useMotionTier() === "full";

	const resolvedCourses = useMemo(() => {
		return courses.map((c) => {
			if (c.is_custom && c.parent_preset_id) {
				const parent = allCourses.find(
					(pc) => pc.course_node_id === c.parent_preset_id,
				);
				if (parent && parent.status === "completed" && c.status === "locked") {
					return { ...c, status: "current" as const };
				}
			}
			return c;
		});
	}, [courses, allCourses]);

	const [focusedCourseId, setFocusedCourseId] = useState<string | null>(() =>
		defaultFocusCourseId(resolvedCourses, currentCourseId),
	);
	// 记住点的是哪门未开放课程，提示文案按当前数据推出：后台刷新课程不会把提示冲掉，
	// 课程解锁或不在列表里时提示自然消失。
	const [lockedHintCourseId, setLockedHintCourseId] = useState<string | null>(
		null,
	);
	const lockedHintCourse = resolvedCourses.find(
		(course) =>
			course.course_node_id === lockedHintCourseId &&
			course.status !== "completed" &&
			course.status !== "current",
	);
	const lockedCourseHint = lockedHintCourse
		? `「${lockedHintCourse.course_or_chapter_theme}」还未开放，先完成前面的课程。`
		: null;

	useEffect(() => {
		const nextDefaultFocusCourseId = defaultFocusCourseId(
			resolvedCourses,
			currentCourseId,
		);
		setFocusedCourseId((currentFocusedCourseId) => {
			if (
				currentFocusedCourseId &&
				resolvedCourses.some(
					(course) => course.course_node_id === currentFocusedCourseId,
				)
			) {
				return currentFocusedCourseId;
			}
			return nextDefaultFocusCourseId;
		});
	}, [resolvedCourses, currentCourseId]);

	useEffect(() => {
		if (!showCoachmark || !onCloseCoachmark) return undefined;

		const handleWindowClick = () => {
			onCloseCoachmark();
		};

		const timer = setTimeout(() => {
			window.addEventListener("click", handleWindowClick);
		}, 10);

		return () => {
			clearTimeout(timer);
			window.removeEventListener("click", handleWindowClick);
		};
	}, [showCoachmark, onCloseCoachmark]);

	const stageCourses = pickStageCourses(
		resolvedCourses,
		currentCourseId,
		focusedCourseId,
	);
	const stage = toStageCourseSet(stageCourses);

	function courseIndex(course: BranchCourseNode): number {
		return resolvedCourses.findIndex(
			(item) => item.course_node_id === course.course_node_id,
		);
	}

	function courseButtonLabel(course: BranchCourseNode): string {
		return railAriaLabel(gradeName, courseIndex(course), course);
	}

	function handleCourseClick(course: BranchCourseNode): void {
		if (showCoachmark && onCloseCoachmark) {
			onCloseCoachmark();
		}
		if (focusedCourseId !== course.course_node_id) {
			setFocusedCourseId(course.course_node_id);
			setLockedHintCourseId(course.course_node_id);
			return;
		}
		setLockedHintCourseId(course.course_node_id);
		if (course.status === "completed" || course.status === "current") {
			onOpenCourse(course);
		}
	}

	const highlightPaths = useMemo(
		() => highlightPathsFor(focusedCourseId, resolvedCourses, currentCourseId),
		[focusedCourseId, resolvedCourses, currentCourseId],
	);

	return (
		<section className="branch-session" aria-label={`${gradeName}课程路径`}>
			<div className="branch-session-header">
				<h1 className="branch-session-title">你的路径</h1>
				<p className="branch-session-subtitle">慢一点，你正在稳稳向前。</p>
				{resolvedCourses.length > 0 ? (
					<p className="branch-session-caption">
						{stageLabel(resolvedCourses)}
					</p>
				) : null}
			</div>

			<div className="branch-stage">
				{stageCourses.length > 0 ? (
					<div className="branch-stage-canvas">
						<VineCanvas ambient={ambient} highlightPaths={highlightPaths} />
						<div
							className="branch-stage-layout"
							{...anchorProps(BRANCH_PATH_ANCHOR)}
						>
							{stage.left ? (
								<SideCourseCard
									slot="left"
									course={stage.left}
									label={courseButtonLabel(stage.left)}
									focused={stage.left.course_node_id === focusedCourseId}
									grown={grown}
									onClick={handleCourseClick}
								/>
							) : null}
							{stage.center ? (
								<CenterCourseCard
									course={stage.center}
									label={courseButtonLabel(stage.center)}
									focused={stage.center.course_node_id === focusedCourseId}
									grown={grown}
									showCoachmark={showCoachmark}
									onCloseCoachmark={onCloseCoachmark}
									onClick={handleCourseClick}
								/>
							) : null}
							{stage.right ? (
								<SideCourseCard
									slot="right"
									course={stage.right}
									label={courseButtonLabel(stage.right)}
									focused={stage.right.course_node_id === focusedCourseId}
									grown={grown}
									onClick={handleCourseClick}
								/>
							) : null}
						</div>
					</div>
				) : (
					<div className="branch-stage-empty">
						<p className="branch-stage-empty-title">这个年级还没有课程路径</p>
						<span className="branch-stage-empty-text">
							生成课程后，这里会展示该年级自己的学习节奏。
						</span>
					</div>
				)}
			</div>

			<BranchYearRail
				courses={resolvedCourses}
				focusedCourseId={focusedCourseId}
				onFocus={(course) => {
					setFocusedCourseId(course.course_node_id);
					setLockedHintCourseId(course.course_node_id);
				}}
			/>

			{lockedCourseHint ? (
				<p className="branch-course-rail-hint" role="status">
					{lockedCourseHint}
				</p>
			) : null}
		</section>
	);
}
