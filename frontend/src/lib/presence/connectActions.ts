import type { ActionSignal, ActionStore } from "../ai-action";
import type { Mood, PresenceStore } from "./store";

const PHASE_MOOD: Record<string, Mood | null> = {
	submitting: "listening",
	running: "working",
	succeeded: "happy",
	partial: "worried",
	failed: "worried",
	paused: null,
	idle: null,
	settled: null,
};

function onPhase(
	presence: PresenceStore,
	signal: Extract<ActionSignal, { type: "phase" }>,
) {
	presence.setMood(signal.key, PHASE_MOOD[signal.phase] ?? null);
	if (signal.phase === "submitting" && signal.previous !== "running") {
		presence.rearm(signal.key);
		if (signal.origin) {
			// “交给 AI”的因果：AI 先看向发起的按钮，再看向正在生长的地方。
			presence.cue("receive", signal.origin, signal.key);
			presence.lookAt(signal.origin);
		}
	}
	if (signal.phase === "succeeded" && signal.origin)
		presence.cue("deliver", signal.origin, signal.key);
	const finished = signal.phase !== "submitting" && signal.phase !== "running";
	if (finished) presence.lookAt(null);
}

function onUnit(
	presence: PresenceStore,
	signal: Extract<ActionSignal, { type: "unit" }>,
) {
	if (signal.unit.state === "growing") presence.lookAt(signal.anchor);
	if (signal.unit.state === "failed" && signal.unit.retryable)
		presence.setMood(signal.key, "worried");
}

/**
 * 运行时 → 在场层的唯一通道：页面不能直接改 AI 的情绪（§6）。
 * 返回取消函数。
 */
export function connectPresenceToActions(
	actions: ActionStore,
	presence: PresenceStore,
): () => void {
	return actions.observe((signal) => {
		if (signal.type === "phase") onPhase(presence, signal);
		else onUnit(presence, signal);
	});
}
