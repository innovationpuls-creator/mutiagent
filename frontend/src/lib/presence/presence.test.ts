import { describe, expect, it, vi } from "vitest";
import type { ActionAdapter, ActionFrame } from "../ai-action";
import { createActionStore, leafChapterAdapter } from "../ai-action";
import { gazeOffset } from "./anchors";
import { connectPresenceToActions } from "./connectActions";
import {
	createPresenceStore,
	GAZE_MIN_INTERVAL_MS,
	HAPPY_HOLD_MS,
	type PresenceClock,
} from "./store";

function fakeClock() {
	let now = 0;
	let timers: Array<{ at: number; run: () => void; id: number }> = [];
	let seq = 0;
	const clock: PresenceClock = {
		now: () => now,
		setTimeout: (run, ms) => {
			seq += 1;
			timers.push({ at: now + ms, run, id: seq });
			return seq;
		},
		clearTimeout: (id) => {
			timers = timers.filter((t) => t.id !== id);
		},
	};
	const advance = (ms: number) => {
		const target = now + ms;
		for (;;) {
			const due = timers
				.filter((t) => t.at <= target)
				.sort((a, b) => a.at - b.at)[0];
			if (!due) break;
			timers = timers.filter((t) => t !== due);
			now = due.at;
			due.run();
		}
		now = target;
	};
	return { clock, advance };
}

describe("在场层", () => {
	it("MQ-9 视线每秒换目标不超过 2 次，窗口内只保留最后一个", () => {
		const { clock, advance } = fakeClock();
		const presence = createPresenceStore(clock);
		const changes: Array<string | null> = [];
		presence.subscribe(() => changes.push(presence.getSnapshot().gaze));
		for (let i = 0; i < 20; i += 1) {
			presence.lookAt(`leaf-section-1.${i}`);
			advance(50);
		}
		advance(1000);
		expect(changes.length).toBeLessThanOrEqual(
			1 + Math.ceil(2000 / GAZE_MIN_INTERVAL_MS),
		);
		expect(presence.getSnapshot().gaze).toBe("leaf-section-1.19");
		const perSecond = changes.length / 2;
		expect(perSecond).toBeLessThanOrEqual(2);
	});

	it("多个来源取最需要被看见的情绪；开心会自然淡去", () => {
		const { clock, advance } = fakeClock();
		const presence = createPresenceStore(clock);
		presence.setMood("chat", "working");
		presence.setMood("leaf", "worried");
		expect(presence.getSnapshot().mood).toBe("worried");
		presence.setMood("leaf", null);
		expect(presence.getSnapshot().mood).toBe("working");
		presence.setMood("chat", "happy");
		expect(presence.getSnapshot().mood).toBe("happy");
		advance(HAPPY_HOLD_MS + 1);
		expect(presence.getSnapshot().mood).toBe("idle");
	});

	it("同一个动作只送达一次，重新发起后可再次送达", () => {
		const presence = createPresenceStore(fakeClock().clock);
		presence.cue("deliver", "leaf-generate", "a");
		const first = presence.getSnapshot().cue;
		presence.cue("deliver", "leaf-generate", "a");
		expect(presence.getSnapshot().cue).toBe(first);
		presence.rearm("a");
		presence.cue("deliver", "leaf-generate", "a");
		expect(presence.getSnapshot().cue?.id).toBe((first?.id ?? 0) + 1);
	});

	it("视线偏移指向锚点且不超过半径", () => {
		const eyes = { left: 0, top: 0, width: 10, height: 10 };
		expect(
			gazeOffset(eyes, { left: 300, top: 400, width: 10, height: 10 }, 5),
		).toEqual({ x: 3, y: 4 });
		expect(gazeOffset(eyes, null, 5)).toEqual({ x: 0, y: 0 });
		expect(
			gazeOffset(eyes, { left: 2, top: 0, width: 10, height: 10 }, 5),
		).toEqual({ x: 2, y: 0 });
	});
});

describe("运行时驱动在场层（页面不直接改情绪）", () => {
	it("发起 → 倾听、接收并看向按钮；首帧 → 工作；小节生长 → 看向它；成功 → 开心并送达", async () => {
		const { clock, advance } = fakeClock();
		const presence = createPresenceStore(clock);
		const actions = createActionStore();
		connectPresenceToActions(actions, presence);
		let push: (frame: ActionFrame) => void = () => {};
		const queue: ActionFrame[] = [];
		let wake: () => void = () => {};
		push = (frame) => {
			queue.push(frame);
			wake();
		};
		const adapter = {
			...leafChapterAdapter,
			start: async function* () {
				for (;;) {
					const next = queue.shift();
					if (next) {
						yield next;
						if (next.event === "generation_completed") return;
						continue;
					}
					await new Promise<void>((resolve) => {
						wake = resolve;
					});
				}
			},
		} as unknown as ActionAdapter<null>;
		actions.start("leaf", adapter, null, "leaf-generate");
		expect(presence.getSnapshot()).toMatchObject({
			mood: "listening",
			gaze: "leaf-generate",
			cue: { type: "receive", anchor: "leaf-generate" },
		});
		push({
			event: "agent_calling",
			data: { kind: "course_resource_chapter", section_ids: ["1.1"] },
		});
		push({
			event: "agent_progress",
			data: {
				kind: "course_resource_section",
				section_id: "1.1",
				phase: "markdown",
				status: "running",
			},
		});
		await new Promise((r) => setTimeout(r, 0));
		// 视线节流：先在按钮上停够 500ms，再移向正在生长的小节。
		expect(presence.getSnapshot()).toMatchObject({
			mood: "working",
			gaze: "leaf-generate",
		});
		advance(GAZE_MIN_INTERVAL_MS);
		expect(presence.getSnapshot()).toMatchObject({
			mood: "working",
			gaze: "leaf-section-1.1",
		});
		push({
			event: "generation_completed",
			data: { outcome: "completed", failed: [] },
		});
		await new Promise((r) => setTimeout(r, 0));
		expect(presence.getSnapshot()).toMatchObject({
			mood: "happy",
			cue: { type: "deliver", anchor: "leaf-generate" },
		});
	});
});

