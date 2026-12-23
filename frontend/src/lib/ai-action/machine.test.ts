import { describe, expect, it } from "vitest";
import { ACTION_PHASES, MACHINE_EVENTS, transition } from "./machine";

/**
 * RT-11：每个“状态 × 事件”组合的结果都写在这里（迁移目标或 "·" 表示忽略）。
 * 列顺序与 MACHINE_EVENTS 一致：
 * start firstEvent requeue succeed partial fail decline sendFailed pause disconnect resume retry settle reset
 */
const EXPECTED: Record<string, string> = {
	idle: "submitting · · · · · · · · · · · · idle",
	submitting:
		"· running submitting succeeded partial failed idle failed paused paused · · · idle",
	running:
		"· · submitting succeeded partial failed idle · paused paused · · · idle",
	succeeded: "submitting · · · · · · · · · · submitting settled idle",
	partial: "submitting · · · · · · · · · · submitting settled idle",
	failed: "submitting · · · · · · · · · · submitting · idle",
	paused: "submitting · · · · · · · · · submitting submitting · idle",
	settled: "submitting · · · · · · · · · · submitting · idle",
};

describe("RT-11 状态机完备", () => {
	it("穷举 8 个状态 × 14 个事件，结果与表一致", () => {
		expect(Object.keys(EXPECTED)).toEqual([...ACTION_PHASES]);
		for (const phase of ACTION_PHASES) {
			const actual = MACHINE_EVENTS.map(
				(event) => transition(phase, event) ?? "·",
			).join(" ");
			expect(actual, phase).toBe(EXPECTED[phase]);
		}
	});

	it("所有迁移目标都是合法状态，非法迁移数为 0", () => {
		for (const phase of ACTION_PHASES) {
			for (const event of MACHINE_EVENTS) {
				const next = transition(phase, event);
				if (next !== null) expect(ACTION_PHASES).toContain(next);
			}
		}
	});

	it("进行中只能经由终态、暂停、断线或重排离开", () => {
		const exits = MACHINE_EVENTS.filter(
			(event) => transition("running", event) !== null,
		);
		expect(exits).toEqual([
			"requeue",
			"succeed",
			"partial",
			"fail",
			"decline",
			"pause",
			"disconnect",
			"reset",
		]);
	});
});
