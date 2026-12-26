import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import type { OutlineSourceContext, OutlineSourceCourse, TextbookOutline } from "../src/backendClient.js";
import {
	type CourseChecks,
	type IntakeCourse,
	catalogOf,
	draftResponseText,
	newGeneralCourses,
	sourceModeOf,
	validateDraftCourses,
} from "../src/chat/intakeContract.js";
import { parseOutlineRequest, withoutOutlineMarker } from "../src/chat/outlineRequest.js";
import { validatePlan } from "../src/chat/pathAgent.js";
import { CHAT_USER, baseContext, completeProfile, pathContext, setupChatHarness } from "./chatHarness.js";
import { delegate as delegateIntake, intake, plan } from "./pathScript.js";

interface MixedFixture {
	learning_topic: string;
	textbooks: TextbookOutline[];
	submitted_courses: Array<Record<string, unknown>>;
	accepted_courses: IntakeCourse[];
}

/** 后端 tests/test_source_mode_flow.py 用同一份文件，从 accepted_courses 继续走路径、大纲和正文。 */
const MIXED = JSON.parse(
	readFileSync(new URL("../../contracts/internal/mixed-source-courses.json", import.meta.url), "utf8"),
) as MixedFixture;

const h = setupChatHarness();
beforeEach(() => h.reset());

const checks = (overrides: Partial<CourseChecks> = {}): CourseChecks => ({
	catalog: catalogOf(MIXED.textbooks),
	existing: [],
	textbooksListed: true,
	...overrides,
});
const submitted = () => structuredClone(MIXED.submitted_courses);
const errorsOf = (courses: unknown, overrides: Partial<CourseChecks> = {}) => validateDraftCourses(courses, checks(overrides)).errors.join("\n");
type Response = Awaited<ReturnType<typeof h.send>>;
const textOf = (res: Response) => String(res.frames.find((f) => f.event === "message_completed")?.data.full_text);

describe("mixed draft validation", () => {
	it("accepts general and textbook courses in one draft", () => {
		expect(validateDraftCourses(submitted(), checks())).toEqual({ courses: MIXED.accepted_courses, errors: [] });
	});

	it.each([
		["缺 source_mode，按教材课处理", { source_mode: undefined, source_textbook_id: "", source_outline_section_ids: [] }],
		["写明 textbook", { source_textbook_id: "", source_outline_section_ids: [] }],
		["只丢小节", { source_outline_section_ids: [] }],
	])("a textbook course that lost its binding is still an error: %s", (_name, lost) => {
		const courses = submitted();
		Object.assign(courses[1]!, lost);
		expect(errorsOf(courses)).toContain("必须绑定 1-7 个教材小节");
	});

	it("a general course must be empty-handed, explained, and preceded by a catalog lookup", () => {
		const bound = submitted();
		bound[0]!.source_textbook_id = "textbook-2";
		expect(errorsOf(bound)).toContain("必须留空");
		const silent = submitted();
		delete silent[0]!.no_textbook_reason;
		expect(errorsOf(silent)).toContain("no_textbook_reason");
		expect(errorsOf(submitted(), { textbooksListed: false })).toContain("请先调用 list_textbooks");
		const typo = submitted();
		typo[0]!.source_mode = "none";
		expect(errorsOf(typo)).toContain("只能是 textbook 或 general");
	});

	it("a general course never vouches for a binding, and only new ones count as gaps", () => {
		const courses = submitted();
		const existing = [{ ...MIXED.accepted_courses[1]!, source_mode: "general" as const }];
		expect(errorsOf(courses, { catalog: new Map(), existing })).toContain("还没有查看任何教材目录");
		expect(newGeneralCourses(MIXED.accepted_courses, []).map((c) => c.title)).toEqual(["基础护理操作"]);
		expect(newGeneralCourses(MIXED.accepted_courses, MIXED.accepted_courses)).toEqual([]);
	});

	it("tells the student which courses use a textbook", () => {
		const draft = { ...intake("draft"), courses: MIXED.accepted_courses };
		const text = draftResponseText(draft);
		const punctuated = draftResponseText({ ...draft, recommendation_reasons: ["先学解剖。", "再学护理；"] });
		expect(punctuated).toContain("推荐理由：先学解剖；再学护理。");
		expect(text).toContain("基础护理操作：掌握生命体征测量和无菌操作的完整步骤（AI 编写，未引用教材）");
		expect(text).toContain("（依据教材《Data Structures 2》）");
		expect(sourceModeOf({})).toBe("textbook");
	});
});

