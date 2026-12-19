import { AnimatePresence, motion } from "framer-motion";
import {
	Check,
	ChevronDown,
	ChevronRight,
	FileText,
	ListTree,
	Lock,
	PanelLeftClose,
	Shapes,
	Video,
} from "lucide-react";
import {
	createContext,
	memo,
	type ReactNode,
	useContext,
	useMemo,
} from "react";
import { useVerb } from "../../lib/motion";
import type { LeafCourseResponse, LeafSection } from "../../types/leaf";
import { LeafNavIndicator } from "./LeafNavIndicator";
import { LeafSectionProgress } from "./LeafSectionProgress";
import { anchorProps, leafSectionAnchorOf } from "./leafAnchors";
import {
	getLeafChildSections,
	getLeafSectionHeading,
	hasLeafComposedContent,
} from "./leafContentParser";

const MARKMAP_COLLAPSED_STORAGE_KEY = "mutiagent-leaf-markmap-collapsed";
const SECTION_COLLAPSED_STORAGE_KEY =
	"mutiagent-leaf-markmap-section-collapsed";

function readCollapsedSections(): Set<string> {
	try {
		const rawValue = localStorage.getItem(SECTION_COLLAPSED_STORAGE_KEY);
		if (!rawValue) return new Set();
		const parsedValue = JSON.parse(rawValue) as unknown;
		if (!Array.isArray(parsedValue)) return new Set();
		return new Set(
			parsedValue.filter((item): item is string => typeof item === "string"),
		);
	} catch {
		return new Set();
	}
}

function writeCollapsedSections(collapsedSectionIds: Set<string>) {
	localStorage.setItem(
		SECTION_COLLAPSED_STORAGE_KEY,
		JSON.stringify([...collapsedSectionIds]),
	);
}

function readMarkmapCollapsed(): boolean {
	return localStorage.getItem(MARKMAP_COLLAPSED_STORAGE_KEY) === "true";
}

function writeMarkmapCollapsed(collapsed: boolean) {
	localStorage.setItem(MARKMAP_COLLAPSED_STORAGE_KEY, String(collapsed));
}

interface LeafMarkmapProps {
	response: LeafCourseResponse;
	selectedSectionId: string | null;
	markmapCollapsed: boolean;
	collapsedSectionIds: Set<string>;
	onToggleMarkmapCollapsed: () => void;
	onCollapsedSectionIdsChange: (collapsedSectionIds: Set<string>) => void;
	onSelectSection: (sectionId: string) => void;
	progressKey: string | null;
	progressSectionIds: ReadonlySet<string>;
}

/** 正在生成的章节：哪些小节要显示四段进度环。 */
interface LeafProgressValue {
	key: string | null;
	sectionIds: ReadonlySet<string>;
}
const LeafProgressContext = createContext<LeafProgressValue>({
	key: null,
	sectionIds: new Set(),
});

interface LeafMarkmapNodeProps {
	response: LeafCourseResponse;
	section: LeafSection;
	depth: number;
	selectedSectionId: string | null;
	collapsedSectionIds: Set<string>;
	onCollapsedSectionIdsChange: (collapsedSectionIds: Set<string>) => void;
	onSelectSection: (sectionId: string) => void;
}

export function createInitialCollapsedLeafSections(): Set<string> {
	return readCollapsedSections();
}

export function createInitialLeafMarkmapCollapsed(): boolean {
	return readMarkmapCollapsed();
}

export function persistLeafMarkmapCollapsed(collapsed: boolean) {
	writeMarkmapCollapsed(collapsed);
}

function toggleCollapsedSection(
	sectionId: string,
	collapsedSectionIds: Set<string>,
	onCollapsedSectionIdsChange: (collapsedSectionIds: Set<string>) => void,
) {
	const nextCollapsedSectionIds = new Set(collapsedSectionIds);
	if (nextCollapsedSectionIds.has(sectionId)) {
		nextCollapsedSectionIds.delete(sectionId);
	} else {
		nextCollapsedSectionIds.add(sectionId);
	}
	writeCollapsedSections(nextCollapsedSectionIds);
	onCollapsedSectionIdsChange(nextCollapsedSectionIds);
}

