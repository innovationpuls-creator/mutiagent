import type { ReactNode } from "react";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { Grow } from "../../lib/motion";
import type { BranchCourseNode } from "../../types/branch";
import { courseSourceLabel } from "./branchCourses";
import {
	getBezierTangent,
	mainVinePath,
	type Point,
	points1,
	points2,
	seg1_p0,
	seg1_p1,
	seg1_p2,
	seg1_p3,
	seg2_p0,
	seg2_p1,
	seg2_p2,
	seg2_p3,
	tendril1Path,
	tendril2Path,
} from "./vineGeometry";

export function CourseSourceBadge({ course }: { course: BranchCourseNode }) {
	return (
		<StatusBadge
			className="branch-course-source-badge"
			tone={course.is_custom === true ? "accent" : "info"}
		>
			{courseSourceLabel(course)}
		</StatusBadge>
	);
}

export function MascotBlob() {
	return (
		<svg aria-hidden="true" className="branch-mascot-svg" viewBox="0 0 120 120">
			<path
				className="branch-mascot-body"
				d="M60 18C84 18 96 36 96 58C96 82 78 98 60 98C38 98 20 84 20 58C20 36 34 18 60 18Z"
			/>
			<circle cx="46" cy="52" r="4" className="branch-mascot-face" />
			<circle cx="74" cy="52" r="4" className="branch-mascot-face" />
			<ellipse cx="38" cy="62" rx="6" ry="4" className="branch-mascot-cheek" />
			<ellipse cx="82" cy="62" rx="6" ry="4" className="branch-mascot-cheek" />
			<path
				d="M47 70C51 76 56 79 60 79C64 79 69 76 73 70"
				className="branch-mascot-smile"
			/>
		</svg>
	);
}

export function StageIcon({ kind }: { kind: string }) {
	if (kind === "completed") {
		return (
			<svg
				aria-hidden="true"
				className="branch-stage-icon-svg"
				viewBox="0 0 48 48"
			>
				<path
					d="M18 24.5L22 28.5L30 19.5"
					className="branch-stage-icon-stroke"
				/>
			</svg>
		);
	}

	if (kind === "current") {
		return (
			<svg
				aria-hidden="true"
				className="branch-stage-icon-svg"
				viewBox="0 0 48 48"
			>
				<circle cx="24" cy="24" r="8" className="branch-stage-icon-stroke" />
				<circle
					cx="16"
					cy="18"
					r="2.2"
					className="branch-stage-icon-stroke branch-stage-icon-dot"
				/>
				<circle
					cx="32"
					cy="18"
					r="2.2"
					className="branch-stage-icon-stroke branch-stage-icon-dot"
				/>
				<circle
					cx="24"
					cy="32"
					r="2.2"
					className="branch-stage-icon-stroke branch-stage-icon-dot"
				/>
			</svg>
		);
	}

	return (
		<svg
			aria-hidden="true"
			className="branch-stage-icon-svg"
			viewBox="0 0 48 48"
		>
			<rect
				x="14"
				y="21"
				width="20"
				height="14"
				rx="4"
				className="branch-stage-icon-stroke"
			/>
			<path
				d="M18 21V17C18 13.7 20.7 11 24 11C27.3 11 30 13.7 30 17V21"
				className="branch-stage-icon-stroke"
			/>
		</svg>
	);
}

export function VineLeaf({
	point,
	tangent,
	scale = 1,
}: {
	point: Point;
	tangent: Point;
	scale?: number;
}) {
	const angle = Math.atan2(tangent.y, tangent.x) * (180 / Math.PI);
	return (
		<path
			d="M 0 0 C 8 -8, 16 -4, 20 0 C 16 4, 8 8, 0 0"
			fill="oklch(78% 0.06 140 / 0.48)"
			stroke="oklch(74% 0.08 140 / 0.68)"
			strokeWidth={1.2}
			transform={`translate(${point.x}, ${point.y}) rotate(${angle}) scale(${scale})`}
			style={{ transformOrigin: "0px 0px", transition: "all 0.3s ease" }}
		/>
	);
}

export function GrowIn({
	grown,
	children,
}: {
	grown: number;
	children: ReactNode;
}) {
	if (grown === 0) return <>{children}</>;
	return (
		<Grow key={grown} className="branch-grow">
			{children}
		</Grow>
	);
}

/** 舞台背后的藤蔓：主茎、卷须、叶片、流动光点（仅 full 档）与聚焦课程的先修高亮连线。 */
export function VineCanvas({
	ambient,
	highlightPaths,
}: {
	ambient: boolean;
	highlightPaths: { d: string; key: string }[];
}) {
	return (
		<svg
			className="branch-stage-curve"
			aria-hidden="true"
			viewBox="0 0 1000 500"
			preserveAspectRatio="none"
		>
			<VineStems />
			<VineLeaf
				point={points1[10]}
				tangent={getBezierTangent(seg1_p0, seg1_p1, seg1_p2, seg1_p3, 0.2)}
				scale={0.8}
			/>
			<VineLeaf
				point={points1[28]}
				tangent={getBezierTangent(seg1_p0, seg1_p1, seg1_p2, seg1_p3, 0.55)}
				scale={0.7}
			/>
			<VineLeaf
				point={points2[22]}
				tangent={getBezierTangent(seg2_p0, seg2_p1, seg2_p2, seg2_p3, 0.45)}
				scale={0.85}
			/>
			<VineLeaf
				point={points2[40]}
				tangent={getBezierTangent(seg2_p0, seg2_p1, seg2_p2, seg2_p3, 0.8)}
				scale={0.75}
			/>
			{ambient && (
				<>
					<circle r="3.5" fill="oklch(80% 0.09 56 / 0.85)">
						<animateMotion
							path={mainVinePath}
							dur="14s"
							repeatCount="indefinite"
						/>
					</circle>
					<circle r="2.5" fill="oklch(78% 0.06 140 / 0.85)">
						<animateMotion
							path={mainVinePath}
							dur="20s"
							begin="7s"
							repeatCount="indefinite"
						/>
					</circle>
				</>
			)}
			{highlightPaths.map(({ d, key }) => (
				<path
					key={key}
					d={d}
					fill="none"
					data-testid="branch-highlight-path"
					className="branch-highlight-path"
				/>
			))}
		</svg>
	);
}

/** 主茎（光晕、茎、细纤维）与两根卷须。 */
function VineStems() {
	return (
		<>
			<path
				d={mainVinePath}
				fill="none"
				stroke="oklch(78% 0.06 140 / 0.15)"
				strokeWidth={8}
				strokeLinecap="round"
			/>
			<path
				d={mainVinePath}
				fill="none"
				stroke="oklch(78% 0.06 140 / 0.65)"
				strokeWidth={4.5}
				strokeLinecap="round"
			/>
			<path
				d={mainVinePath}
				fill="none"
				stroke="oklch(80% 0.09 56 / 0.45)"
				strokeWidth={1.5}
				strokeLinecap="round"
				strokeDasharray="6 8"
			/>
			<path
				d={tendril1Path}
				fill="none"
				stroke="oklch(78% 0.06 140 / 0.48)"
				strokeWidth={2}
				strokeLinecap="round"
			/>
			<path
				d={tendril2Path}
				fill="none"
				stroke="oklch(78% 0.06 140 / 0.48)"
				strokeWidth={2}
				strokeLinecap="round"
			/>
		</>
	);
}
