import type { PathImpact, TextbookOutline } from "../backendClient.js";
import { gradeYearFromCurrentGrade } from "./profileContract.js";

export const MIN_COURSES = 4;
export const MAX_COURSES = 8;
export const MAX_SOURCE_SECTIONS = 7;

/** 学生可见的统一说明，只由程序写入（后端 source_mode.py 用同一句）。 */
export const GENERAL_SOURCE_NOTE = "AI 编写，未引用教材";

export type SourceMode = "textbook" | "general";

export type IntakeStatus = "draft" | "risk_pending" | "confirmed";

export interface IntakeCourse {
	title: string;
	purpose: string;
	/** 旧草案没有这个字段，按 textbook 处理；用 sourceModeOf 读取。 */
	source_mode?: SourceMode;
	source_textbook_id: string;
	source_textbook_title: string;
	source_outline_section_ids: string[];
	/** 仅 general：为什么没有用教材。 */
	no_textbook_reason?: string;
}

export interface IntakeDraft {
	type: "learning_path_intake";
	status: IntakeStatus;
	grade_year: string;
	grade_name: string;
	learning_topic: string;
	courses: IntakeCourse[];
	recommendation_reasons: string[];
	user_modification_summary: string;
	risk_warnings: string[];
	requires_second_confirmation: boolean;
	/** 学生看到的影响快照（后端计算）；保存时后端核对，内容变了就要重新确认。 */
	impact_fingerprint?: string;
	/** 仅 risk_pending：这次修改之前的草案，学生反悔时恢复；为空表示之前没有草案。 */
	previous_draft?: IntakeDraft | null;
}

/** 唯一的来源判断依据：不看教材字段是否为空，教材课丢了绑定才会报错。 */
export function sourceModeOf(course: { source_mode?: unknown }): SourceMode {
	return course.source_mode === "general" ? "general" : "textbook";
}

const asText = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

export function readIntake(raw: unknown): IntakeDraft | null {
	if (!raw || typeof raw !== "object") return null;
	const value = raw as Record<string, unknown>;
	if (value.type !== "learning_path_intake" || !Array.isArray(value.courses)) return null;
	if (!["draft", "risk_pending", "confirmed"].includes(String(value.status))) return null;
	return value as unknown as IntakeDraft;
}

/** Session state of the intake: `none` when there is no draft at all. */
export function intakeStatusOf(intake: IntakeDraft | null): IntakeStatus | "none" {
	return intake ? intake.status : "none";
}

export interface DraftToolCourse {
	title?: unknown;
	purpose?: unknown;
	source_mode?: unknown;
	no_textbook_reason?: unknown;
	source_textbook_id?: unknown;
	source_textbook_title?: unknown;
	source_outline_section_ids?: unknown;
}

/** section ids per textbook that a course may legally cite. */
export type SectionCatalog = Map<string, { title: string; sectionIds: Set<string> }>;

export function catalogOf(outlines: TextbookOutline[]): SectionCatalog {
	const catalog: SectionCatalog = new Map();
	for (const outline of outlines) {
		const entry = catalog.get(outline.textbook_id) ?? { title: outline.title, sectionIds: new Set<string>() };
		for (const section of outline.sections) {
			if (section.section_id && section.title) entry.sectionIds.add(section.section_id);
		}
		catalog.set(outline.textbook_id, entry);
	}
	return catalog;
}

/** Bindings already present in the current draft are trusted verbatim (validated when created). */
function sameBinding(course: IntakeCourse, existing: IntakeCourse[]): boolean {
	return existing.some(
		(old) =>
			sourceModeOf(old) === "textbook" &&
			old.source_textbook_id === course.source_textbook_id &&
			old.source_outline_section_ids.length === course.source_outline_section_ids.length &&
			old.source_outline_section_ids.every((id, index) => id === course.source_outline_section_ids[index]),
	);
}

export interface ValidatedCourses {
	courses: IntakeCourse[];
	errors: string[];
}

export interface CourseChecks {
	catalog: SectionCatalog;
	/** 当前草案里的课程，绑定没变就不用重新查目录。 */
	existing: IntakeCourse[];
	/** 本轮是否查看过已发布教材列表；没看过就不能断定没有合适的教材。 */
	textbooksListed: boolean;
}

