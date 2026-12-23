import type { AgentTool, AgentToolResult } from "@earendil-works/pi-agent-core";
import { arr, obj, str } from "@earendil-works/pi-schema";
import type { BackendClient, OutlineRebuildImpact, OutlineSourceContext, OutlineSourceCourse } from "../backendClient.js";
import { OutlineRebuildConflict } from "../backendClient.js";
import { BackendBusinessError, GatewayError } from "../errors.js";
import type { AgentStreamHandle } from "../models/runtime.js";
import { runAgent } from "./agentRunner.js";
import { MAX_GENERAL_CORRECTIONS, GENERAL_OUTLINE_SCHEMA, buildGeneralOutlinePrompt } from "./generalOutline.js";
import { GENERAL_SOURCE_NOTE, sourceModeOf, withoutFullStop } from "./intakeContract.js";

export const ALL_CURRENT_GRADE = "__all_current_grade__";
/** One in-place repair of the Chinese naming; the compliance check itself lives in the backend. */
export const MAX_NAMING_CORRECTIONS = 1;
export const DEFAULT_OUTLINE_CONCURRENCY = 2;
export const ALREADY_SAVED_TEXT = "这些课程在生成期间已经有了大纲，本次没有改动。";

const NAMING_SCHEMA = obj({
	personalization_summary: str(),
	sections: arr(
		obj({
			section_id: str(),
			title: str(),
			description: str(),
			key_knowledge_points: arr(str()),
		}),
	),
});

export interface OutlineFailure {
	courseName: string;
	reason: string;
	/** 来源有问题（后端给出的原因），重试没有用。 */
	sourceProblem?: boolean;
}

export type OutlineOutcome =
	| {
			kind: "generated";
			text: string;
			savedCourseIds: string[];
			failures: OutlineFailure[];
			gradeYear: string;
	  }
	| { kind: "blocked"; text: string }
	/** 重写会失去已有内容：什么都没改，等学生确认。 */
	| { kind: "needs_confirmation"; text: string; impact: OutlineRebuildImpact }
	| { kind: "path_changed"; text: string }
	| { kind: "failed"; text: string };

export interface OutlineAgentInput {
	handle: AgentStreamHandle;
	backend: BackendClient;
	userUid: string;
	courseRef: string;
	/** 学生已确认的重写影响。 */
	confirmedImpact?: string;
	userText: string;
	concurrency?: number;
	signal?: AbortSignal;
	emitProgress: (message: string) => void;
}

function text(value: string, extra: Partial<AgentToolResult<unknown>> = {}): AgentToolResult<unknown> {
	return { content: [{ type: "text", text: value }], details: undefined, ...extra };
}

export function buildNamingPrompt(course: OutlineSourceCourse, userText: string): string {
	const sections = course.skeleton.map((section) => ({
		section_id: section.section_id,
		level: section.depth === 1 ? "章" : "节",
		parent: section.parent_section_id,
		source_titles: section.source_section_titles ?? [],
		source_chars: section.source_content_chars ?? 0,
		part:
			section.source_chunk_total && section.source_chunk_total > 1
				? `教材小节被拆成 ${section.source_chunk_total} 个部分，这是第 ${section.source_chunk_index} 部分`
				: undefined,
	}));
	return [
		"你是 OneTree 的「课程大纲智能体」。后端已经确定了章节结构与教材来源绑定，你只负责为每个学生端章节起中文教学标题、写说明和知识点。",
		"规则：",
		"1. 调用 submit_outline_naming 提交，sections 必须覆盖下面列出的每一个 section_id，不能多也不能少。",
		"2. title、description、key_knowledge_points 使用自然的简体中文教学表达；知识点可以在中文后用括号注明外文术语，例如「现在完成时（Present Perfect）」。",
		"3. 不得直接复制英文教材标题，也不得出现 sec_1_1 这类教材内部编号。",
		"4. 同一教材小节被拆成多个部分时，用不同的中文标题体现各部分内容的递进，不要重复。",
		"5. personalization_summary 用一两句话说明这份大纲如何贴合该学生的课程目标与节奏。",
		"6. 工具返回错误时按错误信息修正后重新提交；一次提交即可，不要输出长文。",
		`课程：${JSON.stringify(course.naming_context)}`,
		`教材：${course.source_textbook_title}`,
		`章节结构：\n${JSON.stringify(sections, null, 1)}`,
		`学生最新输入：${userText}`,
	].join("\n");
}

export function sectionTextsOf(params: any): Record<string, unknown> {
	const texts: Record<string, unknown> = {};
	for (const item of Array.isArray(params?.sections) ? params.sections : []) {
		const id = String(item?.section_id ?? "").trim();
		if (!id) continue;
		texts[id] = {
			title: item.title,
			description: item.description,
			key_knowledge_points: item.key_knowledge_points,
		};
	}
	return texts;
}

interface SubmitSpec {
	schema: AgentTool<any>["parameters"];
	description: string;
	prompt: string;
	userText: string;
	maxCorrections: number;
	namingOf(params: any): Record<string, unknown>;
}

