import { AnimatePresence, motion } from "framer-motion";
import { ChevronRight, ListTree } from "lucide-react";
import {
	startTransition,
	useCallback,
	useEffect,
	useMemo,
	useState,
} from "react";
import { createPortal } from "react-dom";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { fetchLeafCourse } from "../../api/leaf";
import { Button } from "../../components/ui/Button";
import { FeedbackState } from "../../components/ui/FeedbackState";
import { useAiWidget } from "../../contexts/AiWidgetContext";
import { useAuth } from "../../contexts/AuthContext";
import { type ActionState, isActive, leafUnitId } from "../../lib/ai-action";
import { shareEqual } from "../../lib/data/shareEqual";
import { useMotionTier, verbMotion } from "../../lib/motion";
import { useMediaQuery } from "../../lib/useMediaQuery";
import type { LeafCourseResponse, LeafSection } from "../../types/leaf";
import { LeafContent } from "./LeafContent";
import { LeafGenerateControl } from "./LeafGenerateControl";
import {
	createInitialCollapsedLeafSections,
	createInitialLeafMarkmapCollapsed,
	LeafMarkmap,
	persistLeafMarkmapCollapsed,
} from "./LeafMarkmap";
import { LeafNextStep } from "./LeafNextStep";
import { LeafTopBar } from "./LeafTopBar";
import {
	findLeafSectionById,
	getDefaultLeafSectionId,
	getLeafComposedSection,
	getLeafSectionHeading,
	getTopLevelSectionForLeaf,
} from "./leafContentParser";
import { onLeafDataChanged } from "./leafDataEvents";
import { buildCourseOutlineGenerationPrompt } from "./leafPrompt";
import { useLeafAnnouncer } from "./useLeafAnnouncer";
import { useCoalescedRefresh, useLeafGeneration } from "./useLeafGeneration";
import "../../styles/leaf.css";
import "../../styles/leaf-generation.css";
// 导航去卡片化，覆盖 leaf.css，所以放在它后面
import "../../styles/leaf-nav-v2.css";
import "../../styles/leaf-reading.css";

type LeafPageStatus = "idle" | "loading" | "ready" | "error";

interface LeafGenerationChapter {
	section_id: string;
	source_textbook_id: string;
	source_textbook_title: string;
	source_section_ids: string[];
	source_section_titles: string[];
	source_content_chars: number;
}

/** 还没有大纲时，第一章只有编号：点击会先引导生成大纲。 */
function fallbackChapter(sectionId: string): LeafGenerationChapter {
	return {
		section_id: sectionId,
		source_textbook_id: "",
		source_textbook_title: "",
		source_section_ids: [],
		source_section_titles: [],
		source_content_chars: 0,
	};
}

function hasBoundTextbookSource(chapter: LeafGenerationChapter): boolean {
	return (
		chapter.source_textbook_id.trim().length > 0 &&
		chapter.source_textbook_title.trim().length > 0 &&
		chapter.source_section_ids.length > 0 &&
		chapter.source_section_titles.length > 0 &&
		chapter.source_content_chars > 0
	);
}

function resolveSelectedSectionId(
	response: LeafCourseResponse,
	sectionIdFromUrl: string | null,
): string | null {
	if (
		sectionIdFromUrl &&
		response.sections.some((section) => section.section_id === sectionIdFromUrl)
	) {
		return sectionIdFromUrl;
	}
	return getDefaultLeafSectionId(response);
}

function getGenerationSection(
	response: LeafCourseResponse,
	selectedSection: LeafSection | null,
): LeafGenerationChapter | null {
	const selectedTopLevelSection = getTopLevelSectionForLeaf(
		response.sections,
		selectedSection,
	);
	if (selectedTopLevelSection) return selectedTopLevelSection;
	const first = findLeafSectionById(
		response.sections,
		response.first_generatable_chapter_id,
	);
	if (first) return first;
	return response.first_generatable_chapter_id
		? fallbackChapter(response.first_generatable_chapter_id)
		: null;
}

