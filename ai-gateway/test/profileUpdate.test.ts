import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import type { ChatContext } from "../src/backendClient.js";
import { emptyConfirmedInfo } from "../src/chat/profileContract.js";
import { CHAT_USER, FULL_CONFIRMED, baseContext, completeProfile, setupChatHarness } from "./chatHarness.js";

const h = setupChatHarness();
beforeEach(() => h.reset());

const delegate = { tool: "delegate_profile_agent", args: { reason: "画像" } };
const account = { school: "示例大学", major: "护理学", class_name: "" };
const nursing = { ...FULL_CONFIRMED, major: "护理学" };

const ctx = (sessionId: string, overrides: Partial<ChatContext>) =>
	h.backend.contexts.set(`${CHAT_USER}:${sessionId}`, baseContext(sessionId, overrides));
const saved = (index = 0) =>
	h.backend.profiles[index]!.profile as {
		type: string;
		text: string;
		confirmed_info: Record<string, unknown>;
		defaulted_fields: string[];
		question_box: { options: Array<{ label: string; value: string }> };
	};
const labels = (index = 0) => saved(index).question_box.options.map((option) => option.label);
const systemPrompt = (index: number) => JSON.stringify(h.primary.requests[index]!.body.messages);
const ask = (field: string, args: Record<string, unknown> = {}) => ({
	tool: "ask_profile_question",
	args: { partial_confirmed: {}, question_md: "请选择", field, ...args },
});
const FOUNDATION = ["学过人体解剖学", "学过基础护理学", "还没学过专业课"];

describe("options that depend on the major", () => {
	const profile = { ...completeProfile(), type: "collecting", confirmed_info: { ...nursing, knowledge_foundation: "" } };

	it("come from the model; an empty submission is sent back once", async () => {
		ctx("m1", { profile });
		h.primary.queue.push(
			delegate,
			ask("knowledge_foundation"),
			ask("knowledge_foundation", { options: FOUNDATION.map((label) => ({ label })) }),
		);
		await h.send("m1", "继续");
		expect(systemPrompt(2)).toContain("护理学");
		expect(systemPrompt(2)).toContain("请按学生的专业");
		expect(labels()).toEqual([...FOUNDATION, "其他"]);
	});

	it("fall back to neutral choices when the model never supplies them", async () => {
		ctx("m2", { profile });
		h.primary.queue.push(delegate, ask("knowledge_foundation"), ask("knowledge_foundation"));
		await h.send("m2", "继续");
		expect(labels()).toEqual(["零基础", "学过入门课程", "学过专业核心课程", "其他"]);
	});

	it("a clicked model option is recorded even if the model forgets it", async () => {
		ctx("m3", { profile });
		h.primary.queue.push(delegate, ask("knowledge_foundation", { options: FOUNDATION.map((label) => ({ label })) }));
		await h.send("m3", "继续");
		ctx("m3", { profile, session_state: h.backend.turns[0]!.turn.session_state_patch as Record<string, unknown> });
		h.primary.queue.push(delegate, ask("constraints"));
		await h.send("m3", FOUNDATION[0]!);
		expect(saved(1).confirmed_info.knowledge_foundation).toBe(FOUNDATION[0]);
	});
});

