import type { ActionState, Unit, UnitState } from "../types";

/**
 * 线性步骤的单元表（批改、成长报告、画像、学习路径共用）：一组步骤按顺序推进，
 * 前一步完成、当前一步生长、之后的保持种子。未变化的单元保持原引用（RT-3）。
 */
export interface StepFlow<Step extends string> {
	readonly group: string;
	readonly steps: readonly Step[];
	unitId(step: Step): string;
	/** 推进到某一步：这一步生长，之前未完成的视为完成；已完成或已跳过的步骤不退回。 */
	advanceTo(state: ActionState, step: Step): ActionState;
	/** 把一步标记为某个状态（完成、跳过）；不改变其他步骤。 */
	mark(
		state: ActionState,
		step: Step,
		to: UnitState,
		reason?: string,
	): ActionState;
	/** 全部完成（已跳过的保持跳过），动作成功。 */
	finish(state: ActionState): ActionState;
	/** 正在生长的那一步（没有则第一步）失败，带给学生看的原因。 */
	fail(state: ActionState, message: string, retryable?: boolean): ActionState;
	/** 当前正在生长的步骤。 */
	growing(state: ActionState): Step | undefined;
}

interface Flow<Step extends string> {
	group: string;
	steps: readonly Step[];
}

const idOf = <S extends string>(flow: Flow<S>, step: S) =>
	`${flow.group}:${step}`;

function makeUnit<S extends string>(
	flow: Flow<S>,
	step: S,
	state: UnitState,
	reason?: string,
	retryable = state === "failed",
): Unit {
	return {
		id: idOf(flow, step),
		group: flow.group,
		step,
		state,
		retryable,
		...(reason ? { reason } : {}),
	};
}

/** 状态没变就沿用原单元（同一引用）。 */
function keep<S extends string>(
	flow: Flow<S>,
	state: ActionState,
	step: S,
	wanted: UnitState,
): Unit {
	const current = state.units[idOf(flow, step)];
	return current?.state === wanted ? current : makeUnit(flow, step, wanted);
}

function withUnits<S extends string>(
	flow: Flow<S>,
	state: ActionState,
	units: Record<string, Unit>,
): ActionState {
	return { ...state, groups: [flow.group], units };
}

/** 第一次出现时把全部步骤铺成种子。 */
function ensure<S extends string>(
	flow: Flow<S>,
	state: ActionState,
): ActionState {
	if (state.groups.includes(flow.group)) return state;
	const units = Object.fromEntries(
		flow.steps.map((s) => [idOf(flow, s), makeUnit(flow, s, "seed")]),
	);
	return withUnits(flow, state, units);
}

const isSettled = (state: UnitState | undefined) =>
	state === "ready" || state === "skipped";

function advanceTo<S extends string>(
	flow: Flow<S>,
	state: ActionState,
	step: S,
): ActionState {
	const at = flow.steps.indexOf(step);
	const units: Record<string, Unit> = {};
	flow.steps.forEach((s, i) => {
		const current = state.units[idOf(flow, s)]?.state;
		let wanted: UnitState = i < at ? "ready" : "seed";
		if (i === at) wanted = "growing";
		else if (current && isSettled(current)) wanted = current;
		units[idOf(flow, s)] = keep(flow, state, s, wanted);
	});
	const unchanged =
		state.groups.includes(flow.group) &&
		flow.steps.every(
			(s) => units[idOf(flow, s)] === state.units[idOf(flow, s)],
		);
	return unchanged ? state : withUnits(flow, state, units);
}

function finish<S extends string>(
	flow: Flow<S>,
	state: ActionState,
): ActionState {
	const base = ensure(flow, state);
	const units: Record<string, Unit> = {};
	for (const s of flow.steps) {
		const current = base.units[idOf(flow, s)];
		units[idOf(flow, s)] =
			current?.state === "skipped" ? current : keep(flow, base, s, "ready");
	}
	return { ...withUnits(flow, base, units), outcome: "succeeded" };
}

function growing<S extends string>(flow: Flow<S>, state: ActionState) {
	return flow.steps.find(
		(s) => state.units[idOf(flow, s)]?.state === "growing",
	);
}

function fail<S extends string>(
	flow: Flow<S>,
	state: ActionState,
	message: string,
	retryable: boolean,
): ActionState {
	const base = ensure(flow, state);
	// 失败落在正在生长的那一步；已有失败的步骤（先报失败、后补原因）沿用它。
	const step =
		growing(flow, base) ??
		flow.steps.find((s) => base.units[idOf(flow, s)]?.state === "failed") ??
		flow.steps[0];
	const units = {
		...base.units,
		[idOf(flow, step)]: makeUnit(flow, step, "failed", message, retryable),
	};
	return {
		...withUnits(flow, base, units),
		outcome: "failed",
		notice: { kind: "error", message, retryable },
	};
}

function mark<S extends string>(
	flow: Flow<S>,
	state: ActionState,
	step: S,
	to: UnitState,
	reason?: string,
): ActionState {
	const base = ensure(flow, state);
	const current = base.units[idOf(flow, step)];
	if (current?.state === to && current.reason === reason) return base;
	const units = {
		...base.units,
		[idOf(flow, step)]: makeUnit(flow, step, to, reason),
	};
	return withUnits(flow, base, units);
}

export function createStepFlow<Step extends string>(
	group: string,
	steps: readonly Step[],
): StepFlow<Step> {
	const flow: Flow<Step> = { group, steps };
	return {
		group,
		steps,
		unitId: (step) => idOf(flow, step),
		growing: (state) => growing(flow, state),
		advanceTo: (state, step) => advanceTo(flow, state, step),
		mark: (state, step, to, reason) => mark(flow, state, step, to, reason),
		finish: (state) => finish(flow, state),
		fail: (state, message, retryable = true) =>
			fail(flow, state, message, retryable),
	};
}
