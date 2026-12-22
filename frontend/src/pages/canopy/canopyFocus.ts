// 成森页的课程聚焦、下一步文案和年轮说明。
import type {
	ChapterProgressRow,
	CourseProgress,
	SectionRow,
} from "../../components/home/courseProgress";
import type { CanopyCourseNode } from "../../types/canopy";
import { DEFAULT_PASSING_SCORE } from "../../types/forest";
import type { LeafChapterProgress } from "../../types/leaf";
import { quizReviewUrl, quizUrl } from "./canopyQuizLinks";

export type FocusKind =
	| "no-path"
	| "no-course"
	| "no-outline"
	| "progress-unavailable"
	| "generating"
	| "generate-failed"
	| "generate"
	| "retry-quiz"
	| "quiz"
	| "continue"
	| "read"
	| "done";
export type FocusTone = "warm" | "cool" | "gold";
export interface FocusFigure {
	key: string;
	label: string;
	value: number | null;
	unit: string;
	/** 已经写好的值（例如小节编号 2.3），给了就不数数。 */
	text?: string;
}
export interface FocusAction {
	label: string;
	to: string;
}
export interface FocusLegendItem {
	state: "done" | "current" | "future";
	label: string;
}

export interface CanopyFocusInput {
	courses: CanopyCourseNode[];
	quizAttempts: number;
	courseId: string | null;
	courseTitle: string;
	progress: CourseProgress | null;
	records: LeafChapterProgress[];
	rememberedSectionId: string | null;
	nextCourse: { id: string; title: string } | null;
	/** 页面里有逐章成绩区（#chapter-review）时，学完态才给“查看各章成绩”。 */
	hasChapterReview?: boolean;
	/** 叶茂接口没拿到（失败），不是大纲没生成。 */
	progressFailed?: boolean;
}

export interface CanopyFocus {
	kind: FocusKind;
	tone: FocusTone;
	courseId: string | null;
	eyebrow: { course: string; status: string | null };
	say: [string, string];
	lead: string;
	/** 窄屏只留这一句（状态和下一步），补充说明收起。 */
	leadShort: string;
	figures: FocusFigure[];
	primary: FocusAction | null;
	secondary: FocusAction | null;
	chapterId: string | null;
	ringsTitle: string;
	legend: FocusLegendItem[];
	parallel: Array<{ id: string; title: string }>;
}

type FocusCopy = Pick<
	CanopyFocus,
	"kind" | "say" | "lead" | "figures" | "primary" | "secondary"
> & { leadShort?: string };
type CourseLink = { id: string; title: string };

export function isCourseDone(progress: CourseProgress | null): boolean {
	return (
		!!progress?.chapters.length &&
		progress.chapters.every(({ state }) => state === "passed")
	);
}

/** 当前课程已有学习痕迹时保留当前课程；完全没开始时才回看最近通过章所在的课。 */
export function chooseFocusCourse(args: {
	currentId: string | null;
	currentProgress: CourseProgress | null;
	currentHasMemory: boolean;
	focusCourseId: string | null;
}): "current" | "check-focus" {
	const { currentId, currentProgress, currentHasMemory, focusCourseId } = args;
	// 当前课已有任何学习痕迹（读过、生成过内容、做过测验、正在生成）就留在当前课
	const started = currentProgress?.chapters.some(
		(chapter) =>
			chapter.state === "passed" ||
			chapter.attempted ||
			chapter.sectionsReady > 0 ||
			chapter.generation !== "idle",
	);
	if (currentHasMemory || started) return "current";
	return focusCourseId !== null && focusCourseId !== currentId
		? "check-focus"
		: "current";
}

export function nextCourseAfter(
	courses: CanopyCourseNode[],
	courseId: string,
	preferred?: CourseLink | null,
): CourseLink | null {
	const accessible = courses.filter(
		({ id, status }) => id !== courseId && status === "in_progress",
	);
	const next =
		accessible.find(({ id }) => id === preferred?.id) ?? accessible[0];
	return next ? { id: next.id, title: next.title } : null;
}