function canGenerateChapter(
	response: LeafCourseResponse,
	chapter: LeafGenerationChapter | null,
): boolean {
	return (
		response.access_state === "available" &&
		response.can_generate &&
		response.course.status !== "completed" &&
		Boolean(
			chapter && response.first_generatable_chapter_id === chapter.section_id,
		)
	);
}

/** 正在生成或停在半路的小节：导航上显示四段进度环。 */
function progressSectionIds(
	state: ActionState | undefined,
	response: LeafCourseResponse,
): string {
	if (!state) return "";
	const active = isActive(state.phase);
	return state.groups
		.filter((group) => {
			const composed = Boolean(response.section_composed_markdowns[group]);
			const touched = Object.values(state.units).some(
				(unit) => unit.group === group && unit.state !== "seed",
			);
			return active
				? state.units[leafUnitId(group, "compose")]?.state !== "ready" ||
						!composed
				: !composed && touched;
		})
		.join("|");
}

/** 当前小节要不要显示“原地生长”面板。 */
function growingPanel(
	state: ActionState | undefined,
	sectionId: string | null,
	composed: boolean,
) {
	if (!state || !sectionId || !state.groups.includes(sectionId)) return null;
	const composeReady =
		state.units[leafUnitId(sectionId, "compose")]?.state === "ready";
	if (isActive(state.phase)) return composeReady && composed ? null : "running";
	const touched = Object.values(state.units).some(
		(unit) => unit.group === sectionId && unit.state !== "seed",
	);
	return !composed && touched ? "paused" : null;
}

function useLeafCourse(token: string | null, courseNodeId: string | undefined) {
	const [status, setStatus] = useState<LeafPageStatus>("idle");
	const [response, setResponse] = useState<LeafCourseResponse | null>(null);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const load = useCallback(
		async (options?: { background?: boolean }) => {
			if (!token || !courseNodeId) return null;
			if (!options?.background) {
				setStatus("loading");
				setErrorMessage(null);
			}
			try {
				const next = await fetchLeafCourse(token, courseNodeId);
				if (options?.background) {
					// 生成中的后台刷新不紧急：结构共享让没变的小节保持引用（memo 生效），
					// transition 让渲染可中断，不挤占动画帧（PF-3）。
					startTransition(() => {
						setResponse((prev) => (prev ? shareEqual(prev, next) : next));
					});
					return next;
				}
				setResponse(next);
				setStatus("ready");
				return next;
			} catch (error) {
				if (options?.background) return null;
				setErrorMessage(
					error instanceof Error ? error.message : "叶茂数据加载失败",
				);
				setStatus("error");
				return null;
			}
		},
		[courseNodeId, token],
	);
	useEffect(() => {
		void load();
	}, [load]);
	return { status, response, errorMessage, load };
}

function useRememberedSection(
	userUid: string | undefined,
	courseNodeId: string | undefined,
) {
	const readingKey = `onetree:reading:${userUid}:${courseNodeId}`;
	const remembered = useMemo(() => {
		try {
			return localStorage.getItem(readingKey);
		} catch {
			return null;
		}
	}, [readingKey]);
	const remember = useCallback(
		(sectionId: string) => {
			try {
				localStorage.setItem(readingKey, sectionId);
			} catch {
				/* Reading remains available without local storage. */
			}
		},
		[readingKey],
	);
	return { remembered, remember };
}

function LeafPageStatus({
	loading,
	message,
	onRetry,
}: {
	loading: boolean;
	message: string | null;
	onRetry?: () => void;
}) {
	return (
		<section
			className="leaf-page leaf-page-centered"
			aria-label={loading ? "叶茂课程加载中" : "叶茂课程加载失败"}
		>
			{loading ? (
				<FeedbackState
					className="relative z-10"
					variant="loading"
					title="正在铺开这一页"
					description="课程内容正在从叶脉里慢慢展开。"
					icon={<span className="leaf-loading-ring" />}
				/>
			) : (
				<FeedbackState
					className="relative z-10"
					variant="error"
					title="这门课暂时打不开"
					description={message ?? "请稍后再试。"}
					actions={
						<>
							{onRetry ? (
								<Button size="sm" onClick={onRetry}>
									重新加载
								</Button>
							) : null}
							<Link className="button button-ghost button-sm" to="/leaf">
								回到课程列表
							</Link>
						</>
					}
				/>
			)}
		</section>
	);
}

