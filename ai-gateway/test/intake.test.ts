import { beforeEach, describe, expect, it } from "vitest";
import {
	type IntakeCourse,
	catalogOf,
	draftBeforeRevision,
	riskPendingDraft,
	risksAcknowledged,
	validateDraftCourses,
} from "../src/chat/intakeContract.js";
import { toolNamesForStatus } from "../src/chat/intakeAgent.js";
import { validatePlan } from "../src/chat/pathAgent.js";
import type { PublishedTextbook, TextbookOutline } from "../src/backendClient.js";
import { CHAT_USER, baseContext, completeProfile, setupChatHarness } from "./chatHarness.js";
import { BackendBusinessError, internalServiceUnavailable } from "../src/errors.js";
import { impactOf } from "./helpers.js";
import { TITLES, delegate, intake, plan } from "./pathScript.js";

const h = setupChatHarness();
beforeEach(() => h.reset());

const CATALOG: PublishedTextbook[] = [
	{ textbook_id: "tb-ds", title: "数据结构教材", tags: ["数据结构"], section_count: 8 },
];
const DS_OUTLINE: TextbookOutline = {
	textbook_id: "tb-ds",
	title: "数据结构教材",
	sections: Array.from({ length: 8 }, (_, i) => ({ section_id: `tb-ds-s${i + 1}`, title: `小节 ${i + 1}` })),
};
const stockLibrary = () => {
	h.backend.textbooks = CATALOG;
	h.backend.textbookOutlines.set("tb-ds", DS_OUTLINE);
};
const browse = [
	{ tool: "list_textbooks", args: {} },
	{ tool: "open_chapter", args: { textbook_id: "tb-ds", chapter: 1 } },
] as const;

const course = (index: number, sections = [`tb-ds-s${index + 1}`]) => ({
	title: TITLES[index]!,
	purpose: `覆盖 ${TITLES[index]} 的学习边界`,
	source_textbook_id: "tb-ds",
	source_outline_section_ids: sections,
});
const toolCourses = () => TITLES.map((_, i) => course(i));


function ctx(sessionId: string, state: Record<string, unknown> = {}) {
	h.backend.contexts.set(
		`${CHAT_USER}:${sessionId}`,
		baseContext(sessionId, { profile: completeProfile(), has_complete_profile: true, session_state: state }),
	);
}



const patchOf = (index = 0) => h.backend.turns[index]?.turn.session_state_patch;
const savedIntake = (index = 0): any => (patchOf(index) as Record<string, unknown> | null | undefined)?.learning_path_intake;

describe("AC-1 draft Q&A does not trigger anything", () => {
	it("answers from the draft, keeps status draft, never reaches the path node", async () => {
		ctx("s1", { learning_path_intake: intake("draft") });
		h.primary.queue.push(delegate, { text: "第 2 门是线性结构实践，排在数据结构入门之后，因为要先理解复杂度。难度中等。" });
		const res = await h.send("s1", "第 2 门课会不会太难？为什么排在这里？");
		expect(res.frames.find((f) => f.event === "message_completed")?.data.full_text).toContain("线性结构");
		expect(h.backend.turns).toHaveLength(1);
		expect(patchOf()).toBeNull();
		expect(h.backend.assembled).toHaveLength(0);
		expect(h.backend.savedPaths).toHaveLength(0);
		// Tools by state: draft offers the catalog tools, propose and confirm (no cancel).
		expect(h.toolNames(h.primary, 1)).toEqual([
			"confirm_draft",
			"list_textbooks",
			"open_chapter",
			"open_textbook",
			"propose_or_revise_draft",
			"read_section",
			"report_missing_textbook",
			"search_sections",
		]);
		// The supervisor knows a draft exists and must route to the draft agent.
		const supervisorPrompt = h.primary.requests[0]!.body.messages[0].content as string;
		expect(supervisorPrompt).toContain("课程草案（状态 draft）");
	});

	it("tool availability follows the state machine (pure)", () => {
		const lookup = [
			"list_textbooks",
			"open_textbook",
			"open_chapter",
			"read_section",
			"search_sections",
			"report_missing_textbook",
			"propose_or_revise_draft",
		];
		expect(toolNamesForStatus("none")).toEqual(lookup);
		expect(toolNamesForStatus("draft")).toEqual([...lookup, "confirm_draft"]);
		expect(toolNamesForStatus("risk_pending")).toEqual([...lookup, "confirm_draft", "cancel_risk_revision"]);
	});
});

