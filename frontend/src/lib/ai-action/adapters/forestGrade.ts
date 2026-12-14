import type { FrameChannel } from "../channel";
import type {
	ActionAdapter,
	ActionFrame,
	ActionState,
	Unit,
	UnitState,
} from "../types";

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

export function forestGradeUnitId(step: ForestGradeStep): string {
	return `${GROUP}:${step}`;
}

function unit(step: ForestGradeStep, state: UnitState, reason?: string): Unit {
	return {
		id: forestGradeUnitId(step),
		group: GROUP,
		step,
		state,
		retryable: state === "failed",
		...(reason ? { reason } : {}),
	};
}

/** 推进到某一步：之前的步骤完成，这一步生长中，之后的保持种子。 */
function advanceTo(state: ActionState, step: ForestGradeStep): ActionState {
	const at = FOREST_GRADE_STEPS.indexOf(step);
	const units: Record<string, Unit> = {};
	FOREST_GRADE_STEPS.forEach((s, i) => {
		const current = state.units[forestGradeUnitId(s)];
		const wanted: UnitState = i < at ? "ready" : i === at ? "growing" : "seed";
		units[forestGradeUnitId(s)] =
			current?.state === wanted ? current : unit(s, wanted);
	});
	return { ...state, groups: [GROUP], units };
}

function finish(state: ActionState): ActionState {
	const units = Object.fromEntries(
		FOREST_GRADE_STEPS.map((s) => [forestGradeUnitId(s), unit(s, "ready")]),
	);
	return { ...state, groups: [GROUP], units, outcome: "succeeded" };
}

function fail(state: ActionState, message: string): ActionState {
	const base = state.groups.length ? state : advanceTo(state, "grade");
	const units = { ...base.units };
	const growing = FOREST_GRADE_STEPS.find(
		(s) => units[forestGradeUnitId(s)]?.state === "growing",
	);
	const step = growing ?? "grade";
	units[forestGradeUnitId(step)] = unit(step, "failed", message);
	return {
		...base,
		units,
		outcome: "failed",
		notice: { kind: "error", message, retryable: true },
	};
}

/** 纯函数：未知或残缺的帧原样返回（同一引用）。 */
export function reduceForestGrade(
	state: ActionState,
	frame: ActionFrame,
): ActionState {
	if (frame.event === "status") {
		const step = PHASE_STEP[String(frame.data.phase)];
		return step ? advanceTo(state, step) : state;
	}
	if (frame.event === "done") return finish(state);
	if (frame.event === "error") {
		const message =
			typeof frame.data.message === "string" && frame.data.message.trim()
				? frame.data.message
				: FALLBACK_ERROR;
		return fail(state, message);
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
