import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createFrameChannel } from "../channel";
import { createActionStore } from "../store";
import {
	type ActionFrame,
	type ActionState,
	EMPTY_ACTION_STATE,
} from "../types";
import {
	CANOPY_REPORT_ANCHOR,
	canopyReportAdapter,
	canopyReportUnitId,
	reduceCanopyReport,
} from "./canopyReport";
import {
	BRANCH_PATH_ANCHOR,
	branchPathAdapter,
	branchPathUnitId,
	PROFILE_PENDING_REASON,
	reduceBranchPath,
	reduceSproutProfile,
	SPROUT_PROFILE_ANCHOR,
	sproutProfileUnitId,
} from "./chatAgents";
import { createStepFlow } from "./stepFlow";

const CONTRACTS = resolve(__dirname, "../../../../../contracts/sse");
const EXPECTED_DIR = resolve(__dirname, "__fixtures__");
const UPDATE = process.env.UPDATE_EXPECTED === "1";

type Reducer = (state: ActionState, frame: ActionFrame) => ActionState;
const REDUCERS: Array<[prefix: string, reduce: Reducer]> = [
	["canopy-report-", reduceCanopyReport],
	["chat-profile-", reduceSproutProfile],
	["chat-path-", reduceBranchPath],
];

function readFrames(file: string): ActionFrame[] {
	return readFileSync(resolve(CONTRACTS, file), "utf8")
		.trim()
		.split("\n")
		.map((line) => JSON.parse(line) as ActionFrame);
}

function summarize(state: ActionState) {
	return {
		outcome: state.outcome,
		notice: state.notice,
		groups: state.groups,
		units: Object.fromEntries(
			Object.values(state.units).map((unit) => [
				unit.id,
				unit.reason ? `${unit.state} · ${unit.reason}` : unit.state,
			]),
		),
	};
}

const all = readdirSync(CONTRACTS);

describe("CT-2 画像 / 路径 / 报告适配器读完共享夹具的结果与期望文件一致", () => {
	for (const [prefix, reduce] of REDUCERS) {
		const files = all.filter(
			(f) => f.startsWith(prefix) && f.endsWith(".jsonl"),
		);
		it(`${prefix}* 夹具至少两份（成功与失败或未完成）`, () =>
			expect(files.length).toBeGreaterThanOrEqual(2));
		for (const file of files) {
			it(file, () => {
				const state = readFrames(file).reduce(reduce, EMPTY_ACTION_STATE);
				const expectedPath = resolve(
					EXPECTED_DIR,
					file.replace(".jsonl", ".expected.json"),
				);
				if (UPDATE) {
					writeFileSync(
						expectedPath,
						`${JSON.stringify(summarize(state), null, "\t")}\n`,
					);
					return;
				}
				expect(summarize(state)).toEqual(
					JSON.parse(readFileSync(expectedPath, "utf8")),
				);
			});
		}
	}

	it("同一条对话流：画像适配器忽略路径帧，路径适配器忽略画像帧", () => {
		for (const file of all.filter((f) => f.startsWith("chat-path-")))
			expect(
				readFrames(file).reduce(reduceSproutProfile, EMPTY_ACTION_STATE),
			).toBe(EMPTY_ACTION_STATE);
		for (const file of all.filter((f) => f.startsWith("chat-profile-")))
			expect(
				readFrames(file).reduce(reduceBranchPath, EMPTY_ACTION_STATE),
			).toBe(EMPTY_ACTION_STATE);
	});
});

const frame = (event: string, data: Record<string, unknown> = {}) => ({
	event,
	data,
});

