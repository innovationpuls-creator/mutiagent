import { Check, Play } from "lucide-react";
import { originProps } from "../../lib/motion";
import { courseIconName, Icon3D } from "../brand/Icon3D";
import { Button } from "../ui/Button";
import type { CourseProgress } from "./courseProgress";
import { TODAY_CARD_ORIGIN } from "./TodayLearningCard";
import { buildTodaySteps, type TodayStep } from "./todayStepsModel";

interface TodayStepsProps {
	course: { course_node_id: string; course_or_chapter_theme: string } | null;
	progress: CourseProgress | null;
	onLearn?: () => void;
	onQuiz?: (chapterId: string) => void;
	onPath: () => void;
	onOpenDetail?: () => void;
}

function StepActions({
	step,
	progress,
	onLearn,
	onQuiz,
	onPath,
}: { step: TodayStep; progress: CourseProgress | null } & Pick<
	TodayStepsProps,
	"onLearn" | "onQuiz" | "onPath"
>) {
	const quizChapter =
		progress?.next.kind === "quiz" ? progress.next.chapter : null;
	if (step.action === "path")
		return (
			<Button variant="secondary" onClick={onPath}>
				查看学习路径
			</Button>
		);
	return (
		<>
			{step.action === "quiz" && quizChapter && onQuiz && (
				<Button
					variant="secondary"
					data-nav-from=".today-steps"
					onClick={() => onQuiz(quizChapter.chapterId)}
				>
					做{quizChapter.label}测验
				</Button>
			)}
			{onLearn && (
				<Button
					variant={step.action === "quiz" ? "dark" : "secondary"}
					icon={<Play size={14} fill="currentColor" />}
					aria-label="继续学习"
					data-nav-from=".today-steps"
					onClick={onLearn}
				>
					{step.action === "quiz" ? "再读一遍" : "继续学习"}
				</Button>
			)}
		</>
	);
}

/**
 * 萌芽主任务：今天这几步（借鉴 Headspace Today 的时间线）。
 * 左边一条竖线串起三步，做完的打勾，正在做的那步是深色主卡、带按钮，后面的淡一些。
 * 每步右侧一个立体图标（Fluent Emoji 3D），不再是一段段文字。
 */
export function TodaySteps({
	course,
	progress,
	onLearn,
	onQuiz,
	onPath,
	onOpenDetail,
}: TodayStepsProps) {
	const steps = buildTodaySteps(progress);
	const courseName = course?.course_or_chapter_theme ?? "当前课程";
	return (
		<section
			className="today-steps"
			aria-labelledby="today-steps-title"
			data-travel-part=""
			data-travel-card={course ? `course:${course.course_node_id}` : ""}
			{...originProps(TODAY_CARD_ORIGIN)}
		>
			<header className="today-steps-head">
				<Icon3D name={courseIconName(courseName)} size="3.25rem" />
				<div>
					<p className="today-steps-kicker">今天在学</p>
					<h2
						id="today-steps-title"
						className="today-steps-course"
						data-travel-key={
							course ? `course:${course.course_node_id}` : undefined
						}
					>
						{courseName}
					</h2>
				</div>
				{onOpenDetail && (
					<button
						type="button"
						className="today-steps-detail"
						aria-label="打开今日学习详情"
						onClick={onOpenDetail}
					>
						完整大纲
					</button>
				)}
			</header>
			<ol className="today-steps-list">
				{steps.map((step, index) => (
					<li key={step.id} className="today-step" data-state={step.state}>
						<span className="today-step-node" aria-hidden="true">
							{step.state === "done" ? <Check size={14} /> : index + 1}
						</span>
						<div className="today-step-card">
							<div className="today-step-text">
								<p className="today-step-kicker">
									{step.state === "done"
										? "已完成"
										: step.state === "current"
											? "现在"
											: "接下来"}
								</p>
								<h3 className="today-step-title">{step.title}</h3>
								<p className="today-step-meta">{step.meta}</p>
								{step.state === "current" && (
									<div className="today-step-actions">
										<StepActions
											step={step}
											progress={progress}
											onLearn={onLearn}
											onQuiz={onQuiz}
											onPath={onPath}
										/>
									</div>
								)}
							</div>
							<span className="today-step-art">
								<Icon3D
									name={step.icon}
									size={step.state === "current" ? "5.5rem" : "3.75rem"}
								/>
							</span>
						</div>
					</li>
				))}
			</ol>
		</section>
	);
}
