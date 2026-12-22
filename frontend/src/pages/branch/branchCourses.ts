import { profileYearIdFromCurrentGrade } from "../../lib/profileContract";
import type { BranchCourseNode } from "../../types/branch";

export const YEAR_ORDER = [
	"year_1",
	"year_2",
	"year_3",
	"year_4",
	"year_5",
] as const;

export const YEAR_LABELS = {
	year_1: "大一",
	year_2: "大二",
	year_3: "大三",
	year_4: "大四",
	year_5: "大五",
} as const;

export type YearId = keyof typeof YEAR_LABELS;
export type StageSlot = "left" | "center" | "right";

export interface LoadOverviewOptions {
	background?: boolean;
	shouldIgnore?: () => boolean;
}

export interface StageCourse {
	slot: StageSlot;
	course: BranchCourseNode;
}

export interface StageCourseSet {
	left: BranchCourseNode | null;
	center: BranchCourseNode | null;
	right: BranchCourseNode | null;
}

export function statusLabel(status: BranchCourseNode["status"]): string {
	switch (status) {
		case "completed":
			return "已完成";
		case "current":
			return "进行中";
		default:
			return "未开放";
	}
}

export function focusLabel(status: BranchCourseNode["status"]): string {
	switch (status) {
		case "completed":
			return "已完成";
		case "current":
			return "当前焦点";
		default:
			return "未开放";
	}
}

export function iconLabel(status: BranchCourseNode["status"]): string {
	switch (status) {
		case "completed":
			return "completed";
		case "current":
			return "current";
		default:
			return "locked";
	}
}

export function courseSourceLabel(course: BranchCourseNode): string {
	return course.is_custom === true ? "培养方案" : "为你规划";
}

export function defaultFocusCourseId(
	courses: BranchCourseNode[],
	currentCourseId: string | null,
): string | null {
	if (courses.length === 0) {
		return null;
	}

	const currentIndex = courses.findIndex(
		(course) => course.status === "current",
	);
	const currentCourseIndex = currentCourseId
		? courses.findIndex((course) => course.course_node_id === currentCourseId)
		: -1;
	const firstOutlinedIndex = courses.findIndex((course) => course.has_outline);
	const focusIndex =
		currentIndex >= 0
			? currentIndex
			: currentCourseIndex >= 0
				? currentCourseIndex
				: firstOutlinedIndex >= 0
					? firstOutlinedIndex
					: 0;

	return courses[focusIndex]?.course_node_id ?? null;
}

export function resolveFocusIndex(
	courses: BranchCourseNode[],
	currentCourseId: string | null,
	focusedCourseId: string | null,
): number {
	if (focusedCourseId) {
		const focusedIndex = courses.findIndex(
			(course) => course.course_node_id === focusedCourseId,
		);
		if (focusedIndex >= 0) {
			return focusedIndex;
		}
	}

	const fallbackCourseId = defaultFocusCourseId(courses, currentCourseId);
	return fallbackCourseId
		? courses.findIndex((course) => course.course_node_id === fallbackCourseId)
		: -1;
}

export function pickStageCourses(
	courses: BranchCourseNode[],
	currentCourseId: string | null,
	focusedCourseId: string | null,
): StageCourse[] {
	if (courses.length === 0) {
		return [];
	}

	const focusIndex = resolveFocusIndex(
		courses,
		currentCourseId,
		focusedCourseId,
	);
	if (focusIndex < 0) {
		return [];
	}

	const stageCourses: StageCourse[] = [];
	const leftCourse = focusIndex > 0 ? courses[focusIndex - 1] : null;
	const centerCourse = courses[focusIndex] ?? null;
	const rightCourse =
		focusIndex < courses.length - 1 ? courses[focusIndex + 1] : null;

	if (leftCourse) {
		stageCourses.push({ slot: "left", course: leftCourse });
	}
	if (centerCourse) {
		stageCourses.push({ slot: "center", course: centerCourse });
	}
	if (rightCourse) {
		stageCourses.push({ slot: "right", course: rightCourse });
	}

	return stageCourses;
}