function checkTextbookCourse(name: string, raw: DraftToolCourse, course: IntakeCourse, checks: CourseChecks): string[] {
	const { catalog, existing } = checks;
	const { source_textbook_id: textbookId, source_outline_section_ids: sectionIds } = course;
	const errors: string[] = [];
	if (asText(raw.no_textbook_reason)) errors.push(`${name}是教材课，不要填 no_textbook_reason。`);
	if (sectionIds.length < 1 || sectionIds.length > MAX_SOURCE_SECTIONS) {
		errors.push(`${name}必须绑定 1-${MAX_SOURCE_SECTIONS} 个教材小节。`);
	}
	if (new Set(sectionIds).size !== sectionIds.length) errors.push(`${name}绑定的教材小节不能重复。`);
	const textbook = catalog.get(textbookId);
	if (textbook) {
		course.source_textbook_title = textbook.title;
		const unknown = sectionIds.filter((id) => !textbook.sectionIds.has(id));
		if (unknown.length > 0 && !sameBinding(course, existing)) {
			errors.push(
				`${name}引用了教材「${textbook.title}」中不存在的小节 ID：${unknown.join("、")}。小节 ID 必须逐字复制目录中的 section_id。`,
			);
		}
	} else if (sameBinding(course, existing)) {
		course.source_textbook_title = existing.find((old) => old.source_textbook_id === textbookId)?.source_textbook_title ?? "";
	} else if (catalog.size === 0) {
		errors.push(`${name}：还没有查看任何教材目录。请先用 list_textbooks / get_textbook_outline 选出教材与小节，再提交草案。`);
	} else {
		errors.push(`${name}引用了不存在的教材 ID「${textbookId}」，只能使用你已用 get_textbook_outline 查看过的已发布教材。`);
	}
	return errors;
}

function checkGeneralCourse(name: string, raw: DraftToolCourse, course: IntakeCourse, checks: CourseChecks): string[] {
	const errors: string[] = [];
	if (course.source_textbook_id || asText(raw.source_textbook_title) || course.source_outline_section_ids.length > 0) {
		errors.push(`${name}是无教材课程（general），教材 ID 和小节 ID 必须留空；如果有合适的教材，请改用 textbook。`);
	}
	if (!checks.textbooksListed) {
		errors.push(`${name}：请先调用 list_textbooks 确认没有合适的已发布教材，再使用 general。`);
	}
	course.no_textbook_reason = asText(raw.no_textbook_reason);
	if (!course.no_textbook_reason) errors.push(`${name}缺少 no_textbook_reason（说明为什么已发布教材都不合适）。`);
	return errors;
}

function checkCourse(raw: DraftToolCourse, index: number, checks: CourseChecks): { course: IntakeCourse; errors: string[] } {
	const title = asText(raw?.title);
	const purpose = asText(raw?.purpose);
	const label = `第 ${index + 1} 门课`;
	const name = `${label}《${title}》`;
	const errors: string[] = [];
	if (!title) errors.push(`${label}缺少 title。`);
	if (!purpose) errors.push(`${name}缺少 purpose（说明这门课覆盖的学习边界）。`);
	const mode = asText(raw?.source_mode);
	if (mode && mode !== "textbook" && mode !== "general") {
		errors.push(`${name}的 source_mode 只能是 textbook 或 general。`);
	}
	const course: IntakeCourse = {
		title,
		purpose,
		source_mode: sourceModeOf({ source_mode: mode }),
		source_textbook_id: asText(raw?.source_textbook_id),
		source_textbook_title: "",
		source_outline_section_ids: Array.isArray(raw?.source_outline_section_ids)
			? raw.source_outline_section_ids.map(asText).filter(Boolean)
			: [],
	};
	const check = course.source_mode === "general" ? checkGeneralCourse : checkTextbookCourse;
	return { course, errors: [...errors, ...check(name, raw ?? {}, course, checks)] };
}