describe("registered major", () => {
	it("is offered for confirmation and not written before the student answers", async () => {
		ctx("a1", { account });
		h.primary.queue.push(delegate, ask("major", { partial_confirmed: { current_grade: "大二" }, question_md: "你学什么？" }));
		await h.send("a1", "我大二");
		expect(systemPrompt(1)).toContain("护理学");
		expect(saved().text).toContain("护理学");
		expect(saved().confirmed_info.major).toBe("");
		expect(labels()).toEqual(["是，护理学", "其他"]);

		ctx("a1", {
			account,
			profile: saved() as unknown as Record<string, unknown>,
			session_state: h.backend.turns[0]!.turn.session_state_patch as Record<string, unknown>,
		});
		h.primary.queue.push(delegate, ask("learning_stage"));
		await h.send("a1", "是，护理学");
		expect(saved(1).confirmed_info.major).toBe("护理学");
	});

	// 契约变化：专业缺失时即使授权了默认补全也要问；注册专业仍须学生确认，不再直接写入。
	it("is still confirmed first when the student asks for defaults", async () => {
		ctx("a2", { account });
		h.primary.queue.push(
			delegate,
			{
				tool: "save_student_profile",
				args: { confirmed_info: { current_grade: "大二", short_term_goal: "过护士资格考试" }, summary_text: "总结", use_defaults: true, defaults_quote: "其他按默认" },
			},
			ask("major"),
		);
		await h.send("a2", "我大二，想过护士资格考试，其他按默认");
		expect(saved().type).toBe("collecting");
		expect(saved().confirmed_info).toMatchObject({ current_grade: "大二", major: "", short_term_goal: "过护士资格考试" });
		expect(labels()).toEqual(["是，护理学", "其他"]);
	});
});

describe("the student authorises defaults", () => {
	const known = { ...emptyConfirmedInfo(), current_grade: "大三", major: "历史学", short_term_goal: "准备考研" };
	const draft = (info: Record<string, unknown> = known) => ({ ...completeProfile(), type: "collecting", confirmed_info: info });
	const pending = (extra: Record<string, unknown> = {}) => ({
		pending_profile_followup: { field: "weekly_available_time", question: "每周多少时间？", ...extra },
	});
	const quote = "其余按默认补全";
	const text = "按你的建议来，其余按默认补全就行";
	const patch = (index = 0) => h.backend.turns[index]!.turn.session_state_patch as { pending_profile_followup: Record<string, unknown> | null };
	const reply = (frames: Array<{ event: string; data: Record<string, unknown> }>) =>
		String(frames.find((frame) => frame.event === "message_completed")?.data.full_text);

	it("finishes in that turn: asking again is refused, the rest is filled and named in the reply", async () => {
		ctx("d1", { profile_draft: draft(), session_state: pending() });
		h.primary.queue.push(
			delegate,
			ask("weekly_available_time", { defaults_quote: quote }),
			{
				tool: "save_student_profile",
				args: { confirmed_info: { learning_stage: "有基础" }, defaulted_fields: ["learning_stage"], summary_text: "大三历史学，准备考研。", use_defaults: true, defaults_quote: quote },
			},
		);
		const { frames } = await h.send("d1", text);
		expect(systemPrompt(2)).toContain("不要再追问");
		expect(saved().type).toBe("basic_profile");
		expect(saved().confirmed_info).toMatchObject({ learning_stage: "有基础", weekly_available_time: "每周 6-10 小时" });
		expect(saved().defaulted_fields).toEqual(expect.arrayContaining(["learning_stage", "weekly_available_time", "learning_method_preference"]));
		for (const key of ["current_grade", "major", "short_term_goal"]) expect(saved().defaulted_fields).not.toContain(key);
		expect(reply(frames)).toMatch(/^大三历史学，准备考研。\n\n以下信息是按默认填的，可以随时改：.*学习阶段.*每周时间/);
		expect(saved().text).toBe(reply(frames));
		expect((saved() as unknown as { summary_text: string }).summary_text).toBe("大三历史学，准备考研。");
		expect(patch().pending_profile_followup).toBeNull();
	});

	it("only the missing goal is asked, and the authorisation carries to the next turn", async () => {
		const noGoal = { ...known, short_term_goal: "" };
		ctx("d2", { profile_draft: draft(noGoal), session_state: pending() });
		h.primary.queue.push(delegate, ask("learning_stage", { defaults_quote: quote }), ask("short_term_goal"));
		await h.send("d2", text);
		expect(systemPrompt(2)).toContain("现在只缺 short_term_goal");
		expect(saved().type).toBe("collecting");
		expect(patch().pending_profile_followup).toMatchObject({ field: "short_term_goal", defaults_authorized: true });

		ctx("d2", { profile_draft: saved() as unknown as Record<string, unknown>, session_state: patch() });
		h.primary.queue.push(delegate, {
			tool: "save_student_profile",
			args: { confirmed_info: { short_term_goal: "准备考研" }, summary_text: "总结" },
		});
		await h.send("d2", "准备考研");
		expect(systemPrompt(4)).toContain("学生此前已经授权");
		expect(saved(1).type).toBe("basic_profile");
		expect(saved(1).confirmed_info.weekly_available_time).toBe("每周 6-10 小时");
	});

	it("a guessed goal is neither saved nor kept in the draft", async () => {
		ctx("d3", { profile_draft: draft({ ...known, short_term_goal: "" }), session_state: pending({ defaults_authorized: true }) });
		const guess = {
			tool: "save_student_profile",
			args: { confirmed_info: { short_term_goal: "学好专业课" }, defaulted_fields: ["short_term_goal"], summary_text: "总结" },
		};
		h.primary.queue.push(delegate, guess, guess, guess);
		await h.send("d3", "继续");
		expect(saved().type).toBe("collecting");
		expect(saved().confirmed_info.short_term_goal).toBe("");
		expect(saved().text).toBe("你的近期目标是什么？");
	});

	it("completes even when the model keeps asking", async () => {
		ctx("d4", { profile_draft: draft(), session_state: pending({ defaults_authorized: true }) });
		h.primary.queue.push(delegate, ask("learning_stage"), ask("learning_method_preference"), ask("weekly_available_time"));
		const { frames } = await h.send("d4", "继续");
		expect(saved().type).toBe("basic_profile");
		expect(reply(frames)).toContain("可以随时改");
	});

	it("without the student's own words nothing changes: the question is still asked", async () => {
		ctx("d5", { profile_draft: draft(), session_state: pending() });
		h.primary.queue.push(delegate, ask("learning_stage", { defaults_quote: quote }), ask("learning_stage"));
		await h.send("d5", "每周 8 小时左右");
		expect(saved().type).toBe("collecting");
		expect(patch().pending_profile_followup).not.toHaveProperty("defaults_authorized");
	});
});

