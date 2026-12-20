import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { courseMarkOf } from "../../components/brand/courseMark";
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
				{/* 样板链路 R3：和萌芽课程字形同一种哑光圆角块（圆角为边长的 0.32）。
				    学完：绿边，背后透一圈暖光——“点亮”；正在学：珊瑚描边；没解锁：只留轮廓。 */}
				{course.status === "completed" && (
					<circle className="node-lit" r="58" fill="url(#cn-lit-glow)" />
				)}
				<rect
					className="node-glow"
					x="-38"
					y="-38"
					width="76"
					height="76"
					rx="24"
				/>
				<rect
					className="node-shell"
					x="-30"
					y="-30"
					width="60"
					height="60"
					rx="19"
				/>
				<g className="node-icon">
					<mark.icon x={-15} y={-15} width={30} height={30} strokeWidth={1.6} />
				</g>
				{course.status === "completed" && (
					<g className="node-done" transform="translate(24, -24)">
						<circle r="10" />
						<path d="M-4.5 0.5 L-1.2 3.6 L4.6 -3" />
					</g>
				)}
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
			<defs>
				<radialGradient id="cn-lit-glow">
					<stop offset="0" className="cn-lit-stop-in" />
					<stop offset="1" className="cn-lit-stop-out" />
				</radialGradient>
			</defs>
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