const pathAction = (): FocusAction => ({
	label: "查看学习路径",
	to: "/branch",
});
const leafUrl = (id: string) => `/leaf/${encodeURIComponent(id)}`;
const chapterFigure = (passed: number, total: number): FocusFigure => ({
	key: "chapters",
	label: "已通过",
	value: passed,
	unit: `/ ${total} 章`,
});
const chapterReview = (
	id: string,
	chapter: ChapterProgressRow,
): FocusAction => ({
	label: `查看${chapter.label}测验批改`,
	to: quizReviewUrl(id, chapter.chapterId),
});

function emptyCopy(
	kind: FocusKind,
	say: FocusCopy["say"],
	lead: string,
	primary: FocusAction,
): FocusCopy {
	return { kind, say, lead, primary, secondary: null, figures: [] };
}

/** 只有一章时不说“各章”“平均”。 */
function passedScores(count: number, avg: number): string {
	return count === 1 ? `最高 ${avg} 分` : `各章最高分平均 ${avg} 分`;
}

function doneCopy(
	input: CanopyFocusInput,
	id: string,
	count: number,
	avg: number,
): FocusCopy {
	const next = nextCourseAfter(input.courses, id, input.nextCourse);
	return {
		kind: "done",
		say: count === 1 ? ["这门课", "已学完"] : [`${count} 章`, "全部通过"],
		lead: `${count === 1 ? "这门课的测验已通过" : `${count} 章均已通过`}，${passedScores(count, avg)}。${next ? `下一门：${next.title}。` : ""}`,
		figures: [
			chapterFigure(count, count),
			{
				key: "avg",
				label: count === 1 ? "测验最高分" : "各章最高分平均",
				value: avg,
				unit: "分",
			},
			{
				key: "courses",
				label: "已学完",
				value: input.courses.filter(({ status }) => status === "completed")
					.length,
				unit: `/ ${input.courses.length} 门课`,
			},
		],
		primary: next
			? { label: `开始学${next.title}`, to: leafUrl(next.id) }
			: pathAction(),
		secondary: input.hasChapterReview
			? {
					label: count === 1 ? "查看测验成绩" : `查看 ${count} 章成绩`,
					to: "#chapter-review",
				}
			: null,
	};
}

function weakSections(chapter: ChapterProgressRow, ids: string[]): string {
	const byId = new Map(
		chapter.sections.map((section) => [section.id, section]),
	);
	const sections = [...new Set(ids)].flatMap((id) => {
		const section = byId.get(id);
		return section ? [`${section.label} ${section.title}`] : [];
	});
	if (!sections.length) return "";
	const more = sections.length > 2 ? ` 等 ${sections.length} 节` : "";
	return `建议先重读 ${sections.slice(0, 2).join("、")}${more}。`;
}

function retryCopy(
	id: string,
	chapter: ChapterProgressRow,
	record: LeafChapterProgress,
	chapters: FocusFigure,
): FocusCopy {
	const { label, chapterId } = chapter;
	const passing = record.passing_score ?? DEFAULT_PASSING_SCORE;
	const score = record.latest_score;
	const latest = score === null ? "" : `上次 ${score} 分，`;
	const status = `${label}测验${latest}没有通过（通过线 ${passing} 分）。`;
	return {
		kind: "retry-quiz",
		say: [`重做${label}`, "测验"],
		lead: status + weakSections(chapter, record.weak_section_ids),
		leadShort: status,
		figures: [
			{ key: "latest", label: `${label}上次得分`, value: score, unit: "分" },
			chapters,
			{ key: "passing", label: "通过线", value: passing, unit: "分" },
		],
		primary: { label: `重做${label}测验`, to: quizUrl(id, chapterId) },
		secondary: chapterReview(id, chapter),
	};
}

