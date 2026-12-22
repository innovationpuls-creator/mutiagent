import type {
	CanopyCourseNode,
	CanopyCourseStatus,
	CanopyMilestone,
} from "../../types/canopy";

const GRADE_ORDER = ["year_1", "year_2", "year_3", "year_4", "year_5"];

const GRADE_LABELS: Record<string, string> = {
	year_1: "大一",
	year_2: "大二",
	year_3: "大三",
	year_4: "大四",
	year_5: "大五",
};

export function courseGradeLabel(grade: string): string {
	return GRADE_LABELS[grade] ?? grade;
}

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
			return "已学完";
		case "in_progress":
			return "在学";
		default:
			return "未解锁";
	}
}

/** 课程名最多 10 个字：放大字号后，相邻两列的标签之间仍留有空隙。 */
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

/** 每门课的先修深度；有环时返回 null。 */
export function prerequisiteDepths(
	courses: CanopyCourseNode[],
): Map<string, number> | null {
	const byId = new Map(courses.map((c) => [c.id, c]));
	const depths = new Map<string, number>();
	const visiting = new Set<string>();
	function visit(id: string): number | null {
		const known = depths.get(id);
		if (known !== undefined) return known;
		if (visiting.has(id)) return null;
		visiting.add(id);
		let depth = 0;
		for (const prerequisite of byId.get(id)?.prerequisite_ids ?? []) {
			if (!byId.has(prerequisite)) continue;
			const parent = visit(prerequisite);
			if (parent === null) return null;
			depth = Math.max(depth, parent + 1);
		}
		visiting.delete(id);
		depths.set(id, depth);
		return depth;
	}
	for (const c of courses) if (visit(c.id) === null) return null;
	return depths;
}

/** 按先修深度分列，有环时按年级分列。 */
export function depthColumns(
	courses: CanopyCourseNode[],
): CanopyCourseNode[][] {
	const depths = prerequisiteDepths(courses);
	if (!depths) {
		const grades = [
			...GRADE_ORDER,
			...new Set(
				courses.map((c) => c.grade).filter((g) => !GRADE_ORDER.includes(g)),
			),
		];
		return grades
			.map((g) => courses.filter((c) => c.grade === g))
			.filter((group) => group.length > 0);
	}
	const columns: CanopyCourseNode[][] = [];
	for (const c of courses) {
		const depth = depths.get(c.id) ?? 0;
		if (!columns[depth]) columns[depth] = [];
		columns[depth].push(c);
	}
	return columns;
}

/** 在学且互不依赖的课程对。 */
export function parallelPairs(
	courses: CanopyCourseNode[],
): Array<[string, string]> {
	const byId = new Map(courses.map((c) => [c.id, c]));
	function depends(a: CanopyCourseNode, target: string): boolean {
		const seen = new Set<string>();
		const pending = [...a.prerequisite_ids];
		while (pending.length) {
			const id = pending.pop();
			if (!id || seen.has(id) || !byId.has(id)) continue;
			if (id === target) return true;
			seen.add(id);
			pending.push(...(byId.get(id)?.prerequisite_ids ?? []));
		}
		return false;
	}
	const active = courses.filter((c) => c.status === "in_progress");
	const pairs: Array<[string, string]> = [];
	for (const [i, a] of active.entries())
		for (const b of active.slice(i + 1))
			if (!depends(a, b.id) && !depends(b, a.id)) pairs.push([a.id, b.id]);
	return pairs;
}

/** 先修课程名称摘要。 */
export function prerequisiteText(
	course: CanopyCourseNode,
	courses: CanopyCourseNode[],
): string | null {
	const byId = new Map(courses.map((c) => [c.id, c]));
	const names = [...new Set(course.prerequisite_ids)].flatMap((id) => {
		const c = byId.get(id);
		return c ? [c.title] : [];
	});
	if (!names.length) return null;
	return names.length > 2
		? `先修：${names[0]} 等 ${names.length} 门`
		: `先修：${names.join("、")}`;
}
