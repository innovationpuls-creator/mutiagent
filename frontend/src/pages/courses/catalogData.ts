import type {
	BranchCourseNode,
	BranchOverview,
	BranchYear,
} from "../../types/branch";

const GRADE_ORDER = ["year_1", "year_2", "year_3", "year_4", "year_5"];

export interface GradeGroup {
	gradeId: string;
	gradeName: string;
	/** 这个年级的全部课程：为你规划的在前，班级培养方案的在后。 */
	courses: BranchCourseNode[];
	/** 学习路径规划的课程，按顺序解锁。 */
	path: BranchCourseNode[];
	/** 班级培养方案的课程：不参与顺序解锁，单独计数，免得和首页"已学完 x / n 门"对不上。 */
	program: BranchCourseNode[];
}

export const completedCount = (courses: BranchCourseNode[]) =>
	courses.filter((course) => course.status === "completed").length;

/** 按年级顺序分组；没有课程的年级不出现。 */
export function groupByGrade(overview: BranchOverview | null): GradeGroup[] {
	if (!overview) return [];
	const years = Object.entries(overview.years).sort(
		([a], [b]) => gradeRank(a) - gradeRank(b),
	);
	return years
		.filter(([, year]) => year.courses.length > 0)
		.map(([gradeId, year]: [string, BranchYear]) => {
			const path = year.courses.filter((course) => course.is_custom !== true);
			const program = year.courses.filter(
				(course) => course.is_custom === true,
			);
			return {
				gradeId,
				gradeName: year.grade_name,
				courses: [...path, ...program],
				path,
				program,
			};
		});
}

function gradeRank(gradeId: string) {
	const index = GRADE_ORDER.indexOf(gradeId);
	return index === -1 ? GRADE_ORDER.length : index;
}

/**
 * 正在学的课程：学习路径标出的当前课程优先；没有就取第一门可学未完成的，
 * 都完成了取第一门可学的。
 */
export function pickCurrentCourse(
	overview: BranchOverview | null,
): BranchCourseNode | null {
	const groups = groupByGrade(overview);
	const courses = groups.flatMap((group) => group.courses);
	for (const group of groups) {
		const id = overview?.years[group.gradeId]?.current_course_id;
		const marked = id
			? courses.find((course) => course.course_node_id === id)
			: undefined;
		if (marked && marked.status !== "locked") return marked;
	}
	const open = courses.filter((course) => course.status !== "locked");
	return (
		open.find((course) => course.status !== "completed") ?? open[0] ?? null
	);
}

export type CourseState = "completed" | "open" | "locked";

export function courseState(course: BranchCourseNode): CourseState {
	if (course.status === "completed") return "completed";
	if (course.status === "locked") return "locked";
	return "open";
}

export const COURSE_STATE_LABEL: Record<CourseState, string> = {
	completed: "已完成",
	open: "可学习",
	locked: "尚未解锁",
};

export const PROGRAM_ONLY_REASON =
	"来自班级培养方案，还没排进学习路径，暂时不能学习";

/** 锁定课程的解锁条件：列出还没完成的前置课程名。 */
export function lockReason(
	course: BranchCourseNode,
	all: BranchCourseNode[],
): string {
	if (course.program_only) return PROGRAM_ONLY_REASON;
	const pending = (course.prerequisite_ids ?? [])
		.map((id) => all.find((item) => item.course_node_id === id))
		.filter(
			(item): item is BranchCourseNode =>
				item !== undefined && item.status !== "completed",
		)
		.map((item) => `「${item.course_or_chapter_theme}」`);
	return pending.length > 0
		? `学完${pending.join("、")}后解锁`
		: "按路径顺序学完前面的课程后解锁";
}

/** 课程的学期与时长，例如“第 1 学期 · 6 周”；没有安排时返回空串。 */
export function courseSchedule(course: BranchCourseNode): string {
	const arrangement = course.time_arrangement;
	if (!arrangement) return "";
	const semester = /^\d+$/.test(arrangement.semester_scope)
		? `第 ${arrangement.semester_scope} 学期`
		: arrangement.semester_scope;
	return [semester, arrangement.duration].filter(Boolean).join(" · ");
}