/**
 * Deterministic source check: a textbook course must cite a real textbook and real section ids
 * from the catalog (or an unchanged binding of the current draft); a general course must cite
 * nothing. Both kinds may share a draft. Errors name the exact offending items so the model can
 * fix them in-place.
 */
export function validateDraftCourses(rawCourses: unknown, checks: CourseChecks): ValidatedCourses {
	if (!Array.isArray(rawCourses)) {
		return { courses: [], errors: ["courses 必须是 4-8 门课程的数组。"] };
	}
	const errors: string[] = [];
	if (rawCourses.length < MIN_COURSES || rawCourses.length > MAX_COURSES) {
		errors.push(`课程数量必须在 ${MIN_COURSES}-${MAX_COURSES} 门之间，当前是 ${rawCourses.length} 门。`);
	}
	const checked = rawCourses.map((raw: DraftToolCourse, index) => checkCourse(raw, index, checks));
	return {
		courses: checked.map((item) => item.course),
		errors: [...errors, ...checked.flatMap((item) => item.errors)],
	};
}

/** 这份草案里新出现的无教材课程，需要登记知识缺口。 */
export function newGeneralCourses(courses: IntakeCourse[], existing: IntakeCourse[]): IntakeCourse[] {
	const known = new Set(existing.filter((course) => sourceModeOf(course) === "general").map((course) => course.title));
	return courses.filter((course) => sourceModeOf(course) === "general" && !known.has(course.title));
}

/** 草案不嵌套保存更早的草案。 */
function withoutHistory(intake: IntakeDraft): IntakeDraft {
	const { previous_draft: _dropped, ...rest } = intake;
	return rest;
}

/** 修改前的草案：连续几次修改都在等确认时，仍然回到最初那一份。 */
export function draftBeforeRevision(intake: IntakeDraft | null): IntakeDraft | null {
	if (!intake) return null;
	return intake.status === "risk_pending" ? (intake.previous_draft ?? null) : withoutHistory(intake);
}

/** 学生是否已经看过并同意这些风险；内容有变化就要重新确认。 */
export function risksAcknowledged(intake: IntakeDraft, impact: PathImpact): boolean {
	return impact.warnings.length === 0 || (
		(intake.status === "risk_pending" || intake.status === "confirmed")
		&& intake.impact_fingerprint === impact.fingerprint
	);
}

export function confirmedDraft(intake: IntakeDraft, impact: PathImpact): IntakeDraft {
	return {
		...intake,
		status: "confirmed",
		requires_second_confirmation: false,
		risk_warnings: [],
		impact_fingerprint: impact.fingerprint,
	};
}

/** 反悔时恢复的草案：修改前的那一份；草案没被改过时就是它自己。 */
function draftToRestore(intake: IntakeDraft): IntakeDraft | null {
	if (intake.previous_draft !== undefined) return intake.previous_draft;
	return intake.status === "risk_pending" ? null : { ...withoutHistory(intake), status: "draft" };
}

/** 保存时发现内容变了：有要删的就等二次确认，没有就等学生重新确认草案。 */
export function draftAfterImpactChange(intake: IntakeDraft, impact: PathImpact): IntakeDraft {
	if (impact.warnings.length > 0) return riskPendingDraft(intake, impact);
	return { ...withoutHistory(intake), status: "draft", impact_fingerprint: impact.fingerprint };
}

export function riskPendingDraft(intake: IntakeDraft, impact: PathImpact): IntakeDraft {
	return {
		...withoutHistory(intake),
		status: "risk_pending",
		requires_second_confirmation: true,
		risk_warnings: impact.warnings,
		impact_fingerprint: impact.fingerprint,
		previous_draft: draftToRestore(intake),
	};
}

