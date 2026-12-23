import { describe, expect, it } from "vitest";
import {
	leafChapterAdapter,
	leafChapterFromSnapshot,
} from "./adapters/leafChapter";
import { type ActionSignal, BUSY_BACKOFF_MS, createActionStore } from "./store";
import {
	type ActionAdapter,
	type ActionFrame,
	ActionRequestError,
	type ActionState,
} from "./types";

/** 一条可由测试逐帧推送的假流。 */
function channel() {
	const queue: Array<ActionFrame | "end" | Error> = [];
	let wake: (() => void) | null = null;
	const push = (item: ActionFrame | "end" | Error) => {
		queue.push(item);
		wake?.();
	};
	async function* read(signal: AbortSignal): AsyncIterable<ActionFrame> {
		for (;;) {
			if (signal.aborted) return;
			const item = queue.shift();
			if (item === "end") return;
			if (item instanceof Error) throw item;
			if (item) {
				yield item;
				continue;
			}
			await new Promise<void>((resolve) => {
				wake = resolve;
				signal.addEventListener("abort", () => resolve(), { once: true });
			});
		}
	}
	return { push, read };
}

function harness(options: { sleeps?: number[] } = {}) {
	const streams: ReturnType<typeof channel>[] = [];
	const signals: AbortSignal[] = [];
	const adapter: ActionAdapter<{ id: string }> = {
		...leafChapterAdapter,
		kind: "test",
		start: (_params, signal) => {
			const stream = channel();
			streams.push(stream);
			signals.push(signal);
			return stream.read(signal);
		},
	} as unknown as ActionAdapter<{ id: string }>;
	const store = createActionStore({
		sleep: async (ms) => {
			options.sleeps?.push(ms);
		},
	});
	const seen: ActionSignal[] = [];
	store.observe((signal) => seen.push(signal));
	return { store, adapter, streams, signals, seen, key: "k" };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const frame = (event: string, data: Record<string, unknown>): ActionFrame => ({
	event,
	data,
});
const calling = frame("agent_calling", {
	kind: "course_resource_chapter",
	section_ids: ["1.1", "1.2"],
});
const section = (id: string, phase: string, status: string) =>
	frame(status === "running" ? "agent_progress" : "agent_result", {
		kind: "course_resource_section",
		section_id: id,
		phase,
		status,
	});
const completed = (outcome: string, extra: Record<string, unknown> = {}) =>
	frame("generation_completed", { outcome, message: "", ...extra });

describe("运行时", () => {
	it("首帧进入 running，终态帧推进到 succeeded", async () => {
		const h = harness();
		h.store.start(h.key, h.adapter, { id: "a" }, "leaf-generate");
		expect(h.store.getState(h.key)?.phase).toBe("submitting");
		h.streams[0]?.push(calling);
		await flush();
		expect(h.store.getState(h.key)?.phase).toBe("running");
		h.streams[0]?.push(completed("completed", { failed: [] }));
		await flush();
		expect(h.store.getState(h.key)?.phase).toBe("succeeded");
		const phases = h.seen
			.filter((s) => s.type === "phase")
			.map((s) => (s.type === "phase" ? s.phase : ""));
		expect(phases).toEqual(["submitting", "running", "succeeded"]);
	});

	it("RT-6 进行中连续点击 5 次只发起 1 次请求", async () => {
		const h = harness();
		const results = Array.from({ length: 5 }, () =>
			h.store.start(h.key, h.adapter, { id: "a" }),
		);
		await flush();
		expect(results).toEqual([true, false, false, false, false]);
		expect(h.streams).toHaveLength(1);
	});

	it("RT-1 暂停在同一调用内中止请求；RT-2 生长中的单元回到种子，已完成的保持原引用", async () => {
		const h = harness();
		h.store.start(h.key, h.adapter, { id: "a" });
		h.streams[0]?.push(calling);
		h.streams[0]?.push(section("1.1", "markdown", "running"));
		h.streams[0]?.push(section("1.1", "markdown", "completed"));
		h.streams[0]?.push(section("1.1", "video", "running"));
		await flush();
		const ready = h.store.getState(h.key)?.units["1.1:markdown"];
		const t0 = performance.now();
		h.store.pause(h.key);
		expect(h.signals[0]?.aborted).toBe(true);
		expect(performance.now() - t0).toBeLessThan(50);
		const state = h.store.getState(h.key) as ActionState;
		expect(state.phase).toBe("paused");
		expect(state.units["1.1:video"]?.state).toBe("seed");
		expect(state.units["1.1:markdown"]).toBe(ready);
	});

	it("续跑从暂停重新发起，旧流的迟到帧不再生效", async () => {
		const h = harness();
		h.store.start(h.key, h.adapter, { id: "a" });
		h.streams[0]?.push(calling);
		await flush();
		h.store.pause(h.key);
		expect(h.store.start(h.key, h.adapter, { id: "a" })).toBe(true);
		h.streams[0]?.push(section("1.1", "markdown", "running"));
		await flush();
		expect(h.store.getState(h.key)?.units["1.1:markdown"]?.state).toBe("seed");
		expect(h.streams).toHaveLength(2);
	});

	it("RT-4 繁忙按 1s、2s、4s 退避，第 4 次仍繁忙则失败并停止自动请求", async () => {
		const sleeps: number[] = [];
		const h = harness({ sleeps });
		h.store.start(h.key, h.adapter, { id: "a" });
		for (let attempt = 0; attempt < 4; attempt += 1) {
			await flush();
			h.streams[attempt]?.push(
				completed("busy", { message: "这一章正在生成中" }),
			);
			await flush();
		}
		await flush();
		expect(sleeps).toEqual([...BUSY_BACKOFF_MS]);
		expect(h.streams).toHaveLength(4);
		const state = h.store.getState(h.key) as ActionState;
		expect(state.phase).toBe("failed");
		expect(state.notice?.kind).toBe("busy_exhausted");
		expect(state.notice?.message).toMatch(/稍后再试/);
	});

	it("繁忙一次后拿到锁，正常完成", async () => {
		const h = harness({ sleeps: [] });
		h.store.start(h.key, h.adapter, { id: "a" });
		h.streams[0]?.push(completed("busy"));
		await flush();
		await flush();
		h.streams[1]?.push(calling);
		h.streams[1]?.push(completed("completed", { failed: [] }));
		await flush();
		expect(h.store.getState(h.key)?.phase).toBe("succeeded");
	});

	it("流在没有终态时结束：如实暂停并提示可继续", async () => {
		const h = harness();
		h.store.start(h.key, h.adapter, { id: "a" });
		h.streams[0]?.push(calling);
		h.streams[0]?.push(section("1.2", "video", "running"));
		h.streams[0]?.push("end");
		await flush();
		const state = h.store.getState(h.key) as ActionState;
		expect(state.phase).toBe("paused");
		expect(state.notice?.kind).toBe("disconnected");
		expect(state.units["1.2:video"]?.state).toBe("seed");
	});

	it("网络错误同样暂停，不卡在进行中", async () => {
		const h = harness();
		h.store.start(h.key, h.adapter, { id: "a" });
		h.streams[0]?.push(calling);
		h.streams[0]?.push(new TypeError("Failed to fetch"));
		await flush();
		expect(h.store.getState(h.key)?.phase).toBe("paused");
	});

	it("请求被拒（非 2xx）进入失败并带中文说明", async () => {
		const h = harness();
		h.store.start(h.key, h.adapter, { id: "a" });
		h.streams[0]?.push(
			new ActionRequestError(
				"尚未配置可用的个人模型",
				428,
				"MODEL_NOT_CONFIGURED",
				"open_model_settings",
			),
		);
		await flush();
		const state = h.store.getState(h.key) as ActionState;
		expect(state.phase).toBe("failed");
		expect(state.notice).toMatchObject({
			message: "尚未配置可用的个人模型",
			code: "MODEL_NOT_CONFIGURED",
			retryable: false,
		});
	});

	it("RT-7 所有订阅者离开后动作照常推进", async () => {
		const h = harness();
		const unsubscribe = h.store.subscribe(h.key, () => {});
		h.store.start(h.key, h.adapter, { id: "a" });
		unsubscribe();
		h.streams[0]?.push(calling);
		h.streams[0]?.push(completed("completed", { failed: [] }));
		await flush();
		expect(h.signals[0]?.aborted).toBe(false);
		expect(h.store.getState(h.key)?.phase).toBe("succeeded");
	});

	it("RT-10 登出即停：中止并清空", async () => {
		const h = harness();
		let notified = 0;
		h.store.subscribe(h.key, () => {
			notified += 1;
		});
		h.store.start(h.key, h.adapter, { id: "a" });
		h.store.clear();
		expect(h.signals[0]?.aborted).toBe(true);
		expect(h.store.getState(h.key)).toBeUndefined();
		expect(notified).toBeGreaterThan(0);
	});

	it("快照对账不覆盖进行中的运行，空闲时以快照为准", async () => {
		const h = harness();
		const baseline = leafChapterFromSnapshot({
			sectionIds: ["1.1"],
			progress: { "1.1": { markdown: "completed" } },
			errors: {},
			composed: new Set(),
			regenerating: new Set(),
		});
		h.store.reconcile(h.key, h.adapter, baseline);
		expect(h.store.getState(h.key)?.phase).toBe("paused");
		h.store.start(h.key, h.adapter, { id: "a" });
		h.store.reconcile(h.key, h.adapter, baseline);
		expect(h.store.getState(h.key)?.phase).toBe("submitting");
	});

	it("快照对账是现状不是事件：只通知重渲染，不广播信号", () => {
		const h = harness();
		let notified = 0;
		h.store.subscribe(h.key, () => {
			notified += 1;
		});
		h.store.reconcile(
			h.key,
			h.adapter,
			leafChapterFromSnapshot({
				sectionIds: ["1.1"],
				progress: {},
				errors: {},
				composed: new Set(["1.1"]),
				regenerating: new Set(),
			}),
		);
		expect(h.store.getState(h.key)?.phase).toBe("settled");
		expect(notified).toBe(1);
		expect(h.seen).toEqual([]);
	});

	it("单元信号带锚点，供在场层转动视线", async () => {
		const h = harness();
		h.store.start(h.key, h.adapter, { id: "a" });
		h.streams[0]?.push(calling);
		h.streams[0]?.push(section("1.2", "markdown", "running"));
		await flush();
		const growing = h.seen.find(
			(s) => s.type === "unit" && s.unit.state === "growing",
		);
		expect(growing).toMatchObject({ type: "unit", anchor: "leaf-section-1.2" });
	});
});
