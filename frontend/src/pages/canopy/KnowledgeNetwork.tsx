import { useId, useMemo } from "react";
import { Link } from "react-router-dom";
import type { CanopyCourseNode } from "../../types/canopy";
import {
	courseGradeLabel,
	prerequisiteText,
	statusLabel,
} from "./canopyLayout";
import {
	layoutCourseMap,
	type MapEdge,
	type MapNode,
	mapSentence,
} from "./courseMapLayout";

function coursePath(id: string) {
	return `/leaf/${encodeURIComponent(id)}`;
}

function CourseMapNode({ node, grade }: { node: MapNode; grade?: string }) {
	const attributes = {
		className: "cn-map-node",
		"data-state": node.state,
		"data-focus": node.focus,
		"aria-label": `${node.title}，${statusLabel(node.state)}`,
	};
	const content = (
		<>
			<title>{node.title}</title>
			<circle cx={node.x} cy={node.y} r={node.r} />
			<text x={node.labelX} y={node.labelY} textAnchor={node.anchor}>
				{node.label}
			</text>
			{grade && (
				<text
					className="node-meta"
					x={node.labelX}
					y={node.subY}
					textAnchor={node.anchor}
				>
					{courseGradeLabel(grade)}
				</text>
			)}
		</>
	);
	return node.state === "locked" ? (
		// biome-ignore lint/a11y/noInteractiveElementToNoninteractiveRole: This SVG group is a static graphic.
		<g {...attributes} role="img">
			{content}
		</g>
	) : (
		<Link {...attributes} to={coursePath(node.id)}>
			{content}
		</Link>
	);
}

function CourseMapEdges({ edges }: { edges: MapEdge[] }) {
	const arrow = useId();
	return (
		<>
			<defs>
				<marker
					id={arrow}
					viewBox="0 0 8 8"
					refX="7"
					refY="4"
					markerWidth="6"
					markerHeight="6"
					orient="auto"
				>
					<path d="M 0 0 L 8 4 L 0 8 Z" />
				</marker>
			</defs>
			<g className="cn-map-edges">
				{edges.map((edge) => (
					<path
						key={edge.id}
						data-kind={edge.kind}
						d={edge.d}
						markerEnd={edge.kind === "par" ? undefined : `url(#${arrow})`}
					/>
				))}
			</g>
		</>
	);
}

function CourseMapList({
	nodes,
	courses,
	byId,
	compact,
	showGrade,
}: {
	nodes: MapNode[];
	courses: CanopyCourseNode[];
	byId: ReadonlyMap<string, CanopyCourseNode>;
	compact: boolean;
	showGrade: boolean;
}) {
	return (
		<ul className="cn-map-list" data-compact={compact}>
			{nodes.map((node) => {
				const course = byId.get(node.id);
				const prerequisites = course && prerequisiteText(course, courses);
				return (
					<li key={node.id}>
						{node.state === "locked" ? (
							<span>{node.title}</span>
						) : (
							<Link to={coursePath(node.id)}>{node.title}</Link>
						)}
						<span className="cn-map-status">
							{statusLabel(node.state)}
							{showGrade && course && ` · ${courseGradeLabel(course.grade)}`}
						</span>
						{prerequisites && <small>{prerequisites}</small>}
					</li>
				);
			})}
		</ul>
	);
}

export function KnowledgeNetwork({
	courses,
	focusId = null,
}: {
	courses: CanopyCourseNode[];
	focusId?: string | null;
}) {
	const layout = useMemo(
		() => layoutCourseMap(courses, focusId),
		[courses, focusId],
	);
	const summary = mapSentence(courses);
	const showGrade = new Set(courses.map((course) => course.grade)).size > 1;
	const useGraph = courses.length <= 8;
	const byId = new Map(courses.map((course) => [course.id, course]));
	return (
		<div className="cn-course-map">
			{summary && <p className="stage-note">{summary}</p>}
			{useGraph && (
				<>
					<p className="cn-map-legend stage-note">
						实线箭头表示先修关系{layout.hasParallel && " · 虚线表示可同时学"}
					</p>
					<svg
						className="cn-map-graph"
						viewBox={`0 0 ${layout.width} ${layout.height}`}
						aria-label="课程先修关系图"
					>
						<CourseMapEdges edges={layout.edges} />
						{layout.nodes.map((node) => (
							<CourseMapNode
								key={node.id}
								node={node}
								grade={showGrade ? byId.get(node.id)?.grade : ""}
							/>
						))}
					</svg>
				</>
			)}
			<CourseMapList
				nodes={layout.nodes}
				courses={courses}
				byId={byId}
				compact={useGraph}
				showGrade={showGrade}
			/>
		</div>
	);
}