function LeafMarkmapNode({
	response,
	section,
	depth,
	selectedSectionId,
	collapsedSectionIds,
	onCollapsedSectionIdsChange,
	onSelectSection,
}: LeafMarkmapNodeProps) {
	const reveal = useVerb("reveal");
	const progress = useContext(LeafProgressContext);
	const showRing = Boolean(
		progress.key && progress.sectionIds.has(section.section_id),
	);
	const childSections = getLeafChildSections(
		response.sections,
		section.section_id,
	);
	const isCollapsed = collapsedSectionIds.has(section.section_id);
	const hasChildren = childSections.length > 0;

	// Determine status
	let status: "running" | "completed" | "waiting" | "neutral" = "neutral";
	if (section.section_id === selectedSectionId) {
		status = "running";
	} else if (hasLeafComposedContent(response, section.section_id)) {
		status = "completed";
	} else if (response.first_generatable_chapter_id === section.section_id) {
		status = "waiting";
	}

	// Determine content media types of the section (micro-badges)
	const composed = response.section_composed_markdowns[section.section_id];
	const badges: { key: string; label: string; icon: ReactNode }[] = [];
	if (composed) {
		const hasVideo = composed.blocks.some((b) => b.type === "video");
		const hasAnimation = composed.blocks.some((b) => b.type === "animation");
		const hasMarkdown =
			composed.blocks.some((b) => b.type === "markdown") ||
			(composed.markdown && composed.markdown.trim().length > 0);

		if (hasVideo) {
			badges.push({
				key: "video",
				label: "含视频",
				icon: <Video aria-hidden="true" />,
			});
		}
		if (hasAnimation) {
			badges.push({
				key: "animation",
				label: "含动画",
				icon: <Shapes aria-hidden="true" />,
			});
		}
		if (!hasVideo && !hasAnimation && hasMarkdown) {
			badges.push({
				key: "markdown",
				label: "含文档",
				icon: <FileText aria-hidden="true" />,
			});
		}
	}

	return (
		<div className="leaf-markmap-journey-node" data-depth={depth}>
			<div className="leaf-markmap-journey-row">
				<span className="leaf-markmap-journey-connector" aria-hidden="true" />
				<button
					type="button"
					className="leaf-markmap-card"
					data-status={status}
					onClick={() => onSelectSection(section.section_id)}
					{...anchorProps(leafSectionAnchorOf(section.section_id))}
				>
					<div className="leaf-markmap-card-main">
						<div className="leaf-markmap-status-dot">
							{showRing && progress.key ? (
								<LeafSectionProgress
									actionKey={progress.key}
									sectionId={section.section_id}
								/>
							) : null}
							{!showRing && status === "running" && (
								<span className="leaf-markmap-status-core leaf-markmap-status-core-running" />
							)}
							{!showRing && status === "completed" && (
								<div className="leaf-markmap-status-completed">
									<Check className="leaf-markmap-status-check" />
								</div>
							)}
							{!showRing && status === "waiting" && (
								<span className="leaf-markmap-status-core leaf-markmap-status-core-waiting" />
							)}
							{!showRing && status === "neutral" && (
								<span className="leaf-markmap-status-core leaf-markmap-status-core-neutral" />
							)}
						</div>

						<span
							className={`leaf-markmap-title ${
								status === "running"
									? "leaf-markmap-title-running"
									: "leaf-markmap-title-muted"
							}`}
						>
							{getLeafSectionHeading(section)}
						</span>

						{badges.length > 0 && (
							<div className="leaf-markmap-badges">
								{badges.map((badge) => (
									<span
										key={badge.key}
										className="leaf-markmap-badge"
										role="img"
										aria-label={badge.label}
										title={badge.label}
									>
										{badge.icon}
									</span>
								))}
							</div>
						)}
					</div>
				</button>

				{hasChildren && (
					<button
						type="button"
						className="leaf-markmap-child-toggle"
						aria-label={`${isCollapsed ? "展开" : "收起"}${getLeafSectionHeading(section)}的小节`}
						aria-expanded={!isCollapsed}
						onClick={() => {
							toggleCollapsedSection(
								section.section_id,
								collapsedSectionIds,
								onCollapsedSectionIdsChange,
							);
						}}
					>
						{isCollapsed ? (
							<ChevronRight
								className="leaf-markmap-child-toggle-icon"
								aria-hidden="true"
							/>
						) : (
							<ChevronDown
								className="leaf-markmap-child-toggle-icon"
								aria-hidden="true"
							/>
						)}
					</button>
				)}
			</div>

			<AnimatePresence initial={false}>
				{hasChildren && !isCollapsed && (
					<motion.div
						className="leaf-markmap-journey-children"
						initial={reveal.pose({ opacity: 0, y: -4 })}
						animate={{ opacity: 1, y: 0, transition: reveal.enter }}
						exit={{
							...reveal.pose({ opacity: 0, y: -4 }),
							transition: reveal.exit,
						}}
					>
						{childSections.map((childSection, index) => {
							const isLast = index === childSections.length - 1;
							return (
								<div
									className="leaf-markmap-journey-child"
									data-last={isLast}
									key={childSection.section_id}
								>
									<span
										className="leaf-markmap-journey-line"
										aria-hidden="true"
									/>
									<LeafMarkmapNode
										response={response}
										section={childSection}
										depth={depth + 1}
										selectedSectionId={selectedSectionId}
										collapsedSectionIds={collapsedSectionIds}
										onCollapsedSectionIdsChange={onCollapsedSectionIdsChange}
										onSelectSection={onSelectSection}
									/>
								</div>
							);
						})}
					</motion.div>
				)}
			</AnimatePresence>
		</div>
	);
}

