import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { CourseQualityScore } from "../../types/canopy";
import {
	type CourseConnection,
	mapConnections,
	NETWORK_VIEWBOX,
	type PositionedCourse,
	statusLabel,
	truncateLabel,
} from "./canopyLayout";

type QualityScores = Record<string, CourseQualityScore>;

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

function QualityBadge({ score }: { score: CourseQualityScore }) {
	return (
		<g transform="translate(18, -18)">
			<circle
				r="8"
				fill={
					score.overall >= 80
						? "oklch(75% 0.12 145)"
						: score.overall >= 60
							? "oklch(78% 0.12 85)"
							: "oklch(65% 0.15 25)"
				}
			/>
			<text
				textAnchor="middle"
				dominantBaseline="central"
				fill="oklch(99% 0 0)"
				fontSize="8"
				fontWeight="600"
			>
				{score.overall >= 80 ? "✓" : score.overall >= 60 ? "~" : "!"}
			</text>
		</g>
	);
}

function CourseNode({
	course,
	hovered,
	score,
	onHover,
	onOpen,
}: {
	course: PositionedCourse;
	hovered: boolean;
	score: CourseQualityScore | undefined;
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
				<circle className="node-glow" r="42" />
				<circle className="node-shell" r="15" />
				<circle className="node-core" r="7" />
				<text y="-30" textAnchor="middle" className="node-text">
					{truncateLabel(course.title)}
				</text>
				<text y="40" textAnchor="middle" className="node-meta">
					{course.gradeLabel}
				</text>
				{score && <QualityBadge score={score} />}
			</a>
		</g>
	);
}

function QualityBar({ label, value }: { label: string; value: number }) {
	return (
		<div
			style={{
				display: "flex",
				alignItems: "center",
				gap: "var(--space-8)",
				fontSize: "0.8rem",
				marginBottom: "var(--space-4)",
			}}
		>
			<span style={{ minWidth: "5rem" }}>{label}</span>
			<div
				style={{
					flex: 1,
					height: "6px",
					background: "var(--color-surface-inset)",
					borderRadius: "var(--radius-full)",
					overflow: "hidden",
				}}
			>
				<div
					style={{
						height: "100%",
						width: `${value}%`,
						background: "var(--color-primary)",
						borderRadius: "var(--radius-full)",
					}}
				/>
			</div>
			<span>{value}</span>
		</div>
	);
}

function QualityTooltip({ score }: { score: CourseQualityScore }) {
	const bars = [
		{ label: "内容准确性", value: score.accuracy },
		{ label: "难度适配度", value: score.difficulty_fit },
		{ label: "内容完整性", value: score.completeness },
	];
	return (
		<div className="glass-surface canopy-quality-tooltip">
			<h4
				style={{
					fontSize: "0.85rem",
					fontWeight: 600,
					marginBottom: "var(--space-8)",
				}}
			>
				资源质量评估
			</h4>
			{bars.map((item) => (
				<QualityBar key={item.label} label={item.label} value={item.value} />
			))}
			{score.suggestions.length > 0 && (
				<ul
					style={{
						marginTop: "var(--space-8)",
						fontSize: "0.75rem",
						color: "var(--color-text-muted)",
						listStyle: "disc",
						paddingLeft: "var(--space-16)",
					}}
				>
					{score.suggestions.map((suggestion) => (
						<li key={suggestion}>{suggestion}</li>
					))}
				</ul>
			)}
		</div>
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

/** 知识雨林图谱：课程节点、先修连线，悬停或聚焦时显示资源质量。 */
export function KnowledgeNetwork({
	courses,
	qualityScores,
}: {
	courses: PositionedCourse[];
	qualityScores: QualityScores;
}) {
	const navigate = useNavigate();
	const [hoveredNode, setHoveredNode] = useState<string | null>(null);
	const connections = useMemo(() => mapConnections(courses), [courses]);
	const hoveredScore = hoveredNode ? qualityScores[hoveredNode] : undefined;
	return (
		<>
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
							score={qualityScores[course.id]}
							onHover={setHoveredNode}
							onOpen={(target) => navigate(`/leaf/${target.id}`)}
						/>
					))}
				</g>
			</svg>
			{hoveredScore && <QualityTooltip score={hoveredScore} />}
		</>
	);
}