describe("AC-2 source binding validation and in-turn self-correction", () => {
	it("rejects a forged section id and the model repairs it within the same turn", async () => {
		ctx("s2");
		const forged = toolCourses();
		forged[1] = course(1, ["tb-ds-s99"]);
		stockLibrary();
		h.primary.queue.push(
			delegate,
			...browse,
			{ tool: "propose_or_revise_draft", args: { learning_topic: "数据结构", courses: forged } },
			{ tool: "propose_or_revise_draft", args: { learning_topic: "数据结构", courses: toolCourses() } },
		);
		const res = await h.send("s2", "帮我规划数据结构学习路径");
		expect(res.frames.some((f) => f.event === "error")).toBe(false);
		// The validator's concrete complaint was fed back to the model.
		const feedback = JSON.stringify(h.primary.requests[4]!.body.messages);
		expect(feedback).toContain("tb-ds-s99");
		expect(feedback).toContain("不存在的小节");
		const saved = patchOf()?.learning_path_intake as any;
		expect(saved.status).toBe("draft");
		expect(saved.courses[1].source_outline_section_ids).toEqual(["tb-ds-s2"]);
		expect(saved.courses.every((c: any) => c.source_textbook_title === "数据结构教材")).toBe(true);
		expect(h.backend.textbookLookups).toEqual(["list", "chapter:tb-ds/1"]);
		expect(res.frames.find((f) => f.event === "message_completed")?.data.full_text).toContain("课程草稿：");
	});

	it("gives up after the correction budget without storing an invalid draft", async () => {
		ctx("s2b");
		const forged = toolCourses();
		forged[0] = course(0, ["nope"]);
		stockLibrary();
		const bad = { tool: "propose_or_revise_draft", args: { learning_topic: "数据结构", courses: forged } } as const;
		h.primary.queue.push(delegate, ...browse, bad, bad, bad);
		const res = await h.send("s2b", "规划数据结构");
		expect(patchOf()).toBeNull();
		expect(res.frames.find((f) => f.event === "message_completed")?.data.full_text).toContain("课程草案生成失败");
	});

	it("a refusal by the backend tells the model how to rebind; the student never sees that hint", async () => {
		ctx("s-gap");
		stockLibrary();
		h.backend.impactWarnings = () => {
			throw new BackendBusinessError(422, "课程《复杂度》：中间缺少 tb-ds-s3（小节 3）。");
		};
		const attempt = { tool: "propose_or_revise_draft", args: { learning_topic: "数据结构", courses: toolCourses() } };
		h.primary.queue.push(delegate, ...browse, attempt, attempt, attempt);
		const res = await h.send("s-gap", "帮我规划数据结构");
		const seen = JSON.stringify(h.primary.requests.at(-1)!.body.messages);
		expect(seen).toContain("中间缺少 tb-ds-s3");
		expect(seen).toContain("先用 open_chapter 打开它所在的章再引用");
		const reply = String(res.frames.find((f) => f.event === "message_completed")?.data.full_text);
		expect(reply).toContain("中间缺少 tb-ds-s3");
		expect(reply).not.toContain("open_chapter");
		expect(savedIntake()).toBeUndefined();
	});

	it("refuses a draft proposed without having looked at any textbook outline", async () => {
		ctx("s2c");
		stockLibrary();
		h.primary.queue.push(
			delegate,
			{ tool: "propose_or_revise_draft", args: { learning_topic: "数据结构", courses: toolCourses() } },
			...browse,
			{ tool: "propose_or_revise_draft", args: { learning_topic: "数据结构", courses: toolCourses() } },
		);
		await h.send("s2c", "规划数据结构");
		expect(JSON.stringify(h.primary.requests[2]!.body.messages)).toContain("还没有查看任何教材目录");
		expect(savedIntake()?.status).toBe("draft");
	});

	it("validator unit: count, unknown textbook, unchanged existing binding is trusted", () => {
		const checks = (existing: IntakeCourse[] = []) => ({ catalog: catalogOf([DS_OUTLINE]), existing, textbooksListed: true });
		expect(validateDraftCourses(toolCourses().slice(0, 3), checks()).errors.join()).toContain("4-8");
		const alien = toolCourses();
		alien[0] = { ...course(0), source_textbook_id: "tb-ghost" };
		expect(validateDraftCourses(alien, checks()).errors.join()).toContain("tb-ghost");
		const old = intake("draft").courses;
		const kept = toolCourses();
		kept[0] = { ...course(0), source_textbook_id: "tb-old", source_outline_section_ids: ["old-1"] };
		const trusted = [{ ...old[0]!, source_textbook_id: "tb-old", source_textbook_title: "旧教材", source_outline_section_ids: ["old-1"] }];
		expect(validateDraftCourses(kept, checks(trusted)).errors).toEqual([]);
	});
});