/** 教材课只给既有章节起名；无教材课由模型提交完整的章节列表。 */
function submitSpecOf(course: OutlineSourceCourse, userText: string): SubmitSpec {
	if (sourceModeOf(course) === "general") {
		return {
			schema: GENERAL_OUTLINE_SCHEMA,
			description: "提交该课程的全部章和小节（编号、标题、说明与知识点）；系统会校验结构并装配正式大纲。",
			prompt: buildGeneralOutlinePrompt(course, userText),
			userText: "请为这门课程编写章节大纲并提交。",
			maxCorrections: MAX_GENERAL_CORRECTIONS,
			namingOf: (params) => ({
				personalization_summary: params?.personalization_summary,
				sections: Array.isArray(params?.sections) ? params.sections : [],
			}),
		};
	}
	return {
		schema: NAMING_SCHEMA,
		description: "提交该课程每个章节的中文标题、说明与知识点；系统会校验并装配正式大纲。",
		prompt: buildNamingPrompt(course, userText),
		userText: "请为这门课程的章节命名并提交。",
		maxCorrections: MAX_NAMING_CORRECTIONS,
		namingOf: (params) => ({
			personalization_summary: params?.personalization_summary,
			section_texts: sectionTextsOf(params),
		}),
	};
}

/** Name (or, without a textbook, write) one course's sections, validating through the backend. */
export async function nameCourseOutline(
	input: OutlineAgentInput,
	course: OutlineSourceCourse,
): Promise<Record<string, unknown>> {
	const spec = submitSpecOf(course, input.userText);
	let outline: Record<string, unknown> | undefined;
	let failures = 0;
	let lastReason = "";

	const submit: AgentTool<any> = {
		name: "submit_outline_naming",
		label: "提交章节命名",
		description: spec.description,
		parameters: spec.schema,
		async execute(_id, params: any) {
			const fail = (message: string): AgentToolResult<unknown> => {
				failures += 1;
				lastReason = message;
				if (failures > spec.maxCorrections) {
					return text("多次修正后仍未通过，已停止。", { terminate: true, isError: true });
				}
				return text(`章节命名未通过，请修正后重新提交：\n- ${message}`, { isError: true });
			};
			try {
				({ outline } = await input.backend.composeOutline(input.userUid, course, spec.namingOf(params)));
			} catch (error) {
				if (error instanceof BackendBusinessError && error.status === 422) return fail(error.detail);
				throw error;
			}
			return text("大纲已装配。", { terminate: true });
		},
	};

	await runAgent({
		handle: input.handle,
		systemPrompt: spec.prompt,
		tools: [submit],
		history: [],
		userText: spec.userText,
		signal: input.signal,
		shouldStop: () => outline !== undefined || failures > spec.maxCorrections,
		maxTurns: spec.maxCorrections + 3,
	});
	if (!outline) throw new Error(lastReason || "模型未提交章节命名");
	return outline;
}

/** Run `worker` over `items` with at most `limit` in flight, preserving result order. */
export async function mapWithConcurrency<T, R>(
	items: T[],
	limit: number,
	worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
	const results = new Array<R>(items.length);
	let next = 0;
	const lanes = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
		for (;;) {
			const index = next++;
			if (index >= items.length) return;
			results[index] = await worker(items[index]!, index);
		}
	});
	await Promise.all(lanes);
	return results;
}

function generalSummary(outlines: Record<string, unknown>[], courses: OutlineSourceCourse[]): string {
	const names = outlines
		.filter((outline) => courses.some((c) => c.course_node_id === outline.course_id && sourceModeOf(c) === "general"))
		.map((outline) => `《${String(outline.course_name ?? "").trim()}》`);
	return names.length > 0 ? `\n\n${names.join("、")}的大纲由 ${GENERAL_SOURCE_NOTE}。` : "";
}

function textbookSummary(outlines: Record<string, unknown>[], courses: OutlineSourceCourse[]): string {
	const lines: string[] = [];
	for (const outline of outlines) {
		const source = courses.find((c) => c.course_node_id === outline.course_id);
		const sections = Array.isArray(outline.sections) ? (outline.sections as Array<Record<string, unknown>>) : [];
		const titles = sections
			.filter((s) => s.depth === 2)
			.map((s) => String(s.title ?? "").trim())
			.filter(Boolean);
		if (!source?.source_textbook_title) continue;
		const limit = 8;
		const shown = titles
			.slice(0, limit)
			.map((t) => `「${t}」`)
			.join("、");
		const tail = titles.length > limit ? `等共 ${titles.length} 个章节/小节` : "";
		lines.push(shown ? `教材《${source.source_textbook_title}》（运用了${shown}${tail}）` : `教材《${source.source_textbook_title}》`);
	}
	return lines.length > 0 ? `\n\n在生成大纲时，我主要运用了知识库中以下教材及内容：\n- ${lines.join("\n- ")}` : "";
}

