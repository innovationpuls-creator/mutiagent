import type { FrameChannel } from "../channel";
import type { ActionAdapter, ActionFrame, ActionState } from "../types";
import { createStepFlow } from "./stepFlow";

/** 批改流的两个阶段，顺序即界面上的步骤顺序（docs/ui-design/12 §11.1）。 */
export const FOREST_GRADE_STEPS = ["grade", "analyze"] as const;
export type ForestGradeStep = (typeof FOREST_GRADE_STEPS)[number];

const GROUP = "attempt";
export const FOREST_SUBMIT_ANCHOR = "forest-submit";
const FALLBACK_ERROR = "批改没有完成，答案已保存在本机，可以重试。";

/** 服务端 status.phase → 步骤 */
const PHASE_STEP: Record<string, ForestGradeStep> = {
	grading: "grade",
	analyzing: "analyze",
};

export interface ForestGradeParams {
	channel: FrameChannel;
}

export function forestGradeKey(quizId: string): string {
	return `forest.grade:${quizId}`;
}

const flow = createStepFlow(GROUP, FOREST_GRADE_STEPS);

export function forestGradeUnitId(step: ForestGradeStep): string {
	return flow.unitId(step);
}

/** 纯函数：未知或残缺的帧原样返回（同一引用）。 */
export function reduceForestGrade(
	state: ActionState,
	frame: ActionFrame,
): ActionState {
	if (frame.event === "status") {
		const step = PHASE_STEP[String(frame.data.phase)];
		return step ? flow.advanceTo(state, step) : state;
	}
	if (frame.event === "done") return flow.finish(state);
	if (frame.event === "error") {
		const message =
			typeof frame.data.message === "string" && frame.data.message.trim()
				? frame.data.message
				: FALLBACK_ERROR;
		return flow.fail(state, message);
	}
	return state;
}

export const forestGradeAdapter: ActionAdapter<ForestGradeParams> = {
	kind: "forest.grade",
	start: (params, signal) => params.channel.frames(signal),
	reduce: reduceForestGrade,
	// 批改不能续跑：结果以服务端为准，页面按提交编号查询。
	canResume: () => false,
	anchorOf: () => FOREST_SUBMIT_ANCHOR,
};