/** 导航头的一行进度：这门课有几节内容已经备好（借鉴 Brilliant 课时侧栏的进度条）。 */
function ReadyMeter({ response }: { response: LeafMarkmapProps["response"] }) {
	const sections = response.sections.filter((section) =>
		section.section_id.includes("."),
	);
	const ready = sections.filter((section) =>
		hasLeafComposedContent(response, section.section_id),
	).length;
	if (sections.length === 0) return <p>章节导航</p>;
	const ratio = ready / sections.length;
	return (
		<div className="leaf-ready-meter">
			<p>
				内容已备好 <strong>{ready}</strong> / {sections.length} 节
			</p>
			<span className="leaf-ready-meter-track" aria-hidden="true">
				<span
					className="leaf-ready-meter-fill"
					style={{ transform: `scaleX(${ratio})` }}
				/>
			</span>
		</div>
	);
}

/** 导航树较大：生成中每来一帧父组件都会重渲染，memo 挡住；进度环自己订阅单元。 */
export const LeafMarkmap = memo(function LeafMarkmap({
	response,
	selectedSectionId,
	collapsedSectionIds,
	onToggleMarkmapCollapsed,
	onCollapsedSectionIdsChange,
	onSelectSection,
	progressKey,
	progressSectionIds,
}: LeafMarkmapProps) {
	const topLevelSections = getLeafChildSections(response.sections, null);
	const reveal = useVerb("reveal");
	const progress = useMemo(
		() => ({ key: progressKey, sectionIds: progressSectionIds }),
		[progressKey, progressSectionIds],
	);

	return (
		<LeafProgressContext.Provider value={progress}>
			<motion.aside
				data-travel-part=""
				initial={reveal.pose({ opacity: 0, x: -40 })}
				animate={{ opacity: 1, x: 0, transition: reveal.enter }}
				exit={{
					...reveal.pose({ opacity: 0, x: -40 }),
					transition: reveal.exit,
				}}
				className="leaf-floating-markmap"
			>
				<div className="leaf-floating-markmap-head">
					<div className="leaf-floating-markmap-title-block">
						<h2>{response.course.course_or_chapter_theme}</h2>
						<ReadyMeter response={response} />
					</div>
					<button
						aria-label="收起章节导航"
						type="button"
						className="leaf-floating-markmap-close"
						onClick={onToggleMarkmapCollapsed}
					>
						<PanelLeftClose className="leaf-floating-markmap-close-icon" />
					</button>
				</div>

				<div className="leaf-floating-markmap-scroll custom-scrollbar">
					{topLevelSections.length > 0 ? (
						<div className="leaf-markmap-journey">
							<LeafNavIndicator selectedSectionId={selectedSectionId} />
							<div className="leaf-markmap-journey-root">
								<ListTree className="leaf-markmap-journey-root-icon" />
								<span>课程结构</span>
							</div>

							<div className="leaf-markmap-journey-list">
								{topLevelSections.map((section, index) => {
									const isLast = index === topLevelSections.length - 1;
									return (
										<div
											className="leaf-markmap-journey-child"
											data-last={isLast}
											key={section.section_id}
										>
											<span
												className="leaf-markmap-journey-line"
												aria-hidden="true"
											/>
											<LeafMarkmapNode
												response={response}
												section={section}
												depth={1}
												selectedSectionId={selectedSectionId}
												collapsedSectionIds={collapsedSectionIds}
												onCollapsedSectionIdsChange={
													onCollapsedSectionIdsChange
												}
												onSelectSection={onSelectSection}
											/>
										</div>
									);
								})}
							</div>

							{response.locked_reason && (
								<div className="leaf-markmap-locked">
									<div>
										<Lock className="leaf-markmap-locked-icon" />
										<span>未开放</span>
									</div>
								</div>
							)}
						</div>
					) : (
						<p className="leaf-markmap-empty">
							生成课程大纲后，章节会按学习顺序列在这里。
						</p>
					)}
				</div>
			</motion.aside>
		</LeafProgressContext.Provider>
	);
});
