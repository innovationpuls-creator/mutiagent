import { Check, Lock } from "lucide-react";
import "../../components/home/YearPathStrip.css";
import type { BranchCourseNode } from "../../types/branch";

type Step = "done" | "current" | "next";

const STEP_OF: Record<BranchCourseNode["status"], Step> = {
	completed: "done",
	current: "current",
	locked: "next",
};

/**
 * 繁枝舞台下的全年轨道：舞台只放得下聚焦课程和它的前后一门，这条轨道列出这一学年的全部课程，
 * 点哪一门舞台就移到哪一门。为你规划的路径按顺序排；班级培养方案的课程不参与顺序解锁，单列一组。
 */
export function BranchYearRail({
	courses,
	focusedCourseId,
	onFocus,
}: {
	courses: BranchCourseNode[];
	focusedCourseId: string | null;
	onFocus: (course: BranchCourseNode) => void;
}) {
	const path = courses.filter((course) => course.is_custom !== true);
	const program = courses.filter((course) => course.is_custom === true);
	if (courses.length < 2) return null;
	const renderTrack = (items: BranchCourseNode[], label: string) => (
		<ol className="year-path-track" aria-label={label}>
			{items.map((course, index) => {
				const step = STEP_OF[course.status];
				const focused = course.course_node_id === focusedCourseId;
				return (
					<li
						key={course.course_node_id}
						className="year-path-step"
						data-step={step}
					>
						<button
							type="button"
							aria-current={focused ? "true" : undefined}
							onClick={() => onFocus(course)}
						>
							<span className="year-path-dot" aria-hidden="true">
								{step === "done" ? (
									<Check />
								) : step === "next" ? (
									<Lock />
								) : (
									index + 1
								)}
							</span>
							<span
								className="year-path-name"
								title={course.course_or_chapter_theme}
							>
								{course.course_or_chapter_theme}
							</span>
						</button>
					</li>
				);
			})}
		</ol>
	);
	return (
		<nav className="branch-year-rail" aria-label="这一学年的全部课程">
			{path.length > 0 ? (
				<div className="branch-year-rail-group">
					<p className="branch-year-rail-label">为你规划的路径</p>
					{renderTrack(path, "为你规划的路径")}
				</div>
			) : null}
			{program.length > 0 ? (
				<div className="branch-year-rail-group">
					<p className="branch-year-rail-label">班级培养方案</p>
					{renderTrack(program, "班级培养方案课程")}
				</div>
			) : null}
		</nav>
	);
}
