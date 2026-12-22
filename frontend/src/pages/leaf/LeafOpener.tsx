import { ArrowLeft } from "lucide-react";
import { memo, type ReactNode, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { MarkdownRenderer } from "../../components/markdown";
import { GENERAL_SOURCE_LABEL } from "../../lib/sourceMode";
import type {
	LeafComposedSection,
	LeafCourse,
	LeafCourseResponse,
	LeafSection,
} from "../../types/leaf";
import { LeafLocator } from "./LeafLocator";
import { getLeafSectionLabel } from "./leafContentParser";
import { buildLeafOpener, type LeafOpenerModel } from "./leafOpenerModel";

interface LeafBarProps {
	course: LeafCourse;
	section: LeafSection | null;
	/** 窄屏眉题右端的“目录”入口；没有章节时不传。 */
	onOpenToc?: () => void;
	/** 生成控件（只在本章可生成时传入） */
	children?: ReactNode;
}

function chapterOf(section: LeafSection | null): string | null {
	if (!section) return null;
	return getLeafSectionLabel(section.parent_section_id ?? section.section_id);
}

/** 眉题里的位置：“第一章 · 1.2”，选的是章时只有“第一章”。 */
function SectionPlace({ section }: { section: LeafSection | null }) {
	const chapter = chapterOf(section);
	if (!section || !chapter) return null;
	return (
		<span className="leaf-bar-chapter">
			{chapter}
			{section.parent_section_id ? (
				<em className="leaf-bar-num">{section.section_id}</em>
			) : null}
		</span>
	);
}

/**
 * 首屏最上面一行：返回路径、眉题（课程名 · 第几章）、右端生成控件。
 * 课程名是繁枝课程卡片标题飞过来的落点（MQ-4，data-travel-key）。
 */
export function LeafBar({
	course,
	section,
	onOpenToc,
	children,
}: LeafBarProps) {
	const navigate = useNavigate();
	return (
		<div className="leaf-bar">
			<button
				type="button"
				className="leaf-bar-back"
				data-travel-kind="back"
				onClick={() => navigate("/branch")}
			>
				<ArrowLeft aria-hidden="true" />
				返回路径
			</button>
			<p className="stage-eyebrow leaf-bar-eyebrow">
				<span
					className="leaf-op-course"
					data-travel-key={`course:${course.course_node_id}`}
				>
					{course.course_or_chapter_theme}
				</span>
				<SectionPlace section={section} />
				{course.source_mode === "general" ? (
					<span className="leaf-bar-source">{GENERAL_SOURCE_LABEL}</span>
				) : null}
			</p>
			{onOpenToc ? (
				<button
					type="button"
					className="leaf-link leaf-bar-toc"
					aria-label="本章目录"
					// 选的是章时没有定位行，宽屏也在这里放目录入口
					data-wide={section?.parent_section_id ? undefined : ""}
					onClick={onOpenToc}
				>
					目录 ›
				</button>
			) : null}
			{children ? <div className="leaf-bar-actions">{children}</div> : null}
		</div>
	);
}

function OpenerTitle({ model }: { model: LeafOpenerModel }) {
	// 编号已经写在眉题里；标题里只留给读屏，可访问名仍是“1.2 指数与对数运算”。
	return (
		<h1 className="leaf-op-title" data-tier={model.titleTier} tabIndex={-1}>
			{model.number ? <span className="sr-only">{model.number} </span> : null}
			{model.title}
		</h1>
	);
}

/** 右栏深墨“本节要点”：大纲里的知识点（最多 3 条）加正文里的第一个展示公式。两样都没有就不出现。 */
function OpenerPoints({ model }: { model: LeafOpenerModel }) {
	if (model.keyPoints.length === 0 && !model.formula) return null;
	return (
		<aside className="leaf-op-points brand-ink" aria-label="本节要点">
			<p className="stage-eyebrow">本节要点</p>
			{model.keyPoints.length > 0 ? (
				<ol className="leaf-op-list">
					{model.keyPoints.map((point) => (
						<li key={point}>{point}</li>
					))}
				</ol>
			) : null}
			{model.formula ? (
				<div className="leaf-op-formula">
					<MarkdownRenderer content={`$$\n${model.formula}\n$$`} enableMath />
				</div>
			) : null}
		</aside>
	);
}

interface LeafOpenerProps {
	response: LeafCourseResponse;
	section: LeafSection;
	composed: LeafComposedSection | null;
	onOpenToc: () => void;
	onSelectSection: (sectionId: string) => void;
}

/**
 * 首屏（混合稿“编辑版式”的兜底版）：左栏小节标题、简介、正文第一段；右栏本节要点；
 * 下沿一行本章定位。生成中每来一帧父组件都会重渲染，memo 挡住。
 */
export const LeafOpener = memo(function LeafOpener({
	response,
	section,
	composed,
	onOpenToc,
	onSelectSection,
}: LeafOpenerProps) {
	const model = useMemo(
		() => buildLeafOpener(section, composed),
		[section, composed],
	);
	const hasPoints = model.keyPoints.length > 0 || Boolean(model.formula);
	return (
		<div className="leaf-op-body" data-aside={hasPoints ? "" : undefined}>
			<OpenerTitle model={model} />
			<div className="leaf-op-text">
				{model.lead ? (
					<p className="stage-lead leaf-op-lead">{model.lead}</p>
				) : null}
				{model.firstParagraph ? (
					<div className="leaf-op-first">
						<MarkdownRenderer content={model.firstParagraph} enableMath />
					</div>
				) : null}
			</div>
			<OpenerPoints model={model} />
			<LeafLocator
				response={response}
				section={section}
				onOpenToc={onOpenToc}
				onSelectSection={onSelectSection}
			/>
		</div>
	);
});