describe("updating a finished profile", () => {
	const open = { ...nursing, constraints: "" };
	const grown = { ...completeProfile(), confirmed_info: open, defaulted_fields: ["weaknesses", "strengths"] };

	it("a grade-only update keeps every other field and the default marks", async () => {
		ctx("u1", { profile: grown, has_complete_profile: true });
		h.primary.queue.push(delegate, {
			tool: "save_student_profile",
			args: { confirmed_info: { current_grade: "大四", strengths: "沟通能力强" }, summary_text: "总结" },
		});
		await h.send("u1", "我升大四了");
		expect(saved().confirmed_info).toEqual({ ...open, current_grade: "大四", strengths: "沟通能力强" });
		expect(saved().defaulted_fields).toEqual(["weaknesses"]);
	});

	it("the draft is continued only by the session that asked the question", async () => {
		const draft = { ...grown, type: "collecting", confirmed_info: { ...open, major: "助产学" } };
		const base = { profile: grown, profile_draft: draft, has_complete_profile: true };
		ctx("u2", { ...base, session_state: { pending_profile_followup: { field: "constraints" } } });
		ctx("u3", base);
		h.primary.queue.push(delegate, ask("constraints"), delegate, ask("constraints"));
		await h.send("u2", "继续");
		await h.send("u3", "继续");
		expect(saved(0).confirmed_info.major).toBe("助产学");
		expect(saved(1).confirmed_info.major).toBe("护理学");
	});
});

it("quiz weaknesses arrive in their own field and reach the prompt (shared context contract)", async () => {
	const context = JSON.parse(
		readFileSync(new URL("../../contracts/internal/chat-context.json", import.meta.url), "utf8"),
	) as ChatContext;
	h.backend.contexts.set(`${CHAT_USER}:contract-1`, context);
	h.primary.queue.push(delegate, ask("constraints"));
	await h.send("contract-1", "更新画像");
	expect(systemPrompt(1)).toContain("测验暴露的薄弱知识点（来自测验结果，不是学生自述）：静脉输液的滴速计算");
	expect(saved().confirmed_info.weaknesses).toBe("临床经验少");
});
