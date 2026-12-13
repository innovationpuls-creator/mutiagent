import type { ActionPhase } from "./types";

export const ACTION_PHASES: readonly ActionPhase[] = [
	"idle",
	"submitting",
	"running",
	"succeeded",
	"partial",
	"failed",
	"paused",
	"settled",
];

export type MachineEvent =
	| "start"
	| "firstEvent"
	| "requeue"
	| "succeed"
	| "partial"
	| "fail"
	| "decline"
	| "sendFailed"
	| "pause"
	| "disconnect"
	| "resume"
	| "retry"
	| "settle"
	| "reset";

export const MACHINE_EVENTS: readonly MachineEvent[] = [
	"start",
	"firstEvent",
	"requeue",
	"succeed",
	"partial",
	"fail",
	"decline",
	"sendFailed",
	"pause",
	"disconnect",
	"resume",
	"retry",
	"settle",
	"reset",
];

const TERMINAL = {
	succeed: "succeeded",
	partial: "partial",
	fail: "failed",
	decline: "idle",
	pause: "paused",
	disconnect: "paused",
	reset: "idle",
} as const;

const RESTART = {
	start: "submitting",
	retry: "submitting",
	reset: "idle",
} as const;

/**
 * 状态 × 事件 → 下一状态。表里没有的组合一律“忽略”（返回 null），由 machine.test 穷举固定。
 * 终态帧可能是第一帧（例如繁忙），所以 submitting 也接受终态事件。
 */
const TABLE: Record<ActionPhase, Partial<Record<MachineEvent, ActionPhase>>> = {
	idle: { start: "submitting", reset: "idle" },
	submitting: {
		...TERMINAL,
		firstEvent: "running",
		requeue: "submitting",
		sendFailed: "failed",
	},
	running: { ...TERMINAL, requeue: "submitting" },
	succeeded: { ...RESTART, settle: "settled" },
	partial: { ...RESTART, settle: "settled" },
	failed: { ...RESTART },
	paused: { ...RESTART, resume: "submitting" },
	settled: { ...RESTART },
};

/** 返回下一状态；null 表示该事件在此状态下被明确忽略。 */
export function transition(
	phase: ActionPhase,
	event: MachineEvent,
): ActionPhase | null {
	return TABLE[phase][event] ?? null;
}

export function isActive(phase: ActionPhase): boolean {
	return phase === "submitting" || phase === "running";
}