describe("searching the library", () => {
	const proposeOn = (section: string) => ({
		tool: "propose_or_revise_draft",
		args: { learning_topic: "数据结构", courses: TITLES.map((_, i) => course(i, [section])) },
	});
	const search = { tool: "search_sections", args: { query: "array" } } as const;
	const lastToolResult = () => {
		const messages = h.primary.requests.at(-1)!.body.messages as Array<{ role: string; content: unknown }>;
		return JSON.stringify(messages.filter((message) => message.role === "tool").at(-1)!.content);
	};

	it("a section found by search is citable", async () => {
		ctx("s2e");
		stockLibrary();
		h.primary.queue.push(delegate, search, proposeOn("tb-ds-s1"));
		await h.send("s2e", "规划数据结构");
		expect(h.backend.textbookLookups).toEqual(["search:array"]);
		expect(savedIntake()?.status).toBe("draft");
	});

	it("a section no tool returned is rejected", async () => {
		ctx("s2f");
		stockLibrary();
		h.primary.queue.push(delegate, search, proposeOn("tb-ds-s2"), { text: "好的。" });
		await h.send("s2f", "规划数据结构");
		expect(lastToolResult()).toContain("不存在的小节 ID：tb-ds-s2");
		expect(savedIntake()).toBeUndefined();
	});

	it("an existing draft keeps its textbook names when a section was only read", async () => {
		ctx("s2i", { learning_path_intake: intake("draft") });
		stockLibrary();
		h.primary.queue.push(
			delegate,
			{ tool: "read_section", args: { textbook_id: "tb-ds", section_id: "tb-ds-s8" } },
			{
				tool: "propose_or_revise_draft",
				args: { learning_topic: "数据结构", courses: [course(0), course(1), course(2), course(3, ["tb-ds-s8"])] },
			},
			{ text: "好的。" },
		);
		await h.send("s2i", "把第 4 门换成最后一节");
		expect(savedIntake()?.status).toBe("draft");
		expect(savedIntake().courses.map((c: any) => c.source_textbook_title)).toEqual(Array(4).fill("数据结构教材"));
		expect(savedIntake().courses[3].source_outline_section_ids).toEqual(["tb-ds-s8"]);
	});

	it("search throws, browsing still produces a draft", async () => {
		ctx("s2g");
		stockLibrary();
		h.backend.searchSections = async () => {
			throw internalServiceUnavailable();
		};
		h.primary.queue.push(delegate, search, ...browse, proposeOn("tb-ds-s2"));
		await h.send("s2g", "规划数据结构");
		expect(JSON.stringify(h.primary.requests[2]!.body.messages)).toContain("搜索暂时不可用");
		expect(h.backend.textbookLookups).toEqual(["list", "chapter:tb-ds/1"]);
		expect(savedIntake()?.status).toBe("draft");
	});

	it.each([
		["finds nothing", "vector", "没有找到相关小节"],
		["only matched words", "full_text", "语义搜索暂不可用"],
	] as const)("search %s, browsing still produces a draft", async (_name, mode, told) => {
		ctx("s2h");
		stockLibrary();
		h.backend.searchSections = async () => ({ mode, results: [], published_total: 1, searchable_total: 1 });
		h.primary.queue.push(delegate, search, ...browse, proposeOn("tb-ds-s2"));
		await h.send("s2h", "规划数据结构");
		expect(JSON.stringify(h.primary.requests[2]!.body.messages)).toContain(told);
		expect(savedIntake()?.status).toBe("draft");
	});
});