describe("锚点与 hook", () => {
	it("按 data-ai-anchor 测量位置，不存在或不可见时为 null", async () => {
		const { anchorProps, measureAnchor } = await import("./anchors");
		const el = document.createElement("div");
		for (const [k, v] of Object.entries(anchorProps("leaf-section-1.2")))
			el.setAttribute(k, v);
		document.body.append(el);
		el.getBoundingClientRect = () =>
			({ left: 1, top: 2, width: 3, height: 4 }) as DOMRect;
		expect(measureAnchor("leaf-section-1.2")).toMatchObject({
			left: 1,
			width: 3,
		});
		el.getBoundingClientRect = () =>
			({ left: 0, top: 0, width: 0, height: 0 }) as DOMRect;
		expect(measureAnchor("leaf-section-1.2")).toBeNull();
		expect(measureAnchor("leaf-section-9")).toBeNull();
		el.remove();
	});

	it("usePresence 订阅变化，reset 回到平静", async () => {
		const { renderHook, act } = await import("@testing-library/react");
		const { usePresence } = await import("./usePresence");
		const presence = createPresenceStore(fakeClock().clock);
		const { result } = renderHook(() => usePresence(presence));
		act(() => presence.setMood("leaf", "worried"));
		expect(result.current.mood).toBe("worried");
		act(() => {
			presence.lookAt("x");
			presence.reset();
		});
		expect(result.current).toEqual({ mood: "idle", gaze: null, cue: null });
	});
});

describe("在场层边界", () => {
	it("重排（繁忙退避）不重复发出接收；不可重试的失败不让 AI 担心；送达需要发起点", () => {
		const presence = createPresenceStore(fakeClock().clock);
		const listeners: Array<(s: never) => void> = [];
		const actions = {
			observe: (fn: (s: never) => void) => {
				listeners.push(fn);
				return () => {};
			},
		};
		connectPresenceToActions(actions as never, presence);
		const emit = (signal: unknown) => {
			for (const fn of listeners) fn(signal as never);
		};
		emit({
			key: "a",
			type: "phase",
			phase: "submitting",
			previous: "running",
			origin: "btn",
		});
		expect(presence.getSnapshot().cue).toBeNull();
		emit({
			key: "a",
			type: "unit",
			unit: {
				id: "1:x",
				group: "1",
				step: "x",
				state: "failed",
				retryable: false,
			},
			anchor: "s",
		});
		expect(presence.getSnapshot().mood).toBe("listening");
		emit({
			key: "a",
			type: "phase",
			phase: "succeeded",
			previous: "running",
			origin: null,
		});
		expect(presence.getSnapshot().cue).toBeNull();
		expect(presence.getSnapshot().mood).toBe("happy");
	});

	it("取消订阅后不再收到通知；同一视线不重复设置", () => {
		const presence = createPresenceStore(fakeClock().clock);
		let calls = 0;
		const off = presence.subscribe(() => (calls += 1));
		presence.lookAt("a");
		presence.lookAt("a");
		off();
		presence.setMood("x", "working");
		expect(calls).toBe(1);
	});

	it("开心被新情绪覆盖时取消淡出计时；视线回到原目标时撤销待定切换", () => {
		const { clock, advance } = fakeClock();
		const presence = createPresenceStore(clock);
		presence.setMood("x", "happy");
		presence.setMood("x", "working");
		advance(HAPPY_HOLD_MS + 1);
		expect(presence.getSnapshot().mood).toBe("working");
		presence.lookAt("a");
		presence.lookAt("b");
		presence.lookAt("a");
		advance(GAZE_MIN_INTERVAL_MS);
		expect(presence.getSnapshot().gaze).toBe("a");
	});

	it("视线偏移：目标与自身重合时不偏；没有 CSS.escape 也能查找", async () => {
		const { measureAnchor } = await import("./anchors");
		const box = { left: 0, top: 0, width: 10, height: 10 };
		expect(gazeOffset(box, box, 5)).toEqual({ x: 0, y: 0 });
		const original = globalThis.CSS;
		vi.stubGlobal("CSS", undefined);
		expect(measureAnchor("nothing")).toBeNull();
		vi.stubGlobal("CSS", original);
		vi.unstubAllGlobals();
	});
});