type StudyCopy = Pick<FocusCopy, "kind" | "say" | "lead" | "primary">;

/** 内容生成状态优先于测验和阅读位置。 */
function generationCopy(
	id: string,
	chapter: ChapterProgressRow,
): StudyCopy | null {
	const { label, title, sectionsReady, sectionsTotal, generation } = chapter;
	const name = `${label}「${title}」`;
	const to = leafUrl(id);
	if (generation === "running")
		return {
			kind: "generating",
			say: [label, "生成中"],
			lead: `${name}正在生成，已生成 ${sectionsReady} / ${sectionsTotal} 节。`,
			primary: { label: "查看生成进度", to },
		};
	if (generation === "error")
		return {
			kind: "generate-failed",
			say: ["重新生成", label],
			lead: `${name}上次生成没有完成，已生成 ${sectionsReady} / ${sectionsTotal} 节。`,
			primary: { label: `重新生成${label}`, to },
		};
	if (sectionsReady === 0)
		return {
			kind: "generate",
			say: [`生成${label}`, "内容"],
			lead: `${name}的内容还没有生成。`,
			primary: { label: `生成${label}内容`, to },
		};
	return null;
}

function studyCopy(
	id: string,
	chapter: ChapterProgressRow,
	section: SectionRow | undefined,
	quizReady: boolean,
): StudyCopy {
	const { label, title, sectionsTotal } = chapter;
	const name = `${label}「${title}」`;
	const to = leafUrl(id);
	if (quizReady)
		return {
			kind: "quiz",
			say: [`做${label}`, "测验"],
			lead: `${name}${sectionsTotal} 节内容都已生成，可以做章节测验。`,
			primary: { label: `做${label}测验`, to: quizUrl(id, chapter.chapterId) },
		};
	if (section)
		return {
			kind: "continue",
			say: ["继续读", section.label],
			lead: `${name}读到 ${section.label} ${section.title}。`,
			primary: {
				label: `继续读 ${section.label}`,
				to: `${to}?section_id=${encodeURIComponent(section.id)}`,
			},
		};
	return {
		kind: "read",
		say: ["读", label],
		lead: `${name}共 ${sectionsTotal} 节。`,
		primary: { label: `读${label}`, to },
	};
}

function canTakeQuiz(
	chapters: ChapterProgressRow[],
	chapter: ChapterProgressRow,
	sectionIndex: number,
	rememberedId: string | null,
): boolean {
	if (chapter.sectionsReady !== chapter.sectionsTotal) return false;
	if (sectionIndex >= 0) return sectionIndex === chapter.sections.length - 1;
	return chapters
		.slice(chapters.indexOf(chapter) + 1)
		.some(({ sections }) => sections.some(({ id }) => id === rememberedId));
}

function latestPassed(
	passed: ChapterProgressRow[],
): ChapterProgressRow | undefined {
	return passed.reduce<ChapterProgressRow | undefined>(
		(latest, chapter) =>
			!latest || Number(chapter.chapterId) >= Number(latest.chapterId)
				? chapter
				: latest,
		passed.at(-1),
	);
}

function activeFigures(
	chapter: ChapterProgressRow,
	previous: ChapterProgressRow | undefined,
	figure: FocusFigure,
	kind: FocusKind,
	sectionIndex: number,
	quizAttempts: number,
): FocusFigure[] {
	const figures: FocusFigure[] = previous
		? [
				{
					key: "best",
					label: `${previous.label}最高分`,
					value: previous.bestScore,
					unit: "分",
				},
			]
		: [];
	const reading = sectionIndex >= 0 && (kind === "continue" || kind === "quiz");
	figures.push(
		figure,
		reading
			? {
					key: "reading",
					label: `${chapter.label}上次读到`,
					value: sectionIndex + 1,
					text: chapter.sections[sectionIndex].label,
					unit: "",
				}
			: {
					key: "attempts",
					label: "测验作答",
					value: quizAttempts,
					unit: "次",
				},
	);
	return figures;
}