export function buildDraft(input: {
	profile: Record<string, unknown> | null;
	previous: IntakeDraft | null;
	learningTopic: string;
	courses: IntakeCourse[];
	reasons: string[];
	modificationSummary: string;
	impact: PathImpact;
}): IntakeDraft {
	const confirmed = ((input.profile?.confirmed_info as Record<string, unknown> | undefined) ?? {}) as Record<string, unknown>;
	const gradeName = asText(confirmed.current_grade);
	const risky = input.impact.warnings.length > 0;
	return {
		type: "learning_path_intake",
		status: risky ? "risk_pending" : "draft",
		grade_year: gradeYearFromCurrentGrade(gradeName),
		grade_name: gradeName,
		learning_topic: input.learningTopic,
		courses: input.courses,
		recommendation_reasons: input.reasons.length > 0 ? input.reasons : [`目标是学习${input.learningTopic}`],
		user_modification_summary: input.modificationSummary,
		risk_warnings: input.impact.warnings,
		impact_fingerprint: input.impact.fingerprint,
		requires_second_confirmation: risky,
		...(risky ? { previous_draft: draftBeforeRevision(input.previous) } : {}),
	};
}

export function courseSourceText(course: IntakeCourse): string {
	return sourceModeOf(course) === "general" ? GENERAL_SOURCE_NOTE : `依据教材《${course.source_textbook_title}》`;
}

export function impactChangedText(draft: IntakeDraft): string {
	const reason = draft.status === "risk_pending" ? "你确认之后，要删除的内容有了变化" : "你确认之后，学习路径已在别处更新";
	return draftResponseText(draft, `${reason}，这份草稿还没有生成学习路径，请重新确认。`);
}

/** 模型写的句子常自带句号；要拼进更长的句子时先去掉。 */
export function withoutFullStop(sentence: string): string {
	return sentence.trim().replace(/[。．.；;]+$/u, "");
}

export function draftResponseText(
	intake: IntakeDraft,
	opening = "课程草稿已整理好，确认后再生成学习路径。",
): string {
	// 段落之间必须空行：界面按 Markdown 渲染，单个换行会并进上一段或上一个列表项。
	const courses = intake.courses.map((course, index) => `${index + 1}. ${course.title}：${course.purpose}（${courseSourceText(course)}）`);
	const blocks = [
		opening,
		`推荐理由：${intake.recommendation_reasons.map(withoutFullStop).join("；")}。`,
		`年级：${intake.grade_name}；主题：${intake.learning_topic}。`,
		"课程草稿：",
		courses.join("\n"),
	];
	if (intake.status === "risk_pending") {
		blocks.push("注意：按这份草稿生成学习路径，会删除以下已有内容：");
		blocks.push(intake.risk_warnings.map((warning) => `- ${warning}`).join("\n"));
		blocks.push(
			"没有列出的课程，内容和进度都会保留。确认删除并继续，请直接告诉我；想保留原路径，可以说“先不改”。",
		);
	} else {
		blocks.push("确认后会按这份草稿生成正式学习路径。想改的话，直接告诉我怎么调整。");
	}
	return blocks.join("\n\n");
}

/** `restored` 是取消后留下的草案；为 null 表示之前没有草案，这份修改已清除。 */
export function riskCancelledText(restored: IntakeDraft | null): string {
	if (!restored) return "好的，学习路径没有改动，这份修改草稿已清除。想调整时再告诉我。";
	const titles = restored.courses.map((course) => `《${course.title}》`).join("、");
	return `好的，学习路径没有改动，课程草稿已恢复到这次修改之前：${titles}。你也可以继续告诉我哪里需要修改。`;
}

/** 给模型看的草案：不带内部的历史与确认记录。 */
export function draftForPrompt(intake: IntakeDraft): Record<string, unknown> {
	const { previous_draft: _previous, impact_fingerprint: _fingerprint, ...rest } = intake;
	return rest;
}

/** 模型登记缺口后没有继续规划、也没有说话时的兜底回复。 */
export function gapOnlyText(topics: string[], hasDraft: boolean): string {
	const kept = hasDraft ? "你原有的课程草稿已为你保留。" : "";
	return `知识库暂无覆盖${topics.map((topic) => `「${topic}」`).join("、")}的已发布教材，已加入管理员待办。${kept}需要的话，我可以先不用教材为你规划课程，直接告诉我“继续规划”即可。`;
}

export function outlineText(outline: TextbookOutline): string {
	const sections = outline.sections.map((section) => `- ${section.section_id}｜${section.title}`).join("\n");
	return `教材 ${outline.textbook_id}｜${outline.title}\n${sections}`;
}