describe("finding textbooks takes many turns", () => {
	const searchFor = (query: string) => ({ tool: "search_sections", args: { query } });
	const propose = { tool: "propose_or_revise_draft", args: { learning_topic: "数据结构", courses: toolCourses() } };

	it("a model that makes one call per turn may take more than 8 turns", async () => {
		ctx("s2j");
		stockLibrary();
		h.primary.queue.push(delegate, ...TITLES.flatMap((title) => [searchFor(title), searchFor(`${title} 2`)]), ...browse, propose);
		await h.send("s2j", "规划数据结构");
		expect(h.backend.textbookLookups).toHaveLength(10);
		expect(savedIntake()?.status).toBe("draft");
	});

	it("every call made in one turn is run before the next turn", async () => {
		ctx("s2k");
		stockLibrary();
		h.primary.queue.push(delegate, { tools: [searchFor("array"), searchFor("tree"), ...browse] }, propose);
		await h.send("s2k", "规划数据结构");
		expect(h.backend.textbookLookups).toEqual(["search:array", "search:tree", "list", "chapter:tb-ds/1"]);
		// The supervisor's turn, then one turn for the four calls and one for the proposal.
		expect(h.primary.requests).toHaveLength(3);
		expect(savedIntake()?.status).toBe("draft");
	});
});

describe("large libraries are browsed in pages, never dumped", () => {
	it("pages the catalog and a big outline; a section seen on page 2 is citable", async () => {
		ctx("s2d");
		h.backend.textbooks = [
			...Array.from({ length: 59 }, (_, i) => ({ textbook_id: `tb-f${i}`, title: `Filler ${i}`, tags: [], section_count: 1 })),
			{ textbook_id: "tb-big", title: "Big Data Structures", tags: ["数据结构"], section_count: 130 },
		];
		h.backend.textbookOutlines.set("tb-big", {
			textbook_id: "tb-big",
			title: "Big Data Structures",
			sections: Array.from({ length: 130 }, (_, i) => ({ section_id: `big-${i + 1}`, title: `S${i + 1}` })),
		});
		const big = (n: number) => ({ ...course(0), source_textbook_id: "tb-big", source_outline_section_ids: [`big-${n}`] });
		const courses = [big(1), big(2), big(125), big(126)].map((c, i) => ({ ...c, title: TITLES[i]! }));
		h.primary.queue.push(
			delegate,
			{ tool: "list_textbooks", args: {} },
			{ tool: "list_textbooks", args: { offset: 50 } },
			{ tool: "open_chapter", args: { textbook_id: "tb-big", chapter: 1 } },
			{ tool: "open_chapter", args: { textbook_id: "tb-big", chapter: 1, offset: 120 } },
			{ tool: "propose_or_revise_draft", args: { learning_topic: "数据结构", courses } },
		);
		await h.send("s2d", "规划数据结构");
		const seen = JSON.stringify(h.primary.requests.map((r) => r.body.messages));
		expect(seen).toContain("用 offset=50 继续翻页");
		expect(seen).toContain("已全部显示");
		expect(seen).toContain("用 offset=60 继续");
		expect(h.backend.textbookLookups).toEqual(["list", "list@50", "chapter:tb-big/1", "chapter:tb-big/1@120"]);
		expect(savedIntake()?.courses.map((c: any) => c.source_outline_section_ids[0])).toEqual(["big-1", "big-2", "big-125", "big-126"]);
	});
});