describe("归约语义", () => {
	it("报告逐步推进，未变化的单元保持原引用；重复的阶段帧返回同一状态", () => {
		const collecting = reduceCanopyReport(
			EMPTY_ACTION_STATE,
			frame("report_stage", { stage: "collecting" }),
		);
		const analyzing = reduceCanopyReport(
			collecting,
			frame("report_stage", { stage: "analyzing" }),
		);
		expect(analyzing.units[canopyReportUnitId("write")]).toBe(
			collecting.units[canopyReportUnitId("write")],
		);
		expect(
			reduceCanopyReport(
				analyzing,
				frame("report_stage", { stage: "analyzing" }),
			),
		).toBe(analyzing);
		expect(
			reduceCanopyReport(analyzing, frame("report_stage", { stage: "?" })),
		).toBe(analyzing);
	});

	it("画像还在收集：整理完成、保存跳过并说明原因，动作成功", () => {
		const state = [
			frame("agent_calling", { agent: "profile_agent" }),
			frame("data_update", { update_type: "profile_collecting" }),
			frame("agent_result", { agent: "profile_agent", success: true }),
		].reduce(reduceSproutProfile, EMPTY_ACTION_STATE);
		expect(state.outcome).toBe("succeeded");
		expect(state.units[sproutProfileUnitId("save")]).toMatchObject({
			state: "skipped",
			reason: PROFILE_PENDING_REASON,
		});
	});

	it("只提出了课程草案（没进入规划）：本轮结束时动作回到空闲，不算失败", () => {
		const state = [
			frame("agent_calling", { agent: "learning_path_intake" }),
			frame("agent_result", { agent: "learning_path_intake", success: true }),
			frame("session_completed", {}),
		].reduce(reduceBranchPath, EMPTY_ACTION_STATE);
		expect(state.outcome).toBe("declined");
		expect(state.units[branchPathUnitId("draft")].state).toBe("ready");
		expect(state.units[branchPathUnitId("plan")].state).toBe("seed");
	});

	it("规划失败：先标记失败，随后的 error 帧把真实原因写到同一步（不是第一步）", () => {
		const state = [
			frame("agent_calling", { agent: "learning_path_agent" }),
			frame("agent_result", { agent: "learning_path_agent", success: false }),
			frame("error", {
				agent: "learning_path_agent",
				message: "装配失败，可以重试",
			}),
		].reduce(reduceBranchPath, EMPTY_ACTION_STATE);
		expect(state.outcome).toBe("failed");
		expect(state.units[branchPathUnitId("plan")].reason).toBe(
			"装配失败，可以重试",
		);
		expect(state.units[branchPathUnitId("draft")].state).toBe("ready");
		expect(state.notice).toMatchObject({ kind: "error", retryable: true });
	});

	it("没开始的动作不理会无关的错误帧", () => {
		expect(reduceBranchPath(EMPTY_ACTION_STATE, frame("error", {}))).toBe(
			EMPTY_ACTION_STATE,
		);
		expect(reduceSproutProfile(EMPTY_ACTION_STATE, frame("error", {}))).toBe(
			EMPTY_ACTION_STATE,
		);
	});
});

describe("stepFlow", () => {
	const flow = createStepFlow("g", ["a", "b", "c"] as const);

	it("推进不会把已跳过的步骤改成完成；全部完成时跳过的保持跳过", () => {
		const skipped = flow.mark(EMPTY_ACTION_STATE, "a", "skipped", "不需要");
		const atC = flow.advanceTo(skipped, "c");
		expect(atC.units["g:a"].state).toBe("skipped");
		expect(atC.units["g:b"].state).toBe("ready");
		expect(flow.finish(atC).units["g:a"]).toBe(atC.units["g:a"]);
	});

	it("失败默认落在第一步；正在生长的步骤优先", () => {
		expect(flow.fail(EMPTY_ACTION_STATE, "x").units["g:a"].state).toBe(
			"failed",
		);
		const atB = flow.advanceTo(EMPTY_ACTION_STATE, "b");
		expect(flow.fail(atB, "x").units["g:b"]).toMatchObject({
			state: "failed",
			reason: "x",
			retryable: true,
		});
	});
});

describe("运行时接入：页面通过通道推帧", () => {
	it("报告：通道里的帧驱动单元，完成后动作成功；锚点是报告区", async () => {
		const store = createActionStore();
		const channel = createFrameChannel();
		const anchors = new Set<string>();
		store.observe((signal) => {
			if (signal.type === "unit") anchors.add(signal.anchor);
		});
		store.start("r", canopyReportAdapter, { channel }, CANOPY_REPORT_ANCHOR);
		for (const f of readFrames("canopy-report-pass.jsonl")) channel.push(f);
		channel.end();
		await new Promise((r) => setTimeout(r, 0));
		expect(store.getState("r")?.phase).toBe("succeeded");
		expect([...anchors]).toEqual([CANOPY_REPORT_ANCHOR]);
	});

	it("路径：失败夹具让动作失败，原因来自 error 帧", async () => {
		const store = createActionStore();
		const channel = createFrameChannel();
		store.start("p", branchPathAdapter, { channel }, BRANCH_PATH_ANCHOR);
		for (const f of readFrames("chat-path-failed.jsonl")) channel.push(f);
		channel.end();
		await new Promise((r) => setTimeout(r, 0));
		const state = store.getState("p");
		expect(state?.phase).toBe("failed");
		expect(state?.units[branchPathUnitId("plan")].state).toBe("failed");
	});

	it("画像锚点固定为画像卡", () => {
		expect(SPROUT_PROFILE_ANCHOR).toBe("sprout-profile");
	});
});
