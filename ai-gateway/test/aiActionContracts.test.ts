/**
 * CT-1 / CT-4（docs/ui-design/13 §2）：画像、学习路径、成长报告三个 AI 动作的共享契约（M6）。
 *
 * 每个场景用脚本模型真实跑一遍网关接口，输出写进 contracts/sse/<场景>.jsonl；前端适配器读同一份文件
 * 归约出单元表（CT-2）。比较时去掉自由文本与时间戳，事件顺序和数据形状必须完全一致。
 * 重新生成夹具：UPDATE_CONTRACTS=1 npx vitest run test/aiActionContracts.test.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { CHAT_USER, FULL_CONFIRMED, baseContext, completeProfile, parseSse, type SseFrame, setupChatHarness } from "./chatHarness.js";
import { signToken } from "./helpers.js";
import { delegate, intake, plan } from "./pathScript.js";

const h = setupChatHarness();
const DIR = new URL("../../contracts/sse/", import.meta.url);
const UPDATE = process.env.UPDATE_CONTRACTS === "1";
/** 给人看的文字与时间戳：内容会随模型和时间变，形状不变。 */
const FREE = new Set(["message", "reason", "label", "summary", "chunk", "full_text", "generated_at", "query", "args"]);

const NARRATIVE = {
	overview: "你完成了 1 次测验。",
	strengths: [{ title: "概念", body: "概念题正确。", evidence_ids: ["quiz:q1"] }],
	improvements: [],
	actions: [{ title: "练习", body: "做循环题", evidence_ids: ["quiz:q1"], check: "能写出边界", course_id: null }],
};

const delegateProfile = { tool: "delegate_profile_agent", args: { reason: "采集画像" } } as const;

function withPath(sessionId: string, state: Record<string, unknown>) {
	h.backend.contexts.set(
		`${CHAT_USER}:${sessionId}`,
		baseContext(sessionId, { profile: completeProfile(), has_complete_profile: true, session_state: state }),
	);
}

async function report(): Promise<SseFrame[]> {
	const token = await signToken(CHAT_USER);
	const res = await h.app.request("/api/branch/canopy/report/stream", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
	expect(res.status).toBe(200);
	return parseSse(await res.text());
}

async function chat(sessionId: string, message: string): Promise<SseFrame[]> {
	const res = await h.send(sessionId, message);
	expect(res.status).toBe(200);
	return res.frames;
}

const SCENARIOS: Record<string, () => Promise<SseFrame[]>> = {
	"canopy-report-pass.jsonl": () => {
		h.primary.queue.push({ tool: "read_quiz", args: { evidence_id: "quiz:q1" } }, { tool: "submit_growth_report", args: NARRATIVE });
		return report();
	},
	"canopy-report-error.jsonl": () => {
		h.backend.report.reject = () => "不存在的证据 ID";
		for (let i = 0; i < 4; i++) h.primary.queue.push({ tool: "submit_growth_report", args: NARRATIVE });
		return report();
	},
	"chat-profile-collecting.jsonl": () => {
		h.backend.contexts.set(`${CHAT_USER}:s-pc`, baseContext("s-pc"));
		h.primary.queue.push(delegateProfile, {
			tool: "ask_profile_question",
			args: { partial_confirmed: { current_grade: "大三" }, question_md: "你的专业是什么？", field: "major" },
		});
		return chat("s-pc", "我大三");
	},
	"chat-profile-saved.jsonl": () => {
		h.backend.contexts.set(`${CHAT_USER}:s-ps`, baseContext("s-ps"));
		h.primary.queue.push(delegateProfile, {
			tool: "save_student_profile",
			args: { confirmed_info: FULL_CONFIRMED, summary_text: "【基础学习画像总结】大三软件工程，目标找工作。" },
		});
		return chat("s-ps", "目标找工作，其余你按我之前说的来");
	},
	"chat-path-generated.jsonl": () => {
		withPath("s-pg", { learning_path_intake: intake("draft") });
		h.primary.queue.push(delegate, { tool: "confirm_draft", args: {} }, { tool: "submit_learning_path_plan", args: plan() });
		return chat("s-pg", "可以，按这个生成吧");
	},
	"chat-path-failed.jsonl": () => {
		withPath("s-pf", { learning_path_intake: intake("draft") });
		h.backend.assembleFailures.push("学习路径规划无法装配：A", "学习路径规划无法装配：B");
		h.primary.queue.push(
			delegate,
			{ tool: "confirm_draft", args: {} },
			{ tool: "submit_learning_path_plan", args: plan() },
			{ tool: "submit_learning_path_plan", args: plan() },
		);
		return chat("s-pf", "确认");
	},
};

function shape(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(shape);
	if (value && typeof value === "object") {
		return Object.fromEntries(
			Object.entries(value as Record<string, unknown>)
				.filter(([key]) => !FREE.has(key))
				.sort(([a], [b]) => a.localeCompare(b))
				.map(([key, v]) => [key, shape(v)]),
		);
	}
	return value;
}

const comparable = (frames: SseFrame[]) => frames.map((f) => ({ event: f.event, data: shape(f.data) }));

function readFixture(file: string): SseFrame[] {
	return readFileSync(new URL(file, DIR), "utf8")
		.trim()
		.split("\n")
		.map((line) => JSON.parse(line) as SseFrame);
}

describe("CT-1 画像 / 路径 / 报告：网关输出与共享夹具一致", () => {
	beforeEach(() => h.reset());

	for (const [file, run] of Object.entries(SCENARIOS)) {
		it(file, async () => {
			const frames = await run();
			if (UPDATE) {
				writeFileSync(new URL(file, DIR), `${frames.map((f) => JSON.stringify(f)).join("\n")}\n`);
				return;
			}
			expect(comparable(frames)).toEqual(comparable(readFixture(file)));
		});
	}
});