describe("planning without a textbook", () => {
	const ctx = (id: string, state: Record<string, unknown> = {}) =>
		h.backend.contexts.set(`${CHAT_USER}:${id}`, baseContext(id, { profile: completeProfile(), has_complete_profile: true, session_state: state }));
	const generalDraft = {
		tool: "propose_or_revise_draft",
		args: {
			learning_topic: "基础护理",
			courses: ["生命体征测量", "无菌操作", "护理记录", "健康宣教"].map((title) => ({
				title,
				purpose: `掌握${title}`,
				source_mode: "general",
				no_textbook_reason: "没有护理类教材",
			})),
		},
	} as const;
	const list = { tool: "list_textbooks", args: {} } as const;
	const savedDraft = () => (h.backend.turns[0]?.turn.session_state_patch as any)?.learning_path_intake;

	it("reporting a gap no longer stops the plan", async () => {
		ctx("g1");
		h.primary.queue.push(delegateIntake, list, { tool: "report_missing_textbook", args: { topic: "基础护理" } }, generalDraft);
		const res = await h.send("g1", "我想学基础护理");
		expect(savedDraft().status).toBe("draft");
		expect(savedDraft().courses.every((c: IntakeCourse) => c.source_mode === "general")).toBe(true);
		expect(textOf(res)).toContain("AI 编写，未引用教材");
		expect(h.backend.gaps.map((g) => g.topic)).toEqual(["基础护理"]);
		expect(res.frames.filter((f) => f.data.update_type === "knowledge_gap_recorded")).toHaveLength(1);
	});

	it("registers the gap itself when the model forgets to", async () => {
		ctx("g2");
		h.primary.queue.push(delegateIntake, list, generalDraft);
		await h.send("g2", "我想学基础护理");
		expect(savedDraft().status).toBe("draft");
		expect(h.backend.gaps.map((g) => g.topic)).toEqual(["基础护理"]);
	});

	it.each([
		["中文", "护".repeat(4000)],
		["表情等占两个编码单元的字符", "🩺".repeat(2000)],
	])("keeps the gap within the backend limits for a very long message: %s", async (_name, message) => {
		ctx("g4");
		h.primary.queue.push(delegateIntake, list, { ...generalDraft, args: { ...generalDraft.args, learning_topic: "护理".repeat(150) } });
		await h.send("g4", message);
		const gap = h.backend.gaps[0]!;
		expect([...gap.summary].length).toBeLessThanOrEqual(4000);
		expect(gap.summary).toContain("总结");
		expect(() => encodeURIComponent(gap.summary)).not.toThrow();
		expect([...gap.topic].length).toBeLessThanOrEqual(200);
		expect(savedDraft().status).toBe("draft");
	});

	it("still delivers the draft when the gap cannot be registered", async () => {
		ctx("g5");
		h.backend.registerKnowledgeGap = async () => {
			throw new Error("backend down");
		};
		h.primary.queue.push(delegateIntake, list, generalDraft);
		const res = await h.send("g5", "我想学基础护理");
		expect(savedDraft().status).toBe("draft");
		expect(res.frames.filter((f) => f.data.update_type === "knowledge_gap_recorded")).toHaveLength(0);
	});

	it.each([
		["a search of the whole library is enough", "vector", 1, "draft"],
		["a search that missed some textbooks is not", "vector", 0, undefined],
		["a search that only matched words is not", "full_text", 1, undefined],
	] as const)("%s to say that no textbook fits", async (_name, mode, searchable, status) => {
		ctx("g6");
		h.backend.searchSections = async () => ({ mode, results: [], published_total: 1, searchable_total: searchable });
		h.primary.queue.push(delegateIntake, { tool: "search_sections", args: { query: "nursing" } }, generalDraft, { text: "好的。" });
		await h.send("g6", "我想学基础护理");
		expect(savedDraft()?.status).toBe(status);
	});

	it("a search of an empty library needs no second look", async () => {
		ctx("g7");
		// With nothing published the backend has no vectors, so it answers by words.
		h.backend.searchSections = async () => ({ mode: "full_text", results: [], published_total: 0, searchable_total: 0 });
		h.primary.queue.push(delegateIntake, { tool: "search_sections", args: { query: "nursing" } }, generalDraft, { text: "好的。" });
		await h.send("g7", "我想学基础护理");
		expect(JSON.stringify(h.primary.requests)).not.toContain("请先调用 list_textbooks");
		expect(savedDraft()?.status).toBe("draft");
	});

	it("refuses general courses until the catalog was looked at", async () => {
		ctx("g3");
		h.primary.queue.push(delegateIntake, generalDraft, list, generalDraft);
		await h.send("g3", "我想学基础护理");
		expect(JSON.stringify(h.primary.requests[2]!.body.messages)).toContain("请先调用 list_textbooks");
		expect(savedDraft().status).toBe("draft");
	});
});

it("a plan must fill in the outcome fields instead of leaving them to defaults", () => {
	const blank = { ...plan(), desired_outcome: " ", four_year_outcome: "", next_action: "" };
	const errors = validatePlan(blank, intake("draft") as never).join();
	for (const key of ["desired_outcome", "four_year_outcome", "next_action"]) expect(errors).toContain(key);
});