/** 路径课程按顺序解锁；班级培养方案的课程另算，免得和首页"已学完 x / n 门"对不上。 */
export function stageLabel(courses: BranchCourseNode[]): string {
	const program = courses.filter((course) => course.is_custom === true).length;
	const path = courses.length - program;
	if (program === 0) {
		return `这一学年共 ${path} 门课程，按顺序一门门解锁。`;
	}
	if (path === 0) {
		return `这一学年有 ${program} 门班级培养方案课程。`;
	}
	return `这一学年为你规划了 ${path} 门课程，按顺序解锁；另有 ${program} 门班级培养方案课程。`;
}

export function railAriaLabel(
	gradeName: string,
	index: number,
	course: BranchCourseNode,
): string {
	const source = courseSourceLabel(course);
	return `${gradeName}第 ${index + 1} 门课程（${source}）：${course.course_or_chapter_theme}，${statusLabel(course.status)}`;
}

export function toStageCourseSet(stageCourses: StageCourse[]): StageCourseSet {
	let left: BranchCourseNode | null = null;
	let center: BranchCourseNode | null = null;
	let right: BranchCourseNode | null = null;

	for (const item of stageCourses) {
		if (item.slot === "left") {
			left = item.course;
		} else if (item.slot === "center") {
			center = item.course;
		} else {
			right = item.course;
		}
	}

	return { left, center, right };
}

export function getCourseCoordinate(
	courseId: string,
	coursesList: BranchCourseNode[],
	focusedId: string | null,
	currentId: string | null,
): { x: number; y: number } {
	const stageCourses = pickStageCourses(coursesList, currentId, focusedId);
	const stage = toStageCourseSet(stageCourses);
	if (stage.left?.course_node_id === courseId) return { x: 100, y: 200 };
	if (stage.center?.course_node_id === courseId) return { x: 500, y: 250 };
	if (stage.right?.course_node_id === courseId) return { x: 900, y: 300 };
	const idx = coursesList.findIndex((c) => c.course_node_id === courseId);
	const focusIdx = resolveFocusIndex(coursesList, currentId, focusedId);
	if (idx < focusIdx) return { x: -100, y: 200 };
	return { x: 1100, y: 300 };
}

export function generateBezierConnectionPath(
	fromPt: { x: number; y: number },
	toPt: { x: number; y: number },
): string {
	const cp1 = { x: fromPt.x + (toPt.x - fromPt.x) * 0.5, y: fromPt.y };
	const cp2 = { x: fromPt.x + (toPt.x - fromPt.x) * 0.5, y: toPt.y };
	return `M ${fromPt.x} ${fromPt.y} C ${cp1.x} ${cp1.y}, ${cp2.x} ${cp2.y}, ${toPt.x} ${toPt.y}`;
}

export function yearIdFromProfileGrade(currentGrade: string): YearId | null {
	return profileYearIdFromCurrentGrade(currentGrade);
}

/** 聚焦课程与其父课程、先修课程之间的高亮连线（每门先修只连一次）。 */
export function highlightPathsFor(
	focusedCourseId: string | null,
	courses: BranchCourseNode[],
	currentCourseId: string | null,
): { d: string; key: string }[] {
	if (!focusedCourseId) return [];
	const focusedCourse = courses.find(
		(c) => c.course_node_id === focusedCourseId,
	);
	if (!focusedCourse) return [];
	const sources = [
		...(focusedCourse.parent_preset_id ? [focusedCourse.parent_preset_id] : []),
		...(focusedCourse.prerequisite_ids ?? []),
	];
	const point = (id: string) =>
		getCourseCoordinate(id, courses, focusedCourseId, currentCourseId);
	return [...new Set(sources)].map((from) => ({
		d: generateBezierConnectionPath(point(from), point(focusedCourseId)),
		key: `highlight-path-${from}-${focusedCourseId}`,
	}));
}