describe("AC-3 knowledge gap keeps the existing draft", () => {
	it("records the gap, leaves the draft untouched and says so", async () => {
		ctx("s3", { learning_path_intake: intake("draft") });
		stockLibrary();
		h.primary.queue.push(
			delegate,
			{ tool: "list_textbooks", args: {} },
			{ tool: "report_missing_textbook", args: { topic: "量子力学" } },
		);
		const res = await h.send("s3", "把第 3 门换成量子力学");
		expect(h.backend.gaps.map((g) => g.topic)).toEqual(["量子力学"]);
		expect(patchOf()).toBeNull();
		const text = res.frames.find((f) => f.event === "message_completed")?.data.full_text as string;
		expect(text).toContain("暂无覆盖「量子力学」的已发布教材");
		expect(text).toContain("原有的课程草稿已为你保留");
		expect(res.frames.find((f) => f.data.update_type === "knowledge_gap_recorded")?.data.gap_id).toBe("gap-1");
	});

	it("first-time planning with no textbook offers to continue without one", async () => {
		ctx("s3b");
		h.primary.queue.push(
			delegate,
			{ tool: "list_textbooks", args: {} },
			{ tool: "report_missing_textbook", args: { topic: "量子力学" } },
		);
		const res = await h.send("s3b", "我想学量子力学");
		expect(res.frames.find((f) => f.event === "message_completed")?.data.full_text).toContain("先不用教材为你规划课程");
		expect(patchOf()).toBeNull();
	});

	it("unknown textbook ids are answered as an error the model can read, not a crash", async () => {
		ctx("s3c");
		stockLibrary();
		h.primary.queue.push(
			delegate,
			{ tool: "open_textbook", args: { textbook_id: "tb-ghost" } },
			...browse,
			{ tool: "propose_or_revise_draft", args: { learning_topic: "数据结构", courses: toolCourses() } },
		);
		const res = await h.send("s3c", "规划数据结构");
		expect(res.frames.some((f) => f.event === "error")).toBe(false);
		expect(JSON.stringify(h.primary.requests[2]!.body.messages)).toContain("不存在或未发布");
		expect(savedIntake()?.status).toBe("draft");
	});
});

