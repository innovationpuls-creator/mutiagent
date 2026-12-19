import { Check, Play } from "lucide-react";
import { originProps } from "../../lib/motion";
import { CoverArt, coverSeed } from "../brand/CoverArt";
import { courseMarkOf } from "../brand/courseMark";
import { Button } from "../ui/Button";
import type { CourseProgress } from "./courseProgress";
import { STEP_ICONS } from "./stepMark";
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
			<Button variant="primary" onClick={onPath}>
				查看学习路径
			</Button>
		);
	return (
		<>
			{step.action === "quiz" && quizChapter && onQuiz && (
				<Button
					variant="primary"
					data-nav-from=".today-steps"
					onClick={() => onQuiz(quizChapter.chapterId)}
				>
					做{quizChapter.label}测验
				</Button>
			)}
			{onLearn && (
				<Button
					variant={step.action === "quiz" ? "dark" : "primary"}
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
 * 每步一个单色线条图标；正在做的那步右侧是一团网格渐变的光，大号白色图标落在光里。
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
	const mark = courseMarkOf(courseName);
	return (
		<section
			className="today-steps"
			aria-labelledby="today-steps-title"
			data-travel-part=""
			data-travel-card={course ? `course:${course.course_node_id}` : ""}
			{...originProps(TODAY_CARD_ORIGIN)}
		>
			<header className="today-steps-head">
				<CoverArt
					className="today-steps-cover"
					size="mark"
					tone={mark.tone}
					seed={coverSeed(course?.course_node_id ?? courseName)}
				>
					<mark.icon className="today-steps-cover-icon" aria-hidden="true" />
				</CoverArt>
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
					{progress && progress.chapters.length > 0 && (
						<ChapterMeter chapters={progress.chapters} />
					)}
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
							<StepArt step={step} />
						</div>
					</li>
				))}
			</ol>
		</section>
	);
}

/** 课程的章节进度（借鉴 BoardUI 的分段进度）：一章一段，测验通过的实色，可学的半色。 */
function ChapterMeter({
	chapters,
}: {
	chapters: NonNullable<TodayStepsProps["progress"]>["chapters"];
}) {
	const passed = chapters.filter((c) => c.state === "passed").length;
	return (
		<div className="today-steps-meter">
			<ol aria-hidden="true">
				{chapters.map((chapter) => (
					<li key={chapter.chapterId} data-state={chapter.state} />
				))}
			</ol>
			<span>
				{passed} / {chapters.length} 章已通过
			</span>
		</div>
	);
}

/** 普通一步是小图标格；正在做的那步是深色卡里的一团暖色网格渐变（总用品牌的珊瑚色）。 */
function StepArt({ step }: { step: TodayStep }) {
	const Icon = STEP_ICONS[step.icon];
	if (step.state !== "current")
		return (
			<span className="today-step-art">
				<Icon className="today-step-icon" aria-hidden="true" />
			</span>
		);
	return (
		<CoverArt
			className="today-step-art today-step-glow"
			size="mark"
			tone="coral"
			seed={coverSeed(step.id)}
		>
			<Icon className="today-step-glow-icon" aria-hidden="true" />
		</CoverArt>
	);
}