export function outlineSummaryText(
	outlines: Record<string, unknown>[],
	courses: OutlineSourceCourse[],
	failures: OutlineFailure[],
	allGrade: boolean,
): string {
	const refs = textbookSummary(outlines, courses) + generalSummary(outlines, courses);
	let head: string;
	if (outlines.length === 0) {
		head = "";
	} else if (allGrade && outlines.length + failures.length > 1) {
		head = `本年级 ${outlines.length} 门课程的章节大纲已生成。`;
	} else {
		const name = String(outlines[0]?.course_name ?? "").trim();
		const summary = withoutFullStop(String(outlines[0]?.personalization_summary ?? ""));
		head = `${[`课程大纲已生成：《${name}》`, summary].filter(Boolean).join("，")}。`;
	}
	const retryable = failures.filter((f) => !f.sourceProblem);
	const failureText =
		retryable.length > 0
			? `\n\n以下课程大纲生成失败：${retryable.map((f) => `《${f.courseName}》`).join("、")}。已生成的大纲不受影响，你可以说“单独补生成《${retryable[0]!.courseName}》大纲”来重试。`
			: "";
	return `${head}${refs}${failureText}${sourceProblemText(failures)}`.trim();
}

function sourceProblemText(failures: OutlineFailure[]): string {
	const reasons = failures.filter((f) => f.sourceProblem).map((f) => `- ${f.reason}`);
	return reasons.length > 0 ? `\n\n以下课程暂时不能生成大纲：\n${reasons.join("\n")}` : "";
}

function needsConfirmation(impact: OutlineRebuildImpact): OutlineOutcome {
	return {
		kind: "needs_confirmation",
		impact,
		text: `《${impact.course_name}》已有大纲。重写后章节可能变化，会删除：${impact.losses.join("、")}。确认重写请直接告诉我；不确认就保持现状。`,
	};
}

/** 单门课的重写带上课程 id 和影响指纹；批量只补缺，不带。 */
async function saveAndSummarize(
	input: OutlineAgentInput,
	context: OutlineSourceContext,
	outlines: Record<string, unknown>[],
	failures: OutlineFailure[],
): Promise<OutlineOutcome> {
	const allGrade = input.courseRef.trim() === ALL_CURRENT_GRADE;
	try {
		const { saved_course_ids: saved } = await input.backend.saveOutlines(
			input.userUid,
			context.path_fingerprints,
			outlines,
			allGrade ? undefined : context.courses[0]!.course_node_id,
			context.rebuild_impact?.fingerprint,
		);
		const written = outlines.filter((outline) => saved.includes(String(outline.course_id)));
		if (written.length === 0) return { kind: "blocked", text: ALREADY_SAVED_TEXT };
		return {
			kind: "generated",
			text: outlineSummaryText(written, context.courses, failures, allGrade),
			savedCourseIds: saved,
			failures,
			gradeYear: context.grade_year,
		};
	} catch (error) {
		if (error instanceof OutlineRebuildConflict) return needsConfirmation(error.impact);
		if (error instanceof BackendBusinessError && error.status === 409) return { kind: "path_changed", text: error.detail };
		throw error;
	}
}

export async function runOutlineAgent(input: OutlineAgentInput): Promise<OutlineOutcome> {
	let context: OutlineSourceContext;
	try {
		context = await input.backend.getOutlineSourceContext(input.userUid, input.courseRef);
	} catch (error) {
		// Unknown course, no path, textbook not visible: nothing may reach the model.
		if (error instanceof BackendBusinessError && error.status === 422) return { kind: "blocked", text: error.detail };
		throw error;
	}
	const impact = context.rebuild_impact;
	if (impact && impact.losses.length > 0 && impact.fingerprint !== input.confirmedImpact) return needsConfirmation(impact);
	const total = context.courses.length;
	const outlines: Record<string, unknown>[] = [];
	const failures: OutlineFailure[] = (context.failed_courses ?? []).map((item) => ({
		courseName: item.course_name,
		reason: item.reason,
		sourceProblem: true,
	}));
	let done = 0;

	await mapWithConcurrency(context.courses, input.concurrency ?? DEFAULT_OUTLINE_CONCURRENCY, async (course) => {
		try {
			outlines.push(await nameCourseOutline(input, course));
			done += 1;
			input.emitProgress(`已完成《${course.course_name}》大纲（${done}/${total}）`);
		} catch (error) {
			// An expired model authorisation fails every course the same way: surface it as such.
			if (error instanceof GatewayError && error.errorCode === "MODEL_OAUTH_EXPIRED") throw error;
			if (input.signal?.aborted) throw error;
			done += 1;
			failures.push({ courseName: course.course_name, reason: error instanceof Error ? error.message : String(error) });
			input.emitProgress(`《${course.course_name}》大纲生成失败（${done}/${total}）`);
		}
	});

	if (outlines.length === 0) {
		return {
			kind: "failed",
			text: `课程大纲生成失败：${failures
				.filter((f) => !f.sourceProblem)
				.map((f) => `《${f.courseName}》`)
				.join("、")}。请稍后重试。${sourceProblemText(failures)}`,
		};
	}
	// Keep path order regardless of which lane finished first.
	const order = new Map(context.courses.map((c, i) => [c.course_node_id, i]));
	outlines.sort((a, b) => (order.get(String(a.course_id)) ?? 0) - (order.get(String(b.course_id)) ?? 0));
	return saveAndSummarize(input, context, outlines, failures);
}
