import { AnimatePresence, motion } from "framer-motion";
import { ListTree } from "lucide-react";
import {
	startTransition,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { fetchLeafCourse } from "../../api/leaf";
import { Button } from "../../components/ui/Button";
import { FeedbackState } from "../../components/ui/FeedbackState";
import { useAiWidget } from "../../contexts/AiWidgetContext";
import { useAuth } from "../../contexts/AuthContext";
import { type ActionState, isActive, leafUnitId } from "../../lib/ai-action";
import { shareEqual } from "../../lib/data/shareEqual";
import { useVerb } from "../../lib/motion";
import { useRememberedSection } from "../../lib/readingPosition";
import { motionPresets } from "../../styles/motion-tokens";
import type { LeafCourseResponse, LeafSection } from "../../types/leaf";
import { LeafContent } from "./LeafContent";
import { LeafGenerateControl } from "./LeafGenerateControl";
import { createInitialCollapsedLeafSections, LeafMarkmap } from "./LeafMarkmap";
import { LeafNextStep } from "./LeafNextStep";
import { LeafBar, LeafOpener } from "./LeafOpener";
import {
	findLeafSectionById,
	getDefaultLeafSectionId,
	getLeafComposedSection,
	getLeafSectionHeading,
	getLeafSectionLabel,
	getTopLevelSectionForLeaf,
} from "./leafContentParser";
import { onLeafDataChanged } from "./leafDataEvents";
import { buildLeafOpener } from "./leafOpenerModel";
import { buildCourseOutlineGenerationPrompt } from "./leafPrompt";
import { useLeafAnnouncer } from "./useLeafAnnouncer";
import { useCoalescedRefresh, useLeafGeneration } from "./useLeafGeneration";
import { useLeafToc } from "./useLeafToc";
import "../../styles/leaf.css";
import "../../styles/leaf-generation.css";
// 导航去卡片化，覆盖 leaf.css，所以放在它后面
import "../../styles/leaf-nav-v2.css";
import "../../styles/leaf-reading.css";
import "../../styles/leaf-editorial.css";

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
					error instanceof Error ? error.message : "课程加载失败",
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
					title="正在加载课程"
					icon={<span className="leaf-loading-ring" />}
				/>
			) : (
				<FeedbackState
					className="relative z-10"
					variant="error"
					title="课程加载失败"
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

/**
 * 换一节：首屏随小节整块换掉，点下的按钮（目录里的小节、“下一节 ›”）跟着卸载，
 * 焦点交给新小节的标题，键盘和读屏从新小节的开头接着读。
 */
function useSelectAndFocus(select: (sectionId: string) => void) {
	return useCallback(
		(sectionId: string) => {
			select(sectionId);
			requestAnimationFrame(() =>
				document.querySelector<HTMLElement>(".leaf-op-title")?.focus(),
			);
		},
		[select],
	);
}

function LeafReadyPage({
	token,
	userUid,
	response,
	reload,
}: LeafReadyPageProps) {
	const { selectedSectionId, select } = useSectionSelection(response, userUid);
	const toc = useLeafToc();
	const goTo = useSelectAndFocus(select);
	const [collapsedSectionIds, setCollapsedSectionIds] = useState<Set<string>>(
		createInitialCollapsedLeafSections,
	);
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
			data-toc={toc.open ? "open" : "closed"}
			aria-label={`${response.course.course_or_chapter_theme}课程内容`}
		>
			<p className="sr-only" aria-live="polite" data-testid="leaf-announcer">
				{page.announcement}
			</p>
			<AnimatePresence>
				{toc.open ? (
					<motion.button
						key="toc-scrim"
						type="button"
						tabIndex={-1}
						aria-label="关闭目录"
						className="leaf-toc-scrim"
						variants={motionPresets.fadeBackdrop}
						initial="initial"
						animate="animate"
						exit="exit"
						onClick={() => toc.close()}
					/>
				) : null}
				{toc.open ? (
					<LeafMarkmap
						key="toc"
						response={response}
						selectedSectionId={selectedSectionId}
						collapsedSectionIds={collapsedSectionIds}
						progressKey={generation.key}
						progressSectionIds={page.ringSet}
						onToggleMarkmapCollapsed={() => toc.close()}
						onCollapsedSectionIdsChange={setCollapsedSectionIds}
						onSelectSection={(sectionId) => {
							toc.close(false);
							goTo(sectionId);
						}}
					/>
				) : null}
			</AnimatePresence>
			<LeafMain
				response={response}
				selectedSection={selectedSection}
				selectedSectionId={selectedSectionId}
				canGenerate={canGenerateChapter(response, chapter)}
				generation={generation}
				onStart={page.start}
				onGenerateOutline={page.askOutline}
				onOpenToc={toc.show}
				onSelectSection={goTo}
			/>
		</section>
	);
}

