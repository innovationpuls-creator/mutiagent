import type {
	LeafComposedSection,
	LeafCourseResponse,
	LeafSection,
} from "../../types/leaf";
import {
	getLeafChildSections,
	getLeafComposedSection,
	getLeafSectionHeading,
	getLeafSectionLabel,
} from "./leafContentParser";
import {
	extractDisplayFormula,
	extractFirstParagraph,
} from "./leafMarkdownScan";

export {
	extractDisplayFormula,
	extractFirstParagraph,
	removeParagraph,
} from "./leafMarkdownScan";

export type LeafTitleTier = "display" | "head";

// 左栏约 768px，96px 档一行约能容纳 8 个全宽字。
const DISPLAY_TITLE_WIDTH = 8;
const FULL_WIDTH_CHARACTER =
	/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Bopomofo}\u3000-\u30ff\ufe10-\ufe19\ufe30-\ufe6f\uff01-\uff60\uffe0-\uffe6—‘’“”…]/u;
const HALF_WIDTH_CHARACTER = /[\uff61-\uffdc]/u;
const COMBINING_MARK = /\p{M}/u;
const DEFAULT_PASSING_SCORE = 70;

function cleanText(value: string): string {
	const text = value.trim();
	return /^(none|null)$/i.test(text) ? "" : text;
}

export function leafTitleText(section: LeafSection): string {
	const label = getLeafSectionLabel(section.section_id);
	if (section.parent_section_id !== null) {
		return cleanText(section.title) || label;
	}
	const heading = getLeafSectionHeading(section);
	const prefix = `${label}：`;
	return heading.startsWith(prefix)
		? heading.slice(prefix.length).trim() || label
		: heading;
}

export function leafTitleTier(title: string): LeafTitleTier {
	let width = 0;
	for (const character of title.normalize("NFC")) {
		if (COMBINING_MARK.test(character)) continue;
		width +=
			FULL_WIDTH_CHARACTER.test(character) &&
			!HALF_WIDTH_CHARACTER.test(character)
				? 1
				: 0.5;
		if (width > DISPLAY_TITLE_WIDTH) return "head";
	}
	return "display";
}

/** 大纲生成前后端填的占位句，整句匹配才算（正文里引用它不算）。 */
const PLACEHOLDER_LEAD = /^本节(?:内容)?等待课程\s*Agent\s*补充[。.]?$/i;

export function leafLead(section: LeafSection): string | null {
	const text = cleanText(section.description);
	return text && !PLACEHOLDER_LEAD.test(text) ? text : null;
}

export function leafSectionMarkdown(
	composed: LeafComposedSection | null,
): string {
	if (!composed) return "";
	const blocks = composed.blocks.filter((block) => block.type === "markdown");
	return blocks.length
		? blocks.map((block) => block.markdown).join("\n\n")
		: composed.markdown;
}

export interface LeafOpenerModel {
	heading: string;
	number: string | null;
	title: string;
	titleTier: LeafTitleTier;
	lead: string | null;
	firstParagraph: string | null;
	formula: string | null;
	keyPoints: string[];
}

export function buildLeafOpener(
	section: LeafSection,
	composed: LeafComposedSection | null,
): LeafOpenerModel {
	const title = leafTitleText(section);
	const markdown = leafSectionMarkdown(composed);
	const keyPoints = new Set(
		section.key_knowledge_points.map((point) => point.trim()).filter(Boolean),
	);
	keyPoints.delete(title);
	return {
		heading: getLeafSectionHeading(section),
		number: section.parent_section_id === null ? null : section.section_id,
		title,
		titleTier: leafTitleTier(title),
		lead: leafLead(section),
		firstParagraph: extractFirstParagraph(markdown),
		formula: extractDisplayFormula(markdown),
		keyPoints: [...keyPoints].slice(0, 3),
	};
}

export type LeafTickState = "current" | "ready" | "empty";

export interface LeafTick {
	sectionId: string;
	label: string;
	title: string;
	state: LeafTickState;
}

