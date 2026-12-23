import { CHAT_AGENTS, GENERATED_UPDATES } from "../../chatAgents";
import type { FrameChannel } from "../channel";
import type { ActionAdapter, ActionFrame, ActionState } from "../types";
import { createStepFlow } from "./stepFlow";

/**
 * 对话里的两个 AI 动作（docs/ui-design/12 §5.2）：画像整理与学习路径生成。
 *
 * 两者都跑在同一条对话流（`/api/chat/message`）上，按 `agent` 字段区分。对话流没有逐课程的事件
 * （`learning_path_generated` 只带 `grade_year`），所以路径的单元是“草案 → 规划 → 保存”三步，
 * 逐课程的生长由繁枝页拿到新路径后在原位完成。页面持有请求，帧经通道交给运行时。
 */

export interface ChatActionParams {
	channel: FrameChannel;
}

const PROFILE_AGENT = CHAT_AGENTS.profile;
const INTAKE_AGENT = CHAT_AGENTS.intake;
const PATH_AGENT = CHAT_AGENTS.path;

/** 帧属于哪个智能体；对话流的错误帧可能不带 agent。 */
function agentOf(frame: ActionFrame): string | null {
	return typeof frame.data.agent === "string" ? frame.data.agent : null;
}

function textOf(frame: ActionFrame, fallback: string): string {
	for (const key of ["message", "error"]) {
		const value = frame.data[key];
		if (typeof value === "string" && value.trim()) return value;
	}
	return fallback;
}

// ── 画像 ──

export const SPROUT_PROFILE_STEPS = ["understand", "save"] as const;
export type SproutProfileStep = (typeof SPROUT_PROFILE_STEPS)[number];
export const SPROUT_PROFILE_ANCHOR = "sprout-profile";
export const PROFILE_PENDING_REASON = "还需要你补充几项信息";
const PROFILE_FAILED = "学习画像这次没有整理好，请稍后重试。";

const profileFlow = createStepFlow("profile", SPROUT_PROFILE_STEPS);

export function sproutProfileKey(uid: string): string {
	return `sprout.profile:${uid}`;
}

export function sproutProfileUnitId(step: SproutProfileStep): string {
	return profileFlow.unitId(step);
}

/** 纯函数：与画像无关或残缺的帧原样返回（同一引用）。 */
export function reduceSproutProfile(
	state: ActionState,
	frame: ActionFrame,
): ActionState {
	const agent = agentOf(frame);
	if (frame.event === "agent_calling" && agent === PROFILE_AGENT)
		return profileFlow.advanceTo(state, "understand");
	if (frame.event === "data_update") {
		if (frame.data.update_type === GENERATED_UPDATES.profile)
			return profileFlow.advanceTo(state, "save");
		if (frame.data.update_type === "profile_collecting")
			return profileFlow.mark(
				profileFlow.mark(state, "understand", "ready"),
				"save",
				"skipped",
				PROFILE_PENDING_REASON,
			);
	}
	if (frame.event === "agent_result" && agent === PROFILE_AGENT)
		return frame.data.success === false
			? profileFlow.fail(state, PROFILE_FAILED)
			: profileFlow.finish(state);
	if (frame.event === "error" && (agent === null || agent === PROFILE_AGENT))
		return state.groups.length
			? profileFlow.fail(state, textOf(frame, PROFILE_FAILED))
			: state;
	return state;
}

export const sproutProfileAdapter: ActionAdapter<ChatActionParams> = {
	kind: "sprout.profile",
	start: (params, signal) => params.channel.frames(signal),
	reduce: reduceSproutProfile,
	// 画像每轮都按服务端保存的结果为准，不续跑。
	canResume: () => false,
	anchorOf: () => SPROUT_PROFILE_ANCHOR,
};

// ── 学习路径 ──

export const BRANCH_PATH_STEPS = ["draft", "plan", "save"] as const;
export type BranchPathStep = (typeof BRANCH_PATH_STEPS)[number];
export const BRANCH_PATH_ANCHOR = "branch-path";
const PATH_FAILED = "学习路径这次没有生成，课程草案已保留，可以重试。";
const DRAFT_FAILED = "课程草案这次没有整理好，请换个说法再试一次。";

const pathFlow = createStepFlow("path", BRANCH_PATH_STEPS);

export function branchPathKey(uid: string): string {
	return `branch.path:${uid}`;
}

export function branchPathUnitId(step: BranchPathStep): string {
	return pathFlow.unitId(step);
}

/** 本轮结束时路径还没开始规划（只提出或修改了草案）：等学生确认，不算失败。 */
function endTurn(state: ActionState): ActionState {
	if (!state.groups.length || state.outcome) return state;
	if (state.units[pathFlow.unitId("plan")]?.state === "failed")
		return pathFlow.fail(state, PATH_FAILED);
	return { ...state, outcome: "declined" };
}

function reducePathAgent(state: ActionState, frame: ActionFrame): ActionState {
	if (frame.event === "agent_calling") return pathFlow.advanceTo(state, "plan");
	if (frame.event !== "agent_result") return state;
	// 失败的原因在随后的 error 帧里：先标记失败，等原因到了再结束动作。
	return frame.data.success === false
		? pathFlow.mark(state, "plan", "failed", PATH_FAILED)
		: pathFlow.finish(state);
}

/** 纯函数：与路径无关或残缺的帧原样返回（同一引用）。 */
export function reduceBranchPath(
	state: ActionState,
	frame: ActionFrame,
): ActionState {
	const agent = agentOf(frame);
	if (agent === PATH_AGENT && frame.event !== "error")
		return reducePathAgent(state, frame);
	if (agent === INTAKE_AGENT) {
		if (frame.event === "agent_calling")
			return pathFlow.advanceTo(state, "draft");
		if (frame.event === "agent_result")
			return frame.data.success === false
				? pathFlow.fail(state, DRAFT_FAILED)
				: pathFlow.mark(state, "draft", "ready");
	}
	if (
		frame.event === "data_update" &&
		frame.data.update_type === GENERATED_UPDATES.learning_path
	)
		return pathFlow.advanceTo(state, "save");
	if (frame.event === "error")
		return state.groups.length
			? pathFlow.fail(state, textOf(frame, PATH_FAILED), true)
			: state;
	if (frame.event === "session_completed") return endTurn(state);
	return state;
}

export const branchPathAdapter: ActionAdapter<ChatActionParams> = {
	kind: "branch.path",
	start: (params, signal) => params.channel.frames(signal),
	reduce: reduceBranchPath,
	// 失败后保留已确认的草案，由学生在对话里重试（retry_learning_path），不由运行时续跑。
	canResume: () => false,
	anchorOf: () => BRANCH_PATH_ANCHOR,
};
