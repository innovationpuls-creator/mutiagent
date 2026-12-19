import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
	type CoverTone,
	courseMarkOf,
} from "../../components/brand/courseMark";
import "../../styles/cover-art.css";
import {
	type CourseConnection,
	mapConnections,
	NETWORK_VIEWBOX,
	type PositionedCourse,
	statusLabel,
	truncateLabel,
} from "./canopyLayout";

function NetworkLinks({
	connections,
	hoveredNode,
}: {
	connections: CourseConnection[];
	hoveredNode: string | null;
}) {
	return (
		<g className="links">
			{connections.map((connection) => {
				const isHighlighted =
					hoveredNode === connection.source.id ||
					hoveredNode === connection.target.id;
				const isCompletedConnection =
					connection.source.status === "completed" &&
					connection.target.status === "completed";

				return (
					<line
						key={connection.id}
						x1={connection.source.x}
						y1={connection.source.y}
						x2={connection.target.x}
						y2={connection.target.y}
						className={[
							"network-link",
							isHighlighted ? "is-highlighted" : "",
							isCompletedConnection ? "is-completed" : "",
						].join(" ")}
						strokeDasharray={
							connection.target.status === "in_progress" ? "4 8" : undefined
						}
					/>
				);
			})}
		</g>
	);
}

function CourseNode({
	course,
	hovered,
	showGrade,
	onHover,
	onOpen,
}: {
	course: PositionedCourse;
	hovered: boolean;
	/** 图谱只有一个年级时，每个节点下都写同一个"大一"没有信息量：不写。 */
	showGrade: boolean;
	onHover: (id: string | null) => void;
	onOpen: (course: PositionedCourse) => void;
}) {
	const mark = courseMarkOf(course.title);
	return (
		<g transform={`translate(${course.x}, ${course.y})`}>
			<a
				className={`course-node course-node-${course.status} ${hovered ? "is-hovered" : ""}`}
				href={`/leaf/${course.id}`}
				aria-label={`${course.title}，${statusLabel(course.status)}`}
				onClick={(event) => {
					event.preventDefault();
					onOpen(course);
				}}
				onMouseEnter={() => onHover(course.id)}
				onMouseLeave={() => onHover(null)}
				onFocus={() => onHover(course.id)}
				onBlur={() => onHover(null)}
			>
				<title>{`${course.gradeLabel} · ${course.title}`}</title>
				{/* 学完一门亮起一棵：点亮的课程是课程色调的渐变圆盘加白色线条图标，没点亮的灰 */}
				<circle className="node-glow" r="54" />
				<circle
					className="node-shell"
					r="30"
					fill={
						course.status === "locked" ? undefined : `url(#tone-${mark.tone})`
					}
				/>
				<g className="node-icon">
					<mark.icon x={-15} y={-15} width={30} height={30} strokeWidth={1.6} />
				</g>
				<text y="-44" textAnchor="middle" className="node-text">
					{truncateLabel(course.title)}
				</text>
				{showGrade && (
					<text y="54" textAnchor="middle" className="node-meta">
						{course.gradeLabel}
					</text>
				)}
			</a>
		</g>
	);
}

const TONES: CoverTone[] = ["coral", "sky", "plum", "sage", "sand"];

function GlowDefs() {
	return (
		<defs>
			{TONES.map((tone) => (
				<linearGradient
					key={tone}
					id={`tone-${tone}`}
					className="cover-grad"
					data-tone={tone}
					x1="0"
					y1="0"
					x2="1"
					y2="1"
				>
					<stop offset="0%" className="cover-stop-1" />
					<stop offset="55%" className="cover-stop-2" />
					<stop offset="100%" className="cover-stop-3" />
				</linearGradient>
			))}
			<radialGradient id="completed-glow" cx="50%" cy="50%" r="50%">
				<stop offset="0%" stopColor="oklch(75% 0.09 135 / 0.42)" />
				<stop offset="100%" stopColor="oklch(75% 0.09 135 / 0)" />
			</radialGradient>
			<radialGradient id="inprogress-glow" cx="50%" cy="50%" r="50%">
				<stop offset="0%" stopColor="oklch(76% 0.12 55 / 0.42)" />
				<stop offset="100%" stopColor="oklch(76% 0.12 55 / 0)" />
			</radialGradient>
		</defs>
	);
}

/** 知识雨林图谱：课程节点和先修连线，悬停或聚焦时高亮相连的课程。 */
export function KnowledgeNetwork({ courses }: { courses: PositionedCourse[] }) {
	const navigate = useNavigate();
	const [hoveredNode, setHoveredNode] = useState<string | null>(null);
	const connections = useMemo(() => mapConnections(courses), [courses]);
	const showGrade =
		new Set(courses.map((course) => course.gradeLabel)).size > 1;
	return (
		<svg
			viewBox={`0 0 ${NETWORK_VIEWBOX.width} ${NETWORK_VIEWBOX.height}`}
			className="network-svg"
		>
			<title>课程知识关系图</title>
			<GlowDefs />
			<NetworkLinks connections={connections} hoveredNode={hoveredNode} />
			<g className="nodes">
				{courses.map((course) => (
					<CourseNode
						key={course.id}
						course={course}
						hovered={hoveredNode === course.id}
						showGrade={showGrade}
						onHover={setHoveredNode}
						onOpen={(target) => navigate(`/leaf/${target.id}`)}
					/>
				))}
			</g>
		</svg>
	);
}
