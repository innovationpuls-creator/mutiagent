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

const PREDEFINED_SLOTS: SlotPoint[] = [
	{ x: 180, y: 150 },
	{ x: 130, y: 260 },
	{ x: 260, y: 230 },
	{ x: 370, y: 320 },
	{ x: 470, y: 210 },
	{ x: 340, y: 450 },
	{ x: 600, y: 180 },
	{ x: 530, y: 410 },
	{ x: 650, y: 320 },
	{ x: 780, y: 230 },
	{ x: 740, y: 440 },
	{ x: 820, y: 350 },
];

const GRADE_TO_SLOT_OFFSET: Record<string, number> = {
	year_1: 0,
	year_2: 3,
	year_3: 6,
	year_4: 9,
};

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

export function truncateLabel(title: string): string {
	return title.length > 12 ? `${title.slice(0, 12)}...` : title;
}

export function mapCoursesToSlots(
	courses: CanopyCourseNode[],
): PositionedCourse[] {
	const countsByGrade: Record<string, number> = {};
	const positioned: PositionedCourse[] = [];

	courses.forEach((course) => {
		const offset = GRADE_TO_SLOT_OFFSET[course.grade];
		if (offset === undefined) {
			return;
		}

		const indexInGrade = countsByGrade[course.grade] ?? 0;
		countsByGrade[course.grade] = indexInGrade + 1;
		const slot = PREDEFINED_SLOTS[offset + indexInGrade];
		if (!slot) {
			return;
		}

		positioned.push({
			...course,
			x: slot.x,
			y: slot.y,
			gradeLabel: GRADE_LABELS[course.grade] ?? course.grade,
		});
	});

	return positioned;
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