function activeCopy(
	input: CanopyFocusInput,
	id: string,
	chapter: ChapterProgressRow,
	passed: ChapterProgressRow[],
	section: SectionRow | undefined,
): FocusCopy {
	const chapters = input.progress?.chapters ?? [];
	const figure = chapterFigure(passed.length, chapters.length);
	const record = input.records.find(
		({ chapter_id }) => chapter_id === chapter.chapterId,
	);
	const generation = generationCopy(id, chapter);
	if (!generation && record?.latest_passed === false)
		return retryCopy(id, chapter, record, figure);
	const sectionIndex = section ? chapter.sections.indexOf(section) : -1;
	const quizReady = canTakeQuiz(
		chapters,
		chapter,
		sectionIndex,
		input.rememberedSectionId,
	);
	const copy = generation ?? studyCopy(id, chapter, section, quizReady);
	const previous = latestPassed(passed);
	const figures = activeFigures(
		chapter,
		previous,
		figure,
		copy.kind,
		sectionIndex,
		input.quizAttempts,
	);
	const intro = previous
		? `${previous.label}测验最高 ${previous.bestScore} 分，已通过。`
		: "";
	return {
		...copy,
		figures,
		lead: intro + copy.lead,
		leadShort: copy.lead,
		secondary: previous?.attempted ? chapterReview(id, previous) : null,
	};
}

function focusCopy(
	input: CanopyFocusInput,
	title: string,
	current: ChapterProgressRow | undefined,
	passed: ChapterProgressRow[],
	section: SectionRow | undefined,
	avg: number,
): FocusCopy {
	const id = input.courseId;
	if (!input.courses.length)
		return emptyCopy(
			"no-path",
			["还没有", "学习路径"],
			"完成画像评估后会生成学习路径，课程显示在这里。",
			{ label: "去萌芽", to: "/sprout" },
		);
	if (id === null)
		return emptyCopy(
			"no-course",
			["还没有", "在学的课程"],
			"当前没有在学的课程，可以在学习路径里选下一门。",
			pathAction(),
		);
	if (!input.progress && input.progressFailed)
		return emptyCopy(
			"progress-unavailable",
			["进入", "课程"],
			`「${title}」的章节进度暂时没有读到，进入课程可以继续学。`,
			{ label: "进入课程", to: leafUrl(id) },
		);
	if (!input.progress)
		return emptyCopy(
			"no-outline",
			["生成", "课程大纲"],
			`「${title}」的课程大纲还没有生成，进入课程后会先生成大纲。`,
			{ label: "进入课程", to: leafUrl(id) },
		);
	if (isCourseDone(input.progress))
		return doneCopy(input, id, passed.length, avg);
	if (current) return activeCopy(input, id, current, passed, section);
	// 大纲存在但没有可学章节时，仍提供课程入口。
	return emptyCopy(
		"read",
		["进入", "课程"],
		`「${title}」共 ${input.progress.chapters.length} 章。`,
		{ label: "进入课程", to: leafUrl(id) },
	);
}

function chapterLabels(chapters: ChapterProgressRow[]): string {
	const labels = chapters.map(({ label }) => label.match(/^第(.+)章$/)?.[1]);
	return chapters.length > 1 && labels.every(Boolean)
		? `第${labels.join("、")}章`
		: chapters.map(({ label }) => label).join("、");
}

function orderedRingNotes(
	chapters: ChapterProgressRow[],
	current: ChapterProgressRow | undefined,
	status: string,
): string[] {
	const notes: string[] = [];
	let pending: ChapterProgressRow[] = [];
	for (const chapter of chapters) {
		if (chapter !== current && chapter.state !== "passed") {
			pending.push(chapter);
			continue;
		}
		if (pending.length) notes.push(`${chapterLabels(pending)}未开始`);
		pending = [];
		notes.push(`${chapter.label}${chapter === current ? status : "已通过"}`);
	}
	if (pending.length) notes.push(`${chapterLabels(pending)}未开始`);
	return notes;
}