describe("AC-4 risk second confirmation and rollback", () => {
	const osLoss = "《操作系统》：课程大纲、2 个小节的讲解";
	const lossUnless = (kept: string) => (_grade: string, courses: Array<{ title: string }>) =>
		courses.some((item) => item.title === kept) ? [] : [osLoss];
	const text = (res: Awaited<ReturnType<typeof h.send>>) =>
		String(res.frames.find((f) => f.event === "message_completed")?.data.full_text);

	it("a draft that drops a started course becomes risk_pending; cancel rolls back; confirm proceeds", async () => {
		h.backend.impactWarnings = lossUnless("操作系统");
		stockLibrary();
		// Turn 1: modification that does not include 操作系统.
		const original = { ...intake("draft"), learning_topic: "操作系统方向" };
		original.courses[0] = { ...original.courses[0]!, title: "操作系统" };
		ctx("s4", { learning_path_intake: original });
		h.primary.queue.push(
			delegate,
			...browse,
			{ tool: "propose_or_revise_draft", args: { learning_topic: "数据结构", courses: toolCourses(), user_modification_summary: "删掉操作系统" } },
		);
		const t1 = await h.send("s4", "把操作系统删掉");
		const risky = patchOf(0)?.learning_path_intake as any;
		expect(risky.status).toBe("risk_pending");
		expect(risky.requires_second_confirmation).toBe(true);
		expect(risky.risk_warnings).toEqual([osLoss]);
		expect(t1.frames.find((f) => f.event === "message_completed")?.data.full_text).toContain("会删除以下已有内容");

		expect(text(t1)).toContain(osLoss);

		// Turn 2: change of heart -> the draft from before the revision comes back, no path written.
		ctx("s4", { learning_path_intake: risky });
		h.primary.queue.push(delegate, { tool: "cancel_risk_revision", args: {} });
		const t2 = await h.send("s4", "算了先不改");
		expect(h.toolNames(h.primary, 5)).toEqual([
			"cancel_risk_revision",
			"confirm_draft",
			"list_textbooks",
			"open_chapter",
			"open_textbook",
			"propose_or_revise_draft",
			"read_section",
			"report_missing_textbook",
			"search_sections",
		]);
		const rolled = patchOf(1)?.learning_path_intake as any;
		expect(rolled.status).toBe("draft");
		expect(rolled.risk_warnings).toEqual([]);
		expect(rolled.requires_second_confirmation).toBe(false);
		expect(rolled).toEqual(original);
		expect(text(t2)).toContain("《操作系统》");
		expect(h.backend.savedPaths).toHaveLength(0);

		// Turn 3: the user insists -> confirm overrides and the path is generated in the same turn.
		ctx("s4", { learning_path_intake: risky });
		h.primary.queue.push(delegate, { tool: "confirm_draft", args: {} }, { tool: "submit_learning_path_plan", args: plan() });
		const t3 = await h.send("s4", "确认覆盖");
		expect(h.backend.savedPaths).toHaveLength(1);
		expect(t3.frames.find((f) => f.event === "message_completed")?.data.full_text).toMatch(/^学习路径已生成/);
	});

	it("confirming recomputes the risk: content created after the draft is never dropped silently", async () => {
		h.backend.impactWarnings = () => [osLoss];
		ctx("s4b", { learning_path_intake: intake("draft") });
		h.primary.queue.push(delegate, { tool: "confirm_draft", args: {} });
		const first = await h.send("s4b", "确认");
		expect(h.backend.savedPaths).toHaveLength(0);
		expect(text(first)).toContain(osLoss);
		expect(savedIntake(0).status).toBe("risk_pending");

		// 看过提示后又多出新的损失：再提示一次；内容相同才继续。
		h.backend.impactWarnings = () => [osLoss, "《编译原理》：课程大纲"];
		ctx("s4b", { learning_path_intake: savedIntake(0) });
		h.primary.queue.push(delegate, { tool: "confirm_draft", args: {} });
		expect(text(await h.send("s4b", "确认"))).toContain("《编译原理》：课程大纲");
		expect(h.backend.savedPaths).toHaveLength(0);

		ctx("s4b", { learning_path_intake: savedIntake(1) });
		h.primary.queue.push(delegate, { tool: "confirm_draft", args: {} }, { tool: "submit_learning_path_plan", args: plan() });
		await h.send("s4b", "确认");
		expect(h.backend.savedPaths).toHaveLength(1);
	});

	it("cancelling, then confirming the restored draft warns again", async () => {
		h.backend.impactWarnings = () => [osLoss];
		const risky = riskPendingDraft(intake("draft"), impactOf([osLoss]));
		ctx("s4c", { learning_path_intake: risky });
		h.primary.queue.push(delegate, { tool: "cancel_risk_revision", args: {} });
		await h.send("s4c", "先不改");
		ctx("s4c", { learning_path_intake: savedIntake(0) });
		h.primary.queue.push(delegate, { tool: "confirm_draft", args: {} });
		expect(text(await h.send("s4c", "确认"))).toContain("会删除以下已有内容");
		expect(h.backend.savedPaths).toHaveLength(0);
	});

	it("cancelling a first-time draft clears it instead of leaving it confirmable", async () => {
		h.backend.impactWarnings = () => [osLoss];
		stockLibrary();
		ctx("s4d");
		h.primary.queue.push(
			delegate,
			...browse,
			{ tool: "propose_or_revise_draft", args: { learning_topic: "数据结构", courses: toolCourses() } },
		);
		await h.send("s4d", "重新规划");
		expect(savedIntake(0).previous_draft).toBeNull();
		ctx("s4d", { learning_path_intake: savedIntake(0) });
		h.primary.queue.push(delegate, { tool: "cancel_risk_revision", args: {} });
		const res = await h.send("s4d", "先不改");
		expect(patchOf(1)).toEqual({ learning_path_intake: null });
		expect(text(res)).toContain("已清除");
	});

	it("several risky revisions in a row still roll back to the original draft", () => {
		const original = intake("draft");
		const first = riskPendingDraft(original, impactOf(["a"]));
		const second = riskPendingDraft({ ...first, learning_topic: "再改一次" }, impactOf(["a", "b"]));
		expect(draftBeforeRevision(second)).toEqual(original);
		expect(risksAcknowledged(second, impactOf(["a", "b"]))).toBe(true);
		// 提示文字相同但内容已变（指纹不同），也要重新确认。
		expect(risksAcknowledged(second, { ...impactOf(["a", "b"]), fingerprint: "changed" })).toBe(false);
		expect(risksAcknowledged(second, impactOf(["c"]))).toBe(false);
	});

	it("the impact is asked for the student's own grade and with the exact draft", async () => {
		stockLibrary();
		ctx("s4e");
		h.primary.queue.push(
			delegate,
			...browse,
			{ tool: "propose_or_revise_draft", args: { learning_topic: "数据结构", courses: toolCourses() } },
		);
		await h.send("s4e", "规划数据结构");
		expect(h.backend.impactCalls).toEqual([{ gradeYear: "year_3", titles: TITLES }]);
	});
});

