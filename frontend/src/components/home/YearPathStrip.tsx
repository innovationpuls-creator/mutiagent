import { ArrowRight, Check } from "lucide-react";
import { Link } from "react-router-dom";
import type { TodayLearning } from "../../types/profile";
import "./YearPathStrip.css";

type Step = "done" | "current" | "next";

/**
 * 首页下半屏：这一学年的课程走到哪儿了。路径按顺序解锁，所以当前课程之前的
 * 都已学完、之后的还没开始。点当前课程进入学习，完整路径去繁枝。
 */
export function YearPathStrip({ data }: { data: TodayLearning }) {
	const current = data.currentLearningCourse;
	const courses = data.gradeCourses;
	if (!current || courses.length === 0) return null;
	const currentIndex = courses.findIndex(
		(course) => course.course_node_id === current.course_node_id,
	);
	if (currentIndex === -1) return null;
	const allDone = current.progress_state === "completed";
	const stepOf = (index: number): Step =>
		index < currentIndex || (allDone && index === currentIndex)
			? "done"
			: index === currentIndex
				? "current"
				: "next";
	const done = courses.filter((_, index) => stepOf(index) === "done").length;
	return (
		<section
			className="year-path"
			data-travel-part=""
			data-travel-card=""
			aria-labelledby="year-path-title"
		>
			<header className="year-path-head">
				<div>
					<h2 id="year-path-title">这一学年的路径</h2>
					<p>
						已学完 {done} / {courses.length} 门
						{!allDone && `，正在学第 ${currentIndex + 1} 门`}
					</p>
				</div>
				<Link
					className="year-path-more"
					to="/branch"
					data-nav-from=".year-path"
				>
					查看完整路径
					<ArrowRight aria-hidden="true" />
				</Link>
			</header>
			<ol className="year-path-track">
				{courses.map((course, index) => {
					const step = stepOf(index);
					const label = (
						<>
							<span className="year-path-dot" aria-hidden="true">
								{step === "done" ? <Check /> : index + 1}
							</span>
							<span
								className="year-path-name"
								title={course.course_or_chapter_theme}
							>
								{course.course_or_chapter_theme}
							</span>
						</>
					);
					return (
						<li
							key={course.course_node_id}
							className="year-path-step"
							data-step={step}
							data-travel-key={`course:${course.course_node_id}`}
							aria-current={step === "current" ? "step" : undefined}
						>
							{step === "current" ? (
								<Link to={`/leaf/${encodeURIComponent(course.course_node_id)}`}>
									{label}
								</Link>
							) : (
								<span>{label}</span>
							)}
						</li>
					);
				})}
			</ol>
		</section>
	);
}
