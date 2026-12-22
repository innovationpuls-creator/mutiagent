import type { CanopyCourseNode, CanopyCourseStatus } from "../../types/canopy";
import { depthColumns, parallelPairs, prerequisiteText } from "./canopyLayout";

export interface MapNode {
	id: string;
	title: string;
	label: string;
	state: CanopyCourseStatus;
	focus: boolean;
	x: number;
	y: number;
	r: number;
	anchor: "start" | "middle" | "end";
	labelX: number;
	labelY: number;
	subY: number;
}

export interface MapEdge {
	id: string;
	from: string;
	to: string;
	kind: "pre" | "par";
	d: string;
}

export interface CourseMapLayout {
	width: number;
	height: number;
	nodes: MapNode[];
	edges: MapEdge[];
	hasParallel: boolean;
}

const WIDTH = 760;
const PAD_X = 170;
const CHAIN_PAD_X = 90;
const ROW = 110;
const PAD_TOP = 56;
const PAD_BOTTOM = 56;
const MIN_HEIGHT = 160;
const MIN_SIDE_LABEL_GAP = 150;
const LABEL_LIMIT = 10;

function mapNode(
	course: CanopyCourseNode,
	x: number,
	y: number,
	anchor: MapNode["anchor"],
	above: boolean,
	focus: boolean,
): MapNode {
	const { id, title, status } = course;
	const r = focus || status === "in_progress" ? 12 : 9;
	const characters = Array.from(title);
	const label =
		characters.length > LABEL_LIMIT
			? `${characters.slice(0, LABEL_LIMIT).join("")}…`
			: title;
	const labelX =
		anchor === "end" ? x - r - 14 : anchor === "start" ? x + r + 14 : x;
	const labelY = y + (anchor === "middle" ? (above ? -r - 14 : r + 24) : 5);
	return {
		id,
		title,
		label,
		state: status,
		focus,
		x,
		y,
		r,
		anchor,
		labelX,
		labelY,
		subY: labelY + (above ? -22 : 22),
	};
}

function prerequisitePath(source: MapNode, target: MapNode): string {
	if (source.x === target.x) {
		return `M ${source.x} ${source.y + source.r} V ${target.y - target.r}`;
	}
	const x1 = source.x + source.r;
	const x2 = target.x - target.r - 2;
	if (source.y === target.y) return `M ${x1} ${source.y} H ${x2}`;
	const mx = Math.round((x1 + x2) / 2);
	return `M ${x1} ${source.y} C ${mx} ${source.y} ${mx} ${target.y} ${x2} ${target.y}`;
}

function parallelPath(source: MapNode, target: MapNode): string {
	if (source.x === target.x) {
		const [top, bottom] =
			source.y <= target.y ? [source, target] : [target, source];
		return `M ${top.x} ${top.y + top.r + 8} V ${bottom.y - bottom.r - 8}`;
	}
	// 沿圆心连线方向缩进，保留圆周外的间隔。
	const dx = target.x - source.x;
	const dy = target.y - source.y;
	const length = Math.hypot(dx, dy);
	const start = (source.r + 6) / length;
	const end = (target.r + 6) / length;
	const x1 = Math.round(source.x + dx * start);
	const y1 = Math.round(source.y + dy * start);
	const x2 = Math.round(target.x - dx * end);
	const y2 = Math.round(target.y - dy * end);
	return `M ${x1} ${y1} L ${x2} ${y2}`;
}

function mapEdge(
	kind: MapEdge["kind"],
	from: string,
	to: string,
	d: string,
): MapEdge {
	return { id: `${kind}:${from}->${to}`, from, to, kind, d };
}

function prerequisiteEdges(
	courses: CanopyCourseNode[],
	nodesById: Map<string, MapNode>,
): MapEdge[] {
	return courses.flatMap((course) => {
		const target = nodesById.get(course.id);
		if (!target) return [];
		return [...new Set(course.prerequisite_ids)].flatMap((id) => {
			const source = nodesById.get(id);
			if (!source) return [];
			return [mapEdge("pre", id, target.id, prerequisitePath(source, target))];
		});
	});
}

function parallelEdges(
	courses: CanopyCourseNode[],
	nodesById: Map<string, MapNode>,
): MapEdge[] {
	return parallelPairs(courses).flatMap(([from, to]) => {
		const source = nodesById.get(from);
		const target = nodesById.get(to);
		return source && target
			? [mapEdge("par", from, to, parallelPath(source, target))]
			: [];
	});
}

export function layoutCourseMap(
	courses: CanopyCourseNode[],
	focusId: string | null,
): CourseMapLayout {
	const columns = depthColumns(courses);
	const maxRows = columns.reduce(
		(max, column) => Math.max(max, column.length),
		0,
	);
	const height = Math.max(
		MIN_HEIGHT,
		PAD_TOP + (maxRows - 1) * ROW + PAD_BOTTOM,
	);
	const lastColumn = columns.length - 1;
	const alternateLabels = columns.length > 4;
	const padding = alternateLabels ? CHAIN_PAD_X : PAD_X;
	const gap = lastColumn > 0 ? (WIDTH - 2 * padding) / lastColumn : 0;

	const nodes = columns.flatMap((column, index) => {
		const x = lastColumn === 0 ? WIDTH / 2 : Math.round(padding + index * gap);
		let anchor: MapNode["anchor"] = "middle";
		if (gap >= MIN_SIDE_LABEL_GAP) {
			if (index === 0) anchor = "end";
			if (index === lastColumn) anchor = "start";
		}
		const top = PAD_TOP + ((maxRows - column.length) * ROW) / 2;
		return column.map((course, row) =>
			mapNode(
				course,
				x,
				Math.round(top + row * ROW),
				anchor,
				alternateLabels && index % 2 === 0,
				course.id === focusId,
			),
		);
	});

	const nodesById = new Map(nodes.map((node) => [node.id, node]));
	const parallel = parallelEdges(courses, nodesById);
	return {
		width: WIDTH,
		height,
		nodes,
		edges: [...prerequisiteEdges(courses, nodesById), ...parallel],
		hasParallel: parallel.length > 0,
	};
}

export function mapSentence(courses: CanopyCourseNode[]): string | null {
	const byId = new Map(courses.map((course) => [course.id, course]));
	const active = courses.filter((course) => course.status === "in_progress");
	const blocked = courses.find(
		(course) =>
			course.status === "locked" && prerequisiteText(course, active) !== null,
	);
	// 先找含在学先修的课程，再按原顺序选第一门未学完的先修。
	if (blocked) {
		for (const id of blocked.prerequisite_ids) {
			const prerequisite = byId.get(id);
			if (prerequisite && prerequisite.status !== "completed") {
				return `「${blocked.title}」需要先学完「${prerequisite.title}」。`;
			}
		}
	}
	return null;
}