export function LeafPage() {
	const { courseNodeId } = useParams<{ courseNodeId: string }>();
	const { token, user } = useAuth();
	const { status, response, errorMessage, load } = useLeafCourse(
		token,
		courseNodeId,
	);
	if (!token || !courseNodeId) return null;
	if (status === "loading" || status === "idle")
		return <LeafPageStatus loading message={null} />;
	if (status === "error" || !response)
		return (
			<LeafPageStatus
				loading={false}
				message={errorMessage}
				onRetry={() => void load()}
			/>
		);
	return (
		<LeafReadyPage
			token={token}
			userUid={user?.uid}
			response={response}
			reload={load}
		/>
	);
}

interface LeafReadyPageProps {
	token: string;
	userUid: string | undefined;
	response: LeafCourseResponse;
	reload: (options?: {
		background?: boolean;
	}) => Promise<LeafCourseResponse | null>;
}

function useSectionSelection(
	response: LeafCourseResponse,
	userUid: string | undefined,
) {
	const [searchParams, setSearchParams] = useSearchParams();
	const sectionIdFromUrl = searchParams.get("section_id");
	const courseId = response.course.course_node_id;
	const { remembered, remember } = useRememberedSection(userUid, courseId);
	const [selectedSectionId, setSelectedSectionId] = useState<string | null>(
		() => resolveSelectedSectionId(response, sectionIdFromUrl ?? remembered),
	);
	useEffect(() => {
		const validUrl = response.sections.some(
			(section) => section.section_id === sectionIdFromUrl,
		);
		setSelectedSectionId(
			resolveSelectedSectionId(
				response,
				validUrl ? sectionIdFromUrl : remembered,
			),
		);
	}, [response, sectionIdFromUrl, remembered]);
	useEffect(() => {
		if (
			userUid &&
			selectedSectionId &&
			response.sections.some((s) => s.section_id === selectedSectionId)
		) {
			remember(selectedSectionId);
		}
	}, [userUid, response, selectedSectionId, remember]);
	const select = useCallback(
		(sectionId: string) => {
			setSelectedSectionId(sectionId);
			setSearchParams(
				(current) => {
					const next = new URLSearchParams(current);
					next.set("section_id", sectionId);
					return next;
				},
				{ replace: true },
			);
		},
		[setSearchParams],
	);
	return { selectedSectionId, select };
}

function MarkmapExpandButton({
	visible,
	onExpand,
}: {
	visible: boolean;
	onExpand: () => void;
}) {
	const tier = useMotionTier();
	const { transition, allowTransform } = verbMotion("reveal", tier);
	const hidden = allowTransform ? { opacity: 0, x: -20 } : { opacity: 0 };
	if (typeof document === "undefined") return null;
	return createPortal(
		<AnimatePresence>
			{visible && (
				<motion.button
					key="markmap-toggle-button"
					initial={hidden}
					animate={{ opacity: 1, x: 0 }}
					exit={hidden}
					transition={transition}
					aria-label="展开章节导航"
					type="button"
					onClick={onExpand}
					className="leaf-markmap-expand"
				>
					<ChevronRight aria-hidden="true" />
					<span className="leaf-markmap-expand-label" aria-hidden="true">
						章节
					</span>
				</motion.button>
			)}
		</AnimatePresence>,
		document.body,
	);
}

/** 窄屏下章节导航是浮在内容上的抽屉：默认收起，选完章节自动收起，不写入偏好。 */
const NARROW_LEAF = "(max-width: 767px)";

