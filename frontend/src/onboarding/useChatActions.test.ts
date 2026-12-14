import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { SessionAgentEvent } from "../api/orchestration";
import {
	actionStore,
	branchPathKey,
	branchPathUnitId,
	sproutProfileKey,
} from "../lib/ai-action";
import { useChatActions } from "./useChatActions";

const CONTRACTS = resolve(__dirname, "../../../contracts/sse");

/** 共享夹具里的对话帧，按对话框收到的形状（事件名 + 字段平铺）。 */
function chatEvents(file: string): SessionAgentEvent[] {
	return readFileSync(resolve(CONTRACTS, file), "utf8")
		.trim()
		.split("\n")
		.map((line) => {
			const frame = JSON.parse(line) as {
				event: SessionAgentEvent["event"];
				data: Record<string, unknown>;
			};
			return { ...frame.data, event: frame.event } as SessionAgentEvent;
		});
}

const settle = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => actionStore.clear());

describe("useChatActions：对话事件按智能体分给画像、路径两个动作", () => {
	it("画像保存的一轮只发起画像动作，并以成功结束", async () => {
		const { result } = renderHook(() => useChatActions("u1"));
		const run = result.current.begin();
		for (const event of chatEvents("chat-profile-saved.jsonl")) run.push(event);
		run.end();
		await settle();
		expect(actionStore.getState(sproutProfileKey("u1"))?.phase).toBe(
			"succeeded",
		);
		expect(actionStore.getState(branchPathKey("u1"))).toBeUndefined();
	});

	it("路径生成的一轮：路径动作成功，三步全部完成；画像动作不被发起", async () => {
		const { result } = renderHook(() => useChatActions("u1"));
		const run = result.current.begin();
		for (const event of chatEvents("chat-path-generated.jsonl"))
			run.push(event);
		run.end();
		await settle();
		const state = actionStore.getState(branchPathKey("u1"));
		expect(state?.phase).toBe("succeeded");
		expect(state?.units[branchPathUnitId("save")].state).toBe("ready");
		expect(actionStore.getState(sproutProfileKey("u1"))).toBeUndefined();
	});

	it("请求失败（断线）时，已发起的动作带中文原因失败", async () => {
		const { result } = renderHook(() => useChatActions("u1"));
		const run = result.current.begin();
		run.push({ event: "agent_calling", agent: "learning_path_agent" });
		run.fail("网络中断，请稍后重试");
		run.end();
		await settle();
		const state = actionStore.getState(branchPathKey("u1"));
		expect(state?.phase).toBe("failed");
		expect(state?.units[branchPathUnitId("plan")].reason).toBe(
			"网络中断，请稍后重试",
		);
	});

	it("上一轮迟到的 end() 不会关掉新一轮的通道", async () => {
		const { result } = renderHook(() => useChatActions("u1"));
		const first = result.current.begin();
		const second = result.current.begin();
		second.push({ event: "agent_calling", agent: "profile_agent" });
		first.end();
		second.push({
			event: "agent_result",
			agent: "profile_agent",
			success: true,
		});
		second.end();
		await settle();
		expect(actionStore.getState(sproutProfileKey("u1"))?.phase).toBe(
			"succeeded",
		);
	});

	it("未登录（没有 uid）时不发起任何动作", async () => {
		const { result } = renderHook(() => useChatActions(null));
		const run = result.current.begin();
		run.push({ event: "agent_calling", agent: "profile_agent" });
		run.end();
		await settle();
		expect(actionStore.getState(sproutProfileKey("anonymous"))).toBeUndefined();
	});
});