interface LeafMainProps {
	response: LeafCourseResponse;
	selectedSection: LeafSection | null;
	selectedSectionId: string | null;
	canGenerate: boolean;
	generation: ReturnType<typeof useLeafGeneration>;
	onStart: (mode: "generate" | "regenerate", focus?: string) => void;
	onGenerateOutline: () => void;
	onOpenToc: () => void;
	onSelectSection: (sectionId: string) => void;
}

/** 还没有课程大纲：正文给出唯一的下一步"生成课程大纲"，不显示针对"本章"的生成按钮。 */
function OutlineMissing({ onGenerate }: { onGenerate: () => void }) {
	return (
		<FeedbackState
			variant="empty"
			title="还没有课程大纲"
			description="生成大纲后才能按章生成内容。"
			icon={<ListTree aria-hidden="true" />}
			actions={
				<Button variant="primary" onClick={onGenerate}>
					生成课程大纲
				</Button>
			}
		/>
	);
}

/** 没有章节（课程未解锁或大纲还没排好章节）。 */
function NoSections({ lockedReason }: { lockedReason: string | null }) {
	return (
		<FeedbackState
			variant="empty"
			title="还没有章节"
			description={lockedReason ?? undefined}
		/>
	);
}

/** 小节没有内容时的一句说明：能生成时只给按钮不写说明，否则说先生成哪一章。 */
function emptyNoteFor(
	response: LeafCourseResponse,
	canGenerate: boolean,
): string | null {
	if (canGenerate) return null;
	const first = response.first_generatable_chapter_id;
	if (!first || response.course.status === "completed") return null;
	return `先生成${getLeafSectionLabel(first)}的内容。`;
}

/** 引用不变、调用时总用最新闭包的回调：传给 memo 的正文组件不会因父组件重渲染失效。 */
function useStableCallback(fn: () => void): () => void {
	const ref = useRef(fn);
	ref.current = fn;
	return useCallback(() => ref.current(), []);
}

interface LeafSectionViewProps extends LeafMainProps {
	section: LeafSection;
}

function LeafSectionView({
	response,
	section,
	canGenerate,
	generation,
	onStart,
	onOpenToc,
	onSelectSection,
}: LeafSectionViewProps) {
	const reveal = useVerb("reveal");
	const composed = getLeafComposedSection(response, section.section_id);
	const generate = useStableCallback(() => onStart("generate"));
	const panel = growingPanel(
		generation.state,
		section.section_id,
		Boolean(composed),
	);
	const resourceError =
		response.section_resource_errors?.[section.section_id] ?? null;
	const skip = useMemo(
		() => buildLeafOpener(section, composed).firstParagraph,
		[section, composed],
	);
	return (
		<>
			<motion.article
				key={section.section_id}
				className="leaf-section"
				initial={reveal.pose({ opacity: 0, y: 8 })}
				animate={{ opacity: 1, y: 0, transition: reveal.enter }}
			>
				<LeafOpener
					response={response}
					section={section}
					composed={composed}
					onOpenToc={onOpenToc}
					onSelectSection={onSelectSection}
				/>
				<LeafContent
					section={section}
					composedSection={composed}
					sectionResourceError={panel ? null : resourceError}
					skipParagraph={skip}
					emptyNote={emptyNoteFor(response, canGenerate)}
					onGenerate={canGenerate && !generation.active ? generate : null}
					growingActionKey={panel && generation.key ? generation.key : null}
					growingPaused={panel === "paused"}
				/>
			</motion.article>
			{composed && !panel && section.parent_section_id ? (
				<LeafNextStep
					response={response}
					section={section}
					canGenerate={canGenerate}
					onSelect={onSelectSection}
				/>
			) : null}
		</>
	);
}

function LeafMain(props: LeafMainProps) {
	const { response, selectedSection, canGenerate, generation, onStart } = props;
	const needsOutline =
		response.sections.length === 0 && !response.locked_reason;
	return (
		<div className="leaf-page-main">
			<div className="leaf-page-main-inner" data-travel-part="">
				<LeafBar
					course={response.course}
					section={selectedSection}
					onOpenToc={selectedSection ? props.onOpenToc : undefined}
				>
					{canGenerate && !needsOutline ? (
						<LeafGenerateControl
							state={generation.state}
							summary={generation.summary}
							onStart={onStart}
							onPause={generation.pause}
						/>
					) : null}
				</LeafBar>
				{needsOutline ? (
					<OutlineMissing onGenerate={props.onGenerateOutline} />
				) : selectedSection ? (
					<LeafSectionView {...props} section={selectedSection} />
				) : (
					<NoSections lockedReason={response.locked_reason} />
				)}
			</div>
		</div>
	);
}
