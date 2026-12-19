import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { courseIconName, iconUrl } from "../../components/brand/Icon3D";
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
				{/* 节点和繁枝、萌芽的关卡同一种样子：圆盘里一枚课程的立体图标 */}
				<circle className="node-glow" r="54" />
				<circle className="node-shell" r="30" />
				<image
					className="node-icon"
					href={iconUrl(courseIconName(course.title))}
					x="-19"
					y="-19"
					width="38"
					height="38"
				/>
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

function GlowDefs() {
	return (
		<defs>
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
