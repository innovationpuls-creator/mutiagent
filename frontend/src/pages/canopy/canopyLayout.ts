import type {
	CanopyCourseNode,
	CanopyCourseStatus,
	CanopyMilestone,
} from "../../types/canopy";

export interface SlotPoint {
	x: number;
	y: number;
}

export interface PositionedCourse extends CanopyCourseNode, SlotPoint {
	gradeLabel: string;
}

export interface CourseConnection {
	id: string;
	source: PositionedCourse;
	target: PositionedCourse;
}

/** 图谱画布（与 KnowledgeNetwork 的 viewBox 一致）和节点可用的区域。 */
export const NETWORK_VIEWBOX = { width: 900, height: 600 } as const;
/** 左右各留出半个课程名（10 个字）的宽度；上边只留出课程名的高度（标签在节点上方），不在标题下空一大块。 */
const AREA = { left: 110, right: 790, top: 76, bottom: 540 } as const;
const GRADE_ORDER = ["year_1", "year_2", "year_3", "year_4"];

const GRADE_LABELS: Record<string, string> = {
	year_1: "大一",
	year_2: "大二",
	year_3: "大三",
	year_4: "大四",
};

export const STAGE_LABELS: Record<number, string> = {
	1: "种子",
	2: "萌芽",
	3: "繁枝",
	4: "叶茂",
	5: "成林",
	6: "成森",
};

/** 成长阶段一共几阶（种子到成森）。 */
export const STAGE_COUNT = Object.keys(STAGE_LABELS).length;

export function statusLabel(status: CanopyCourseStatus): string {
	switch (status) {
		case "completed":
			return "已点亮";
		case "in_progress":
			return "生长中";
		default:
			return "锁定中";
	}
}

/** 课程名最多 10 个字：放大字号后，相邻两列的标签之间仍留有空隙。 */
export function truncateLabel(title: string): string {
	return title.length > 10 ? `${title.slice(0, 10)}…` : title;
}

/**
 * 按年级从左到右排列。列数按画布宽高比和课程总数定（课程多就多开几列），
 * 每个年级按课程数分到若干列；相邻列上下错开半格，连线不会叠成一条水平线。
 * 课程再多也不会重叠或被丢掉。
 */
export function mapCoursesToSlots(
	courses: CanopyCourseNode[],
): PositionedCourse[] {
	const columns = layoutColumns(courses);
	const rows = Math.max(1, ...columns.map((column) => column.length));
	const columnGap =
		columns.length > 1 ? (AREA.right - AREA.left) / (columns.length - 1) : 0;
	// 行距按"最长一列 + 错开的半格"铺满可用高度，节点不会挤在画布中间一条带里。
	const span = rows - 1 + (columns.length > 1 ? 0.5 : 0);
	const rowGap = span > 0 ? (AREA.bottom - AREA.top) / span : 0;
	return columns.flatMap((column, columnIndex) => {
		const x =
			columns.length > 1
				? AREA.left + columnGap * columnIndex
				: (AREA.left + AREA.right) / 2;
		const stagger = columnIndex % 2 === 0 ? 0 : rowGap / 2;
		// 满列从可用区的上沿排起（错开的列再下移半格），短列在满列的范围里居中；
		// 不再把整组节点放在画布正中，否则上下各空出半格。
		const top =
			rowGap > 0
				? AREA.top + ((rows - column.length) * rowGap) / 2
				: (AREA.top + AREA.bottom) / 2;
		return column.map((course, rowIndex) => ({
			...course,
			x: Math.round(x),
			y: Math.round(top + stagger + rowGap * rowIndex),
			gradeLabel: GRADE_LABELS[course.grade] ?? course.grade,
		}));
	});
}

function layoutColumns(courses: CanopyCourseNode[]): CanopyCourseNode[][] {
	const grades = GRADE_ORDER.map((grade) =>
		courses.filter((course) => course.grade === grade),
	).filter((group) => group.length > 0);
	const total = grades.reduce((sum, group) => sum + group.length, 0);
	if (total === 0) return [];
	const aspect = NETWORK_VIEWBOX.width / NETWORK_VIEWBOX.height;
	const target = Math.max(
		grades.length,
		Math.min(total, Math.ceil(Math.sqrt(total * aspect))),
	);
	return grades.flatMap((group) => {
		const count = Math.max(1, Math.round((group.length / total) * target));
		return chunk(group, Math.ceil(group.length / count));
	});
}

function chunk<T>(items: T[], size: number): T[][] {
	const result: T[][] = [];
	for (let index = 0; index < items.length; index += size) {
		result.push(items.slice(index, index + size));
	}
	return result;
}

export function mapConnections(
	courses: PositionedCourse[],
): CourseConnection[] {
	const byId = new Map(courses.map((course) => [course.id, course]));
	return courses.flatMap((target) =>
		target.prerequisite_ids.flatMap((sourceId) => {
			const source = byId.get(sourceId);
			return source
				? [{ id: `${source.id}-${target.id}`, source, target }]
				: [];
		}),
	);
}

export function milestoneState(
	milestones: CanopyMilestone[],
	index: number,
): string {
	const milestone = milestones[index];
	if (!milestone.reached) {
		return "locked";
	}
	const nextMilestone = milestones[index + 1];
	return !nextMilestone?.reached ? "active" : "reached";
}