describe("content changed between the confirmation and the save", () => {
	const loss = "《操作系统》：课程大纲";
	const text = (res: Awaited<ReturnType<typeof h.send>>) => res.frames.find((f) => f.event === "message_completed")?.data.full_text as string;
	const confirmAndPlan = [
		delegate,
		{ tool: "confirm_draft", args: {} },
		{ tool: "submit_learning_path_plan", args: plan() },
	] as const;

	it("saves with the confirmed fingerprint, and asks only once when nothing is lost", async () => {
		ctx("c1", { learning_path_intake: intake("draft") });
		h.primary.queue.push(...confirmAndPlan);
		const res = await h.send("c1", "可以");
		expect(h.backend.savedPaths.map((saved) => saved.impactFingerprint)).toEqual([impactOf([]).fingerprint]);
		expect(text(res)).toMatch(/^学习路径已生成/);
	});

	it("puts the draft back to risk_pending with the new losses, then saves after the second yes", async () => {
		ctx("c2", { learning_path_intake: intake("draft") });
		h.backend.pathConflicts = [impactOf([loss])];
		h.primary.queue.push(...confirmAndPlan);
		const res = await h.send("c2", "可以");
		expect(h.backend.savedPaths).toHaveLength(0);
		expect(text(res)).toContain(loss);
		expect(res.frames.some((f) => f.event === "error")).toBe(false);
		expect(res.frames.some((f) => f.data.update_type === "learning_path_generated")).toBe(false);
		const pending = savedIntake(0);
		expect(pending).toMatchObject({ status: "risk_pending", risk_warnings: [loss], impact_fingerprint: impactOf([loss]).fingerprint });
		// 反悔时恢复成确认前的草案，而不是把它清掉。
		expect(draftBeforeRevision(pending)).toMatchObject({ status: "draft", learning_topic: "数据结构" });

		h.backend.impactWarnings = () => [loss];
		ctx("c2", { learning_path_intake: pending });
		h.primary.queue.push(...confirmAndPlan);
		await h.send("c2", "确认删除");
		expect(h.backend.savedPaths.map((saved) => saved.impactFingerprint)).toEqual([impactOf([loss]).fingerprint]);
	});

	it("another plan was saved first: nothing to delete, but the draft waits for a new yes", async () => {
		ctx("c3", { learning_path_intake: intake("draft") });
		h.backend.pathConflicts = [{ ...impactOf([]), fingerprint: "other-path" }];
		h.primary.queue.push(...confirmAndPlan);
		const res = await h.send("c3", "可以");
		expect(h.backend.savedPaths).toHaveLength(0);
		expect(savedIntake(0)).toMatchObject({ status: "draft", risk_warnings: [], impact_fingerprint: "other-path" });
		expect(text(res)).toContain("学习路径已在别处更新");
		expect(text(res)).not.toContain("会删除以下已有内容");
	});
});

