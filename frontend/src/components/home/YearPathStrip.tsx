import { ArrowRight, Check } from "lucide-react";
import type { CSSProperties } from "react";
import { Link } from "react-router-dom";
import type { TodayLearning } from "../../types/profile";
import { CoverArt, coverSeed } from "../brand/CoverArt";
import { courseMarkOf } from "../brand/courseMark";
import "./YearPathStrip.css";
import "./year-path-lane.css";

type Step = "done" | "current" | "next";
type LaneStyle = CSSProperties & Record<`--${string}`, number>;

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
			className="year-path year-path--lane"
			data-travel-part=""
			data-travel-card=""
			aria-labelledby="year-path-title"
			style={{ "--yl-n": courses.length } as LaneStyle}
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
							<span className="sr-only">
								{step === "done"
									? "已学完"
									: step === "current"
										? "正在学"
										: "待解锁"}
							</span>
							<span className="year-path-puck" aria-hidden="true">
								<LanePuckFace
									theme={course.course_or_chapter_theme}
									seedKey={course.course_node_id}
									current={step === "current"}
								/>
								{step === "done" && (
									<span className="year-path-dot">
										<Check />
									</span>
								)}
							</span>
							<span
								className="year-path-name"
								title={course.course_or_chapter_theme}
							>
								{course.course_or_chapter_theme}
							</span>
							{step === "current" && (
								<span className="year-path-now" aria-hidden="true">
									正在学
								</span>
							)}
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

/**
 * 关卡的脸：正在学的那门是一块课程色调的网格渐变封面加白色线条图标（整排唯一有颜色的），
 * 其余是单色线条图标，颜色只表示学完 / 没解锁。
 */
function LanePuckFace({
	theme,
	seedKey,
	current,
}: {
	theme: string;
	seedKey: string;
	current: boolean;
}) {
	const mark = courseMarkOf(theme);
	if (!current) return <mark.icon className="year-path-icon" />;
	return (
		<CoverArt
			className="year-path-cover"
			size="mark"
			tone={mark.tone}
			seed={coverSeed(seedKey)}
		>
			<mark.icon className="year-path-cover-icon" />
		</CoverArt>
	);
}
