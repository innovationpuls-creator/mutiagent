import { motion } from "framer-motion";
import { useVerb } from "../../lib/motion";
import type { BranchCourseNode } from "../../types/branch";
import {
	CourseSourceBadge,
	GrowIn,
	MascotBlob,
	StageIcon,
} from "./BranchStageArt";
import { focusLabel, iconLabel, statusLabel } from "./branchCourses";

interface CardProps {
	course: BranchCourseNode;
	label: string;
	focused: boolean;
	grown: number;
	onClick: (course: BranchCourseNode) => void;
}

/** 按压手感：允许位移时轻微上浮/缩放，减少动效时不动。 */
function usePressPose() {
	const press = useVerb("press");
	return {
		press,
		hover: (lift: number, scale: number) =>
			press.allowTransform ? { y: -lift, scale } : undefined,
		tap: (scale: number) =>
			press.allowTransform ? { y: -1, scale } : undefined,
	};
}

function CardIcon({ course }: { course: BranchCourseNode }) {
	return (
		<div
			className={`branch-blob-icon branch-blob-icon-${iconLabel(course.status)}`}
			aria-hidden="true"
		>
			<StageIcon kind={iconLabel(course.status)} />
			{course.is_custom && (
				<span className="branch-custom-glow-dot" aria-hidden="true" />
			)}
		</div>
	);
}

function cardClass(course: BranchCourseNode) {
	return `branch-blob-card branch-blob-card-${iconLabel(course.status)} ${course.is_custom ? "branch-blob-card-custom" : ""}`;
}

/** 舞台左右两侧的课程卡（上一门 / 下一门）。 */
export function SideCourseCard({
	slot,
	course,
	label,
	focused,
	grown,
	onClick,
}: CardProps & { slot: "left" | "right" }) {
	const { press, hover, tap } = usePressPose();
	const left = slot === "left";
	return (
		<div className={`branch-stage-slot branch-stage-slot-${slot}`}>
			<GrowIn grown={grown}>
				<motion.button
					className={cardClass(course)}
					data-travel-card={`course:${course.course_node_id}`}
					type="button"
					aria-label={label}
					aria-pressed={focused}
					whileHover={left ? hover(5, 1.05) : hover(3, 1.02)}
					whileTap={left ? tap(1.01) : tap(0.995)}
					transition={press.enter}
					onClick={() => onClick(course)}
				>
					<CardIcon course={course} />
					<div className="branch-blob-text">
						<CourseSourceBadge course={course} />
						<h2
							className="branch-blob-title"
							data-travel-key={`course:${course.course_node_id}`}
						>
							{course.course_or_chapter_theme}
						</h2>
						<p
							className={`branch-blob-status branch-blob-status-${iconLabel(course.status)}`}
						>
							{statusLabel(course.status)}
						</p>
					</div>
				</motion.button>
			</GrowIn>
		</div>
	);
}

/** “专注模式”入口：只在可进入的课程上出现。 */
function FocusButton() {
	const { press } = usePressPose();
	return (
		<motion.span
			className="branch-focus-button"
			whileHover={press.allowTransform ? { y: -2 } : undefined}
			whileTap={press.allowTransform ? { y: 0, scale: 0.992 } : undefined}
			transition={press.enter}
		>
			<span>专注模式</span>
			<motion.span
				className="branch-focus-button-arrow"
				aria-hidden="true"
				whileHover={press.allowTransform ? { x: 4 } : undefined}
				transition={press.enter}
			>
				→
			</motion.span>
		</motion.span>
	);
}

function CenterCardBody({ course }: { course: BranchCourseNode }) {
	return (
		<>
			<div className="branch-blob-copy-current">
				<CardIcon course={course} />
				<div className="branch-blob-text">
					<span className="branch-blob-eyebrow">
						{focusLabel(course.status)}
					</span>
					<CourseSourceBadge course={course} />
					<h2
						className="branch-blob-title branch-blob-title-current"
						data-travel-key={`course:${course.course_node_id}`}
					>
						{course.course_or_chapter_theme}
					</h2>
				</div>
			</div>
			{(course.status === "current" || course.status === "completed") && (
				<FocusButton />
			)}
		</>
	);
}

/** 舞台中间的当前课程卡，带吉祥物与首次进入的引导气泡。 */
export function CenterCourseCard({
	course,
	label,
	focused,
	grown,
	showCoachmark,
	onCloseCoachmark,
	onClick,
}: CardProps & { showCoachmark?: boolean; onCloseCoachmark?: () => void }) {
	const { press, hover, tap } = usePressPose();
	return (
		<div className="branch-stage-slot branch-stage-slot-center branch-node-center">
			<div className="branch-mascot" aria-hidden="true">
				<MascotBlob />
			</div>
			{showCoachmark && (
				<button
					type="button"
					className="leaf-coachmark-balloon"
					onClick={onCloseCoachmark}
				>
					<span>点击此处，开启第一章学习</span>
					<div className="balloon-arrow" />
				</button>
			)}
			<GrowIn grown={grown}>
				<motion.article className="branch-blob-card-shell">
					{iconLabel(course.status) === "current" && (
						<div className="branch-current-glow" aria-hidden="true" />
					)}
					<motion.button
						className={cardClass(course)}
						data-travel-card={`course:${course.course_node_id}`}
						type="button"
						aria-label={label}
						aria-pressed={focused}
						whileHover={hover(5, 1.02)}
						whileTap={tap(1.005)}
						transition={press.enter}
						onClick={() => onClick(course)}
					>
						<CenterCardBody course={course} />
					</motion.button>
				</motion.article>
			</GrowIn>
		</div>
	);
}