/** 标题保持章节顺序，连续未开始的章节只描述一次。 */
function ringNotes(
	title: string,
	chapters: ChapterProgressRow[],
	current: ChapterProgressRow | undefined,
	section: SectionRow | undefined,
	kind: FocusKind,
	avg: number,
): Pick<CanopyFocus, "ringsTitle" | "legend"> {
	const done = kind === "done";
	const prefix = title && `${title}：`;
	if (done)
		return {
			ringsTitle: `${prefix}${chapters.length} 章全部通过`,
			legend: [
				{
					state: "done",
					label: `${chapters.length} 章已通过 · ${passedScores(chapters.length, avg)}`,
				},
			],
		};
	const passed = chapters.filter(({ state }) => state === "passed");
	const future = chapters.filter(
		(chapter) => chapter.state !== "passed" && chapter !== current,
	);
	const status =
		kind === "retry-quiz"
			? "测验未通过"
			: section
				? `读到 ${section.label}`
				: "在学";
	const legend: FocusLegendItem[] = [];
	if (passed.length)
		legend.push({ state: "done", label: `${chapterLabels(passed)} · 已通过` });
	if (current)
		legend.push({ state: "current", label: `${current.label} · ${status}` });
	if (future.length)
		legend.push({
			state: "future",
			label: `${chapterLabels(future)} · 未开始`,
		});
	const notes = orderedRingNotes(chapters, current, status);
	return {
		ringsTitle: notes.length ? prefix + notes.join("，") : title,
		legend,
	};
}

function eyebrowStatus(
	kind: FocusKind,
	current: ChapterProgressRow | undefined,
	previous: ChapterProgressRow | undefined,
): string | null {
	if (kind === "done") return "已学完";
	if (kind === "retry-quiz" && current) return `${current.label}测验未通过`;
	if (kind === "generating" && current) return `${current.label}内容生成中`;
	return previous ? `已通过${previous.label}` : null;
}

/** 从同一份课程进度派生左栏和年轮的展示数据。 */
export function deriveCanopyFocus(input: CanopyFocusInput): CanopyFocus {
	const { courseId, courses } = input;
	const title =
		input.courseTitle || courses.find(({ id }) => id === courseId)?.title || "";
	const chapters =
		courses.length && courseId !== null ? (input.progress?.chapters ?? []) : [];
	const current = chapters.find(({ state }) => state === "available");
	const passed = chapters.filter(({ state }) => state === "passed");
	const section = current?.sections.find(
		({ id }) => id === input.rememberedSectionId,
	);
	const avg = passed.length
		? Math.round(
				passed.reduce((sum, chapter) => sum + chapter.bestScore, 0) /
					passed.length,
			)
		: 0;
	const copy = focusCopy(input, title, current, passed, section, avg);
	const nextId =
		copy.kind === "done" && courseId
			? nextCourseAfter(courses, courseId, input.nextCourse)?.id
			: null;
	return {
		...copy,
		leadShort: copy.leadShort ?? copy.lead,
		tone:
			copy.kind === "done"
				? "gold"
				: copy.kind === "retry-quiz"
					? "cool"
					: "warm",
		courseId,
		eyebrow: {
			course: title,
			status: eyebrowStatus(copy.kind, current, latestPassed(passed)),
		},
		chapterId: current?.chapterId ?? null,
		...ringNotes(title, chapters, current, section, copy.kind, avg),
		// 学完态的下一门已经写在主按钮里，不在“还在学”里再出现一次
		parallel: courses
			.filter(
				({ id, status }) =>
					id !== courseId && status === "in_progress" && id !== nextId,
			)
			.slice(0, 2)
			.map(({ id, title }) => ({ id, title })),
	};
}
