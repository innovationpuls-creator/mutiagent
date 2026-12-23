import type { ActionState, Unit } from "./types";

/** 中止或中断时把正在生长的单元收回种子；其余单元保持原引用（RT-2）。 */
export function rewindGrowing(state: ActionState): ActionState {
	let units: Record<string, Unit> | null = null;
	for (const unit of Object.values(state.units)) {
		if (unit.state !== "growing") continue;
		units ??= { ...state.units };
		units[unit.id] = { ...unit, state: "seed" };
	}
	return units ? { ...state, units } : state;
}