describe("AC-5 confirm flows into the path node in one request", () => {
	it("one SSE: draft node result, path node start, saved path, summary starts with 学习路径已生成", async () => {
		ctx("s5", { learning_path_intake: intake("draft") });
		h.primary.queue.push(delegate, { tool: "confirm_draft", args: {} }, { tool: "submit_learning_path_plan", args: plan() });
		const res = await h.send("s5", "可以，按这个生成吧");
		const events = res.frames.map((f) => `${f.event}:${String(f.data.agent ?? "")}`);
		const draftDone = events.indexOf("agent_result:learning_path_intake");
		const pathStart = events.indexOf("agent_calling:learning_path_agent");
		expect(draftDone).toBeGreaterThan(-1);
		expect(pathStart).toBeGreaterThan(draftDone);

		expect(h.backend.savedPaths).toHaveLength(1);
		const saved = h.backend.savedPaths[0]!;
		expect(saved.gradeYear).toBe("year_3");
		const nodes = (saved.path.grade_plans as any).year_3.course_nodes;
		expect(nodes.map((n: any) => n.course_or_chapter_theme)).toEqual(TITLES);
		// Persist after the path is saved, and the consumed draft is cleared.
		expect(h.backend.order.indexOf("save_path")).toBeLessThan(h.backend.order.indexOf("persist"));
		expect(patchOf()).toEqual({ learning_path_intake: null });
		const done = res.frames.at(-1)!;
		expect(done.event).toBe("session_completed");
		expect(done.data.has_paths).toBe(true);
		expect(res.frames.find((f) => f.event === "message_completed")?.data.full_text).toMatch(/^学习路径已生成/);
		// The assembler received the draft's courses verbatim (titles + bindings).
		expect(h.backend.assembled[0]!.plan.course_specs).toHaveLength(4);
	});

	it("a plan with the wrong course count is repaired once; a second failure is a retryable error and keeps the draft", async () => {
		ctx("s5b", { learning_path_intake: intake("draft") });
		h.primary.queue.push(
			delegate,
			{ tool: "confirm_draft", args: {} },
			{ tool: "submit_learning_path_plan", args: plan(TITLES.slice(0, 3)) },
			{ tool: "submit_learning_path_plan", args: plan() },
		);
		const ok = await h.send("s5b", "确认");
		expect(h.backend.savedPaths).toHaveLength(1);
		expect(JSON.stringify(h.primary.requests[3]!.body.messages)).toContain("必须与已确认课程草案一致");
		expect(ok.frames.some((f) => f.event === "error")).toBe(false);

		h.reset();
		ctx("s5c", { learning_path_intake: intake("draft") });
		h.backend.assembleFailures.push("学习路径规划无法装配：A", "学习路径规划无法装配：B");
		h.primary.queue.push(
			delegate,
			{ tool: "confirm_draft", args: {} },
			{ tool: "submit_learning_path_plan", args: plan() },
			{ tool: "submit_learning_path_plan", args: plan() },
		);
		const bad = await h.send("s5c", "确认");
		expect(h.backend.savedPaths).toHaveLength(0);
		const error = bad.frames.find((f) => f.event === "error")!;
		expect(error.data).toMatchObject({ retryable: true, retryAction: "retry_learning_path" });
		// The user turn is persisted and the confirmed draft survives for a retry.
		expect((patchOf()?.learning_path_intake as { status?: string } | undefined)?.status).toBe("confirmed");
		expect(bad.frames.some((f) => f.event === "message_completed")).toBe(false);
	});

	it("plan validation unit", () => {
		const draft = intake("draft") as any;
		expect(validatePlan(plan(), draft)).toEqual([]);
		expect(validatePlan(plan(TITLES.slice(0, 3)), draft).join()).toContain("一致");
		const thin = plan();
		thin.course_specs[0]!.key_points = ["一"];
		expect(validatePlan(thin, draft).join()).toContain("key_points");
	});
});

describe("AC-6 existing progress is carried into the refreshed path", () => {
	it("sends the snapshot to the model and lands on the next course", async () => {
		ctx("s6", { learning_path_intake: intake("draft") });
		h.backend.snapshots = [
			{
				grade_year: "year_3",
				total_courses: 4,
				completed_courses: 1,
				current_course_id: "year_3_course_1",
				current_progress_state: "completed",
				next_course_id: "year_3_course_2",
			},
		];
		h.primary.queue.push(delegate, { tool: "confirm_draft", args: {} }, { tool: "submit_learning_path_plan", args: plan() });
		await h.send("s6", "确认");
		const pathPrompt = h.primary.requests[2]!.body.messages[0].content as string;
		expect(pathPrompt).toContain("year_3：共 4 门课程，已完成 1 门");
		const current = h.backend.savedPaths[0]!.path.current_learning_course as any;
		expect(current.course_node_id).toBe("year_3_course_2");
	});
});