function useMarkmapLayout() {
	const narrow = useMediaQuery(NARROW_LEAF);
	const [wideCollapsed, setWideCollapsed] = useState(
		createInitialLeafMarkmapCollapsed,
	);
	const [drawerOpen, setDrawerOpen] = useState(false);
	const [collapsedSectionIds, setCollapsedSectionIds] = useState<Set<string>>(
		createInitialCollapsedLeafSections,
	);
	const setCollapsed = useCallback(
		(next: boolean) => {
			if (narrow) {
				setDrawerOpen(!next);
				return;
			}
			persistLeafMarkmapCollapsed(next);
			setWideCollapsed(next);
		},
		[narrow],
	);
	const collapse = useCallback(() => setCollapsed(true), [setCollapsed]);
	/** 窄屏上抽屉盖住正文：选了章节或发起生成后收起，让学生看到结果。 */
	const afterPick = useCallback(() => {
		if (narrow) setDrawerOpen(false);
	}, [narrow]);
	return {
		narrow,
		collapsed: narrow ? !drawerOpen : wideCollapsed,
		setCollapsed,
		collapse,
		afterPick,
		collapsedSectionIds,
		setCollapsedSectionIds,
	};
}

/** 页面里与生成有关的一切：运行时、静默刷新、读屏播报、导航进度环。 */
function useLeafPageGeneration(
	token: string,
	response: LeafCourseResponse,
	chapter: LeafGenerationChapter | null,
	reload: LeafReadyPageProps["reload"],
) {
	const { openWithMessage } = useAiWidget();
	const courseId = response.course.course_node_id;
	const refresh = useCoalescedRefresh(
		useCallback(() => reload({ background: true }), [reload]),
	);
	const generation = useLeafGeneration({
		token,
		response,
		chapterId: chapter?.section_id ?? null,
		onSectionComposed: useCallback(() => void refresh(), [refresh]),
	});
	useEffect(
		() => onLeafDataChanged(courseId, () => void refresh()),
		[courseId, refresh],
	);
	const titleOf = useCallback(
		(sectionId: string) => {
			const section = findLeafSectionById(response.sections, sectionId);
			return section ? getLeafSectionHeading(section) : sectionId;
		},
		[response],
	);
	const announcement = useLeafAnnouncer(generation.key, titleOf);
	const rings = progressSectionIds(generation.state, response);
	const ringSet = useMemo(
		() => new Set(rings ? rings.split("|") : []),
		[rings],
	);
	const askOutline = useCallback(
		() => openWithMessage(buildCourseOutlineGenerationPrompt(response.course)),
		[openWithMessage, response.course],
	);
	const start = useCallback(
		(mode: "generate" | "regenerate", focus?: string) => {
			// 还没绑定教材的章节先要有大纲：交给 AI 对话生成大纲。
			if (chapter && !hasBoundTextbookSource(chapter)) askOutline();
			else generation.start(mode, focus);
		},
		[askOutline, chapter, generation],
	);
	return { generation, announcement, ringSet, start, askOutline };
}

function LeafReadyPage({
	token,
	userUid,
	response,
	reload,
}: LeafReadyPageProps) {
	const { selectedSectionId, select } = useSectionSelection(response, userUid);
	const layout = useMarkmapLayout();
	const selectedSection = useMemo(
		() => findLeafSectionById(response.sections, selectedSectionId),
		[response, selectedSectionId],
	);
	const chapter = useMemo(
		() => getGenerationSection(response, selectedSection),
		[response, selectedSection],
	);
	const page = useLeafPageGeneration(token, response, chapter, reload);
	const { generation } = page;

	return (
		<section
			className="leaf-page"
			aria-label={`${response.course.course_or_chapter_theme}课程内容`}
		>
			<MarkmapExpandButton
				visible={layout.collapsed && !layout.narrow}
				onExpand={() => layout.setCollapsed(false)}
			/>
			<p className="sr-only" aria-live="polite" data-testid="leaf-announcer">
				{page.announcement}
			</p>
			<AnimatePresence mode="wait">
				{!layout.collapsed && (
					<LeafMarkmap
						key="expanded-layout"
						response={response}
						selectedSectionId={selectedSectionId}
						markmapCollapsed={layout.collapsed}
						collapsedSectionIds={layout.collapsedSectionIds}
						progressKey={generation.key}
						progressSectionIds={page.ringSet}
						onToggleMarkmapCollapsed={layout.collapse}
						onCollapsedSectionIdsChange={layout.setCollapsedSectionIds}
						onSelectSection={(sectionId) => {
							select(sectionId);
							layout.afterPick();
						}}
					/>
				)}
			</AnimatePresence>
			<LeafMain
				response={response}
				collapsed={layout.collapsed}
				selectedSection={selectedSection}
				selectedSectionId={selectedSectionId}
				canGenerate={canGenerateChapter(response, chapter)}
				generation={generation}
				onStart={page.start}
				onGenerateOutline={page.askOutline}
				onOpenChapters={
					layout.narrow ? () => layout.setCollapsed(false) : undefined
				}
				onSelectSection={select}
			/>
		</section>
	);
}