const general: OutlineSourceCourse = {
	course_node_id: "year_3_course_1",
	course_name: "基础护理操作",
	grade_year: "year_3",
	source_mode: "general",
	source_textbook_id: "",
	source_textbook_title: "",
	naming_context: { course_name: "基础护理操作", stage_plan: ["入门", "实践", "复盘"] },
	skeleton: [],
};
const sections = (chapters: number, childless = 0) =>
	Array.from({ length: chapters }, (_, i) => String(i + 1)).flatMap((id) => {
		const text = { title: `章节 ${id}`, description: "说明", key_knowledge_points: ["体温测量"] };
		const chapter = { section_id: id, parent_section_id: "", ...text };
		return Number(id) === childless ? [chapter] : [chapter, { section_id: `${id}.1`, parent_section_id: id, ...text }];
	});
const submitGeneral = (chapters: number, childless?: number) =>
	({ tool: "submit_outline_naming", args: { personalization_summary: "先练测量", sections: sections(chapters, childless) } }) as const;
const outlineContext = (overrides: Partial<OutlineSourceContext> = {}): OutlineSourceContext => ({
	grade_year: "year_3",
	current_course_id: "year_3_course_1",
	path_fingerprints: { year_3: "fp-1" },
	courses: [general],
	...overrides,
});
const buttonQuery = "[COURSE_OUTLINE_GENERATION]\ncourse_node_id: year_3_course_1\n[/COURSE_OUTLINE_GENERATION]\n为《基础护理操作》生成大纲";

describe("outline button", () => {
	it("parses only the exact protocol form", () => {
		expect(parseOutlineRequest(buttonQuery)).toBe("year_3_course_1");
		expect(parseOutlineRequest("[COURSE_OUTLINE_GENERATION]\r\ncourse_node_id: abc")).toBe("abc");
		expect(parseOutlineRequest("[COURSE_OUTLINE_GENERATION]\n为《操作系统》生成大纲")).toBeNull();
		expect(parseOutlineRequest("course_node_id: abc 生成大纲")).toBeNull();
		expect(withoutOutlineMarker(buttonQuery)).toBe("为《基础护理操作》生成大纲");
		expect(withoutOutlineMarker("[COURSE_OUTLINE_GENERATION]\ncourse_node_id: abc")).toBe("请生成这门课的大纲");
	});

	it("goes straight to the outline node, even with a pending regeneration question", async () => {
		const context = pathContext("b1", false);
		context.session_state = { pending_leaf_regeneration: { course_id: "course-os", section_id: "1.1", request_type: "chapter_resource" } };
		h.backend.contexts.set(`${CHAT_USER}:b1`, context);
		h.backend.outlineContext = outlineContext();
		h.primary.queue.push(submitGeneral(3, 2), submitGeneral(3));
		const res = await h.send("b1", buttonQuery);
		expect(h.backend.outlineLookups).toEqual(["year_3_course_1"]);
		// 没有总控调用：两次请求都是大纲智能体，第二次按后端的具体错误修正。
		expect(h.primary.requests).toHaveLength(2);
		const prompt = String(h.primary.requests[0]!.body.messages[0].content);
		expect(prompt).toContain("这门课没有合适的已发布教材");
		expect(prompt).not.toContain("COURSE_OUTLINE_GENERATION");
		expect(JSON.stringify(h.primary.requests[1]!.body.messages)).toContain("第 2 章至少要有一个小节");
		expect(h.backend.savedOutlines).toHaveLength(1);
		expect(textOf(res)).toContain("AI 编写，未引用教材");
		expect(textOf(res)).not.toContain("教材《");
		expect(h.backend.turns[0]!.turn.session_state_patch).toEqual({ pending_leaf_regeneration: null });
	});

	it("a course outside the student's path is refused before any model call", async () => {
		h.backend.contexts.set(`${CHAT_USER}:b2`, pathContext("b2", false));
		h.backend.outlineContext = "没有找到这门课程，请从你的学习路径中选择。";
		const res = await h.send("b2", buttonQuery);
		expect(h.primary.requests).toHaveLength(0);
		expect(textOf(res)).toContain("没有找到这门课程");
		expect(h.backend.savedOutlines).toHaveLength(0);
	});

	it("reports a course whose source is broken and still generates the others", async () => {
		h.backend.contexts.set(`${CHAT_USER}:b3`, pathContext("b3", false));
		const reason = "《线性结构》没有绑定教材小节，请重新生成学习路径。";
		h.backend.outlineContext = outlineContext({
			failed_courses: [{ course_node_id: "year_3_course_2", course_name: "线性结构", reason }],
		});
		h.primary.queue.push({ tool: "delegate_course_knowledge", args: { course_ref: "__all_current_grade__", reason: "全部" } }, submitGeneral(3));
		const res = await h.send("b3", "为本年级所有课程生成大纲");
		expect(h.backend.savedOutlines[0]!.outlines).toHaveLength(1);
		expect(textOf(res)).toContain(reason);
		expect(textOf(res)).not.toContain("单独补生成");
	});
});
