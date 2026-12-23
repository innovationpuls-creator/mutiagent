import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { StatFigures } from "../../components/ui/StatFigures";
import type { CanopyFocus, FocusAction } from "./canopyFocus";

/** 次要操作：页内锚点用 a，其余用路由链接。 */
function SecondaryLink({ action }: { action: FocusAction }) {
	if (action.to.startsWith("#"))
		return (
			<a className="cn-link" href={action.to}>
				{action.label}
			</a>
		);
	return (
		<Link className="cn-link" to={action.to}>
			{action.label}
		</Link>
	);
}

/** 并行在学的其他课：切换成森首屏聚焦的课程（?course=）。 */
function ParallelCourses({ courses }: { courses: CanopyFocus["parallel"] }) {
	if (courses.length === 0) return null;
	return (
		<p className="stage-note cn-parallel">
			还在学：
			{courses.map((course, index) => (
				<span key={course.id}>
					{index > 0 && "、"}
					<Link to={`/canopy?course=${encodeURIComponent(course.id)}`}>
						{course.title} ›
					</Link>
				</span>
			))}
		</p>
	);
}

/** 首屏左栏：眉题 → 两行大字（动作 / 对象）→ 导语 → 2–3 个数字 → 主按钮 + 次链接。 */
export function CanopyHero({ focus }: { focus: CanopyFocus }) {
	const { eyebrow, say, primary, secondary } = focus;
	return (
		<div className="cn-copy">
			<p className="stage-eyebrow cn-eyebrow">
				<span
					data-travel-key={
						focus.courseId ? `course:${focus.courseId}` : undefined
					}
				>
					{eyebrow.course || "成森"}
				</span>
				{eyebrow.status && (
					<>
						{" · "}
						<em>{eyebrow.status}</em>
					</>
				)}
			</p>
			<h1 className="stage-say cn-say">
				{say[0]}
				<br />
				<span>{say[1]}</span>
			</h1>
			<p className="stage-lead cn-lead">
				<span className="cn-lead-full">{focus.lead}</span>
				{focus.leadShort !== focus.lead && (
					<span className="cn-lead-short">{focus.leadShort}</span>
				)}
			</p>
			{focus.figures.length > 0 && (
				<StatFigures className="cn-figs" items={focus.figures} />
			)}
			{(primary || secondary) && (
				<div className="cn-cta">
					{primary && (
						<Link className="button button-primary cn-primary" to={primary.to}>
							{primary.label}
							<ArrowRight size={18} aria-hidden="true" />
						</Link>
					)}
					{secondary && <SecondaryLink action={secondary} />}
				</div>
			)}
			<ParallelCourses courses={focus.parallel} />
		</div>
	);
}

/** 加载中的首屏：同一版式的占位，aria-busy 让换页过渡等新页就绪。 */
export function CanopyHeroSkeleton() {
	return (
		<div className="cn-copy cn-copy--loading" aria-busy="true">
			<p className="sr-only">正在加载学习进度</p>
			<span className="cn-skel cn-skel--eyebrow" aria-hidden="true" />
			<span className="cn-skel cn-skel--say" aria-hidden="true" />
			<span
				className="cn-skel cn-skel--say cn-skel--short"
				aria-hidden="true"
			/>
			<span className="cn-skel cn-skel--lead" aria-hidden="true" />
		</div>
	);
}

/** 总览加载失败：同一版式写清楚，给“重试”；未登录时去登录。 */
export function CanopyHeroError({
	message,
	signedIn,
	onRetry,
}: {
	message: string;
	signedIn: boolean;
	onRetry: () => void;
}) {
	return (
		<div className="cn-copy">
			<p className="stage-eyebrow cn-eyebrow">成森</p>
			<h1 className="stage-say cn-say">
				学习进度
				<br />
				<span>{signedIn ? "加载失败" : "需要登录"}</span>
			</h1>
			<p className="stage-lead cn-lead" role="alert">
				{message}
			</p>
			<div className="cn-cta">
				{signedIn ? (
					<button
						type="button"
						className="button button-primary cn-primary"
						onClick={onRetry}
					>
						重试
					</button>
				) : (
					<Link className="button button-primary cn-primary" to="/login">
						去登录
					</Link>
				)}
			</div>
		</div>
	);
}