export interface LeafLocatorModel {
	chapterId: string;
	chapterLabel: string;
	index: number;
	total: number;
	ticks: LeafTick[];
	previous: LeafSection | null;
	next: LeafSection | null;
}

export function isSectionReady(
	response: LeafCourseResponse,
	sectionId: string,
): boolean {
	return (
		response.section_progress[sectionId]?.compose === "completed" ||
		getLeafComposedSection(response, sectionId) !== null
	);
}

export function buildLeafLocator(
	response: LeafCourseResponse,
	section: LeafSection,
): LeafLocatorModel | null {
	const chapterId = section.parent_section_id;
	if (!chapterId) return null;
	const siblings = getLeafChildSections(response.sections, chapterId);
	const index = siblings.findIndex(
		(sibling) => sibling.section_id === section.section_id,
	);
	if (index < 0) return null;

	const ticks = siblings.map((sibling): LeafTick => {
		const sectionId = sibling.section_id;
		return {
			sectionId,
			label: getLeafSectionLabel(sectionId),
			title: leafTitleText(sibling),
			state:
				sectionId === section.section_id
					? "current"
					: isSectionReady(response, sectionId)
						? "ready"
						: "empty",
		};
	});
	return {
		chapterId,
		chapterLabel: getLeafSectionLabel(chapterId),
		index: index + 1,
		total: siblings.length,
		ticks,
		previous: siblings[index - 1] ?? null,
		next: siblings[index + 1] ?? null,
	};
}

export type LeafChapterQuiz =
	| {
			kind: "locked";
			chapterId: string;
			chapterLabel: string;
			blockingChapterLabel: string | null;
	  }
	| {
			kind: "available";
			chapterId: string;
			chapterLabel: string;
			latestScore: number | null;
			latestPassed: boolean | null;
			passingScore: number;
	  }
	| {
			kind: "passed";
			chapterId: string;
			chapterLabel: string;
			bestScore: number;
			passingScore: number;
	  };

export function chapterQuizState(
	response: LeafCourseResponse,
	chapterId: string,
): LeafChapterQuiz {
	const chapterLabel = getLeafSectionLabel(chapterId);
	const chapter = { chapterId, chapterLabel };
	const progressByChapter = new Map(
		response.chapter_progress?.map((item) => [item.chapter_id, item]),
	);
	const progress = progressByChapter.get(chapterId);
	const passingScore = progress?.passing_score ?? DEFAULT_PASSING_SCORE;
	if (progress?.state === "available") {
		return {
			kind: "available",
			...chapter,
			latestScore: progress.latest_score,
			latestPassed: progress.latest_passed,
			passingScore,
		};
	}
	if (progress?.state === "passed") {
		return {
			kind: "passed",
			...chapter,
			bestScore: progress.best_score,
			passingScore,
		};
	}

	const chapters = getLeafChildSections(response.sections, null);
	const index = chapters.findIndex(
		(chapter) => chapter.section_id === chapterId,
	);
	const blocking = chapters
		.slice(0, Math.max(0, index))
		.find(
			(chapter) =>
				progressByChapter.get(chapter.section_id)?.state !== "passed",
		);
	return {
		kind: "locked",
		...chapter,
		blockingChapterLabel: blocking
			? getLeafSectionLabel(blocking.section_id)
			: null,
	};
}

export type LeafNextAction =
	| { kind: "read"; sectionId: string }
	| { kind: "quiz"; chapterId: string }
	| { kind: "canopy" };

export interface LeafNextLink {
	label: string;
	action: LeafNextAction;
}

export interface LeafNextModel {
	eyebrow: string;
	say: string;
	lead: string | null;
	nextReady: boolean | null;
	primary: LeafNextLink | null;
	secondary: LeafNextLink[];
}

type LeafNextMessage = Pick<LeafNextModel, "say" | "lead" | "primary">;