interface LeafMainProps {
	response: LeafCourseResponse;
	collapsed: boolean;
	/** 窄屏：章节导航入口放在顶栏里（不再浮在正文上） */
	onOpenChapters?: () => void;
	selectedSection: LeafSection | null;
	selectedSectionId: string | null;
	canGenerate: boolean;
	generation: ReturnType<typeof useLeafGeneration>;
	onStart: (mode: "generate" | "regenerate", focus?: string) => void;
	onGenerateOutline: () => void;
	onSelectSection: (sectionId: string) => void;
}

/** 还没有课程大纲：正文给出唯一的下一步"生成课程大纲"，不显示针对"本章"的生成按钮。 */
function OutlineMissing({ onGenerate }: { onGenerate: () => void }) {
	return (
		<FeedbackState
			variant="empty"
			title="这门课还没有课程大纲"
			description="AI 会根据培养方案和教材先排好章节，之后就能逐章生成讲解、例题和动画。"
			icon={<ListTree aria-hidden="true" />}
			actions={
				<Button variant="primary" onClick={onGenerate}>
					生成课程大纲
				</Button>
			}
		/>
	);
}

function LeafMain({
	response,
	collapsed,
	selectedSection,
	selectedSectionId,
	canGenerate,
	generation,
	onStart,
	onGenerateOutline,
	onOpenChapters,
	onSelectSection,
}: LeafMainProps) {
	const needsOutline =
		response.sections.length === 0 && !response.locked_reason;
	const composedSection = getLeafComposedSection(response, selectedSectionId);
	const panel = growingPanel(
		generation.state,
		selectedSectionId,
		Boolean(composedSection),
	);
	const resourceError = selectedSectionId
		? (response.section_resource_errors?.[selectedSectionId] ?? null)
		: null;
	return (
		<div
			className={`leaf-page-main ${collapsed ? "leaf-page-main-collapsed" : "leaf-page-main-with-map"}`}
		>
			<div className="leaf-page-main-inner" data-travel-part="">
				<LeafTopBar
					course={response.course}
					selectedSection={selectedSection}
					onOpenChapters={onOpenChapters}
				>
					{canGenerate && !needsOutline ? (
						<LeafGenerateControl
							state={generation.state}
							summary={generation.summary}
							onStart={onStart}
							onPause={generation.pause}
						/>
					) : null}
				</LeafTopBar>
				<div className={collapsed ? "mt-8" : "mt-0"}>
					{needsOutline ? (
						<OutlineMissing onGenerate={onGenerateOutline} />
					) : (
						<LeafContent
							section={selectedSection}
							composedSection={composedSection}
							sectionResourceError={panel ? null : resourceError}
							lockedReason={response.locked_reason}
							growingActionKey={panel && generation.key ? generation.key : null}
							growingPaused={panel === "paused"}
						/>
					)}
					{composedSection && !panel && selectedSection?.parent_section_id ? (
						<LeafNextStep
							courseNodeId={response.course.course_node_id}
							sections={response.sections}
							section={selectedSection}
							onSelect={onSelectSection}
						/>
					) : null}
				</div>
			</div>
		</div>
	);
}