function quizLink(quiz: LeafChapterQuiz): LeafNextLink {
	return {
		label: `${quiz.kind === "passed" ? "重做" : "做"}${quiz.chapterLabel}测验`,
		action: { kind: "quiz", chapterId: quiz.chapterId },
	};
}

function readLink(label: string, section: LeafSection): LeafNextLink {
	return { label, action: { kind: "read", sectionId: section.section_id } };
}

function chapterEndMessage(
	response: LeafCourseResponse,
	quiz: LeafChapterQuiz,
): LeafNextMessage {
	const { chapterId, chapterLabel } = quiz;
	if (quiz.kind === "locked") {
		return {
			say: `${chapterLabel}测验未解锁`,
			lead: quiz.blockingChapterLabel
				? `先通过${quiz.blockingChapterLabel}测验`
				: null,
			primary: null,
		};
	}

	const chapters = getLeafChildSections(response.sections, null);
	const index = chapters.findIndex(
		(chapter) => chapter.section_id === chapterId,
	);
	const next = index < 0 ? undefined : chapters[index + 1];
	if (quiz.kind === "available") {
		const primary = quizLink(quiz);
		const lead =
			quiz.latestPassed === false && quiz.latestScore !== null
				? `最近一次 ${quiz.latestScore} 分，高于 ${quiz.passingScore} 分算通过`
				: next
					? `通过后解锁${getLeafSectionLabel(next.section_id)}`
					: "通过后这门课完成";
		return { say: primary.label, lead, primary };
	}
	return passedChapterMessage(response, quiz, chapters, next);
}

function passedChapterMessage(
	response: LeafCourseResponse,
	quiz: Extract<LeafChapterQuiz, { kind: "passed" }>,
	chapters: LeafSection[],
	next: LeafSection | undefined,
): LeafNextMessage {
	const { chapterLabel } = quiz;
	const passed = new Set(
		response.chapter_progress
			?.filter((item) => item.state === "passed")
			.map((item) => item.chapter_id),
	);
	const allPassed =
		chapters.length > 0 &&
		chapters.every((chapter) => passed.has(chapter.section_id));
	const lead = `${chapterLabel}测验最高 ${quiz.bestScore} 分，已通过`;
	if (allPassed || !next) {
		return {
			say: allPassed ? "这门课的章节测验都已通过" : `${chapterLabel}已完成`,
			lead,
			primary: { label: "去成森查看", action: { kind: "canopy" } },
		};
	}
	const [first] = getLeafChildSections(response.sections, next.section_id);
	const nextLabel = getLeafSectionLabel(next.section_id);
	const label = `读${nextLabel}${first ? ` ${getLeafSectionLabel(first.section_id)}` : ""}`;
	return {
		say: `${chapterLabel}已完成`,
		lead,
		primary: readLink(label, first ?? next),
	};
}

export function buildLeafNext(
	response: LeafCourseResponse,
	section: LeafSection,
): LeafNextModel {
	const locator = buildLeafLocator(response, section);
	const quiz = chapterQuizState(
		response,
		section.parent_section_id ?? section.section_id,
	);
	const next = locator?.next;
	const nextLabel = next ? getLeafSectionLabel(next.section_id) : null;
	const message: LeafNextMessage =
		next && nextLabel
			? {
					say: `继续读 ${getLeafSectionHeading(next)}`,
					lead: leafLead(next),
					primary: readLink(`继续读 ${nextLabel}`, next),
				}
			: chapterEndMessage(response, quiz);

	const secondary: LeafNextLink[] = [];
	if (quiz.kind !== "locked" && message.primary?.action.kind !== "quiz") {
		secondary.push(quizLink(quiz));
	}
	if (locator?.previous) {
		secondary.push(
			readLink(
				`上一节 ${getLeafSectionHeading(locator.previous)}`,
				locator.previous,
			),
		);
	}
	return {
		eyebrow: next ? `下一节 · ${nextLabel}` : "本章最后一节",
		...message,
		nextReady: next ? isSectionReady(response, next.section_id) : null,
		secondary,
	};
}
