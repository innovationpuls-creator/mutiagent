import { isAbortError } from "../sse";
import { isActive, type MachineEvent, transition } from "./machine";
import {
	type ActionAdapter,
	type ActionFrame,
	type ActionNotice,
	type ActionPhase,
	ActionRequestError,
	type ActionState,
	EMPTY_ACTION_STATE,
	type Unit,
} from "./types";
import { rewindGrowing } from "./units";

/** 繁忙时的退避间隔（验收 RT-4）：1s、2s、4s，之后不再自动请求。 */
export const BUSY_BACKOFF_MS: readonly number[] = [1000, 2000, 4000];

const DISCONNECTED: ActionNotice = {
	kind: "disconnected",
	message: "连接中断，已暂停。已经完成的部分都保存好了，可以继续生成。",
	retryable: true,
};
const BUSY_EXHAUSTED: ActionNotice = {
	kind: "busy_exhausted",
	message: "这一章正在另一处生成，暂时排不上。请稍后再试。",
	retryable: true,
};

/** 运行时对外广播的信号，在场层据此驱动 AI 角色（运行时是唯一写入方）。 */
export type ActionSignal =
	| {
			readonly key: string;
			readonly type: "phase";
			readonly phase: ActionPhase;
			readonly previous: ActionPhase;
			readonly origin: string | null;
	  }
	| {
			readonly key: string;
			readonly type: "unit";
			readonly unit: Unit;
			readonly anchor: string;
	  };

interface RunRecord {
	key: string;
	adapter: ActionAdapter<unknown>;
	params: unknown;
	origin: string | null;
	state: ActionState;
	controller: AbortController | null;
	/** 每次发起递增，旧循环据此认出自己已过期 */
	generation: number;
}

type End = "terminal" | "stopped" | "disconnected" | "busy";

export interface ActionStoreOptions {
	sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
}

function defaultSleep(ms: number, signal: AbortSignal): Promise<void> {
	return new Promise((resolve) => {
		const timer = setTimeout(resolve, ms);
		signal.addEventListener(
			"abort",
			() => {
				clearTimeout(timer);
				resolve();
			},
			{ once: true },
		);
	});
}

export class ActionStore {
	private readonly sleep: (ms: number, signal: AbortSignal) => Promise<void>;
	private readonly runs = new Map<string, RunRecord>();
	private readonly listeners = new Map<string, Set<() => void>>();
	private readonly observers = new Set<(signal: ActionSignal) => void>();

	constructor(options: ActionStoreOptions = {}) {
		this.sleep = options.sleep ?? defaultSleep;
	}

	getState(key: string): ActionState | undefined {
		return this.runs.get(key)?.state;
	}

	subscribe(key: string, listener: () => void): () => void {
		let set = this.listeners.get(key);
		if (!set) {
			set = new Set();
			this.listeners.set(key, set);
		}
		set.add(listener);
		return () => {
			set.delete(listener);
		};
	}

	observe(observer: (signal: ActionSignal) => void): () => void {
		this.observers.add(observer);
		return () => {
			this.observers.delete(observer);
		};
	}

	/**
	 * 用服务器快照对账：没有进行中的运行时，以快照为准（§5.5）。
	 * 快照是“现状”而不是“刚发生的事”：只通知订阅者重渲染，不广播信号，
	 * 否则打开页面就会被当成“刚生成完”（播报、AI 情绪、数据刷新都会误触发）。
	 */
	reconcile<P>(key: string, adapter: ActionAdapter<P>, baseline: ActionState) {
		const record = this.ensure(key, adapter as ActionAdapter<unknown>);
		if (isActive(record.state.phase)) return;
		record.state = {
			...baseline,
			notice: record.state.notice ?? baseline.notice,
		};
		this.notify(key);
	}

	/** 发起；同一个键已在运行时直接返回 false（RT-6）。 */
	start<P>(
		key: string,
		adapter: ActionAdapter<P>,
		params: P,
		origin: string | null = null,
	): boolean {
		const record = this.ensure(key, adapter as ActionAdapter<unknown>);
		if (isActive(record.state.phase)) return false;
		const event: MachineEvent =
			record.state.phase === "paused" ? "resume" : "start";
		record.adapter = adapter as ActionAdapter<unknown>;
		record.params = params;
		record.origin = origin;
		record.generation += 1;
		if (!this.fire(record, event, { outcome: null, notice: null }))
			return false;
		void this.loop(record, record.generation);
		return true;
	}

	/** 暂停 = 立即中止流（RT-1），正在生长的单元回到种子（RT-2）。 */
	pause(key: string) {
		const record = this.runs.get(key);
		if (!record || !isActive(record.state.phase)) return;
		record.generation += 1;
		record.controller?.abort();
		record.controller = null;
		this.fire(record, "pause", { notice: null });
		this.commit(record, rewindGrowing(record.state));
	}

	/** 展示完成后收尾：succeeded/partial → settled。 */
	settle(key: string) {
		const record = this.runs.get(key);
		if (record) this.fire(record, "settle");
	}

	/** 登出即停（RT-10）：中止全部运行并清空。 */
	clear() {
		for (const record of this.runs.values()) {
			record.generation += 1;
			record.controller?.abort();
		}
		const keys = [...this.runs.keys()];
		this.runs.clear();
		for (const key of keys) this.notify(key);
	}

	private ensure(key: string, adapter: ActionAdapter<unknown>): RunRecord {
		const existing = this.runs.get(key);
		if (existing) return existing;
		const record: RunRecord = {
			key,
			adapter,
			params: undefined,
			origin: null,
			state: EMPTY_ACTION_STATE,
			controller: null,
			generation: 0,
		};
		this.runs.set(key, record);
		return record;
	}

	private notify(key: string) {
		for (const listener of this.listeners.get(key) ?? []) listener();
	}

	private broadcast(signal: ActionSignal) {
		for (const observer of this.observers) observer(signal);
	}

	private announceUnits(record: RunRecord, previous: ActionState) {
		if (previous.units === record.state.units) return;
		for (const unit of Object.values(record.state.units)) {
			if (previous.units[unit.id] === unit) continue;
			this.broadcast({
				key: record.key,
				type: "unit",
				unit,
				anchor: record.adapter.anchorOf(unit),
			});
		}
	}

	private commit(record: RunRecord, next: ActionState) {
		if (next === record.state) return;
		const previous = record.state;
		record.state = next;
		this.announceUnits(record, previous);
		if (previous.phase !== next.phase) {
			this.broadcast({
				key: record.key,
				type: "phase",
				phase: next.phase,
				previous: previous.phase,
				origin: record.origin,
			});
		}
		this.notify(record.key);
	}

	private fire(
		record: RunRecord,
		event: MachineEvent,
		patch?: Partial<ActionState>,
	): boolean {
		const phase = transition(record.state.phase, event);
		if (phase === null) return false;
		this.commit(record, { ...record.state, ...patch, phase });
		return true;
	}

	private applyFrame(record: RunRecord, frame: ActionFrame) {
		if (record.state.phase === "submitting") this.fire(record, "firstEvent");
		this.commit(record, record.adapter.reduce(record.state, frame));
	}

	private async consume(record: RunRecord, signal: AbortSignal): Promise<End> {
		try {
			for await (const frame of record.adapter.start(record.params, signal)) {
				if (signal.aborted) return "stopped";
				this.applyFrame(record, frame);
				if (record.state.outcome)
					return isBusy(record.state) ? "busy" : "terminal";
			}
			return signal.aborted ? "stopped" : "disconnected";
		} catch (error) {
			if (signal.aborted || isAbortError(error)) return "stopped";
			if (error instanceof ActionRequestError) {
				this.fire(record, "sendFailed", { notice: requestNotice(error) });
				return "stopped";
			}
			// 网络、超时、协议错误：如实暂停，已完成的单元保留，可以继续。
			return "disconnected";
		}
	}

	private settleOutcome(record: RunRecord) {
		const events = {
			succeeded: "succeed",
			partial: "partial",
			failed: "fail",
			declined: "decline",
		} as const;
		const outcome = record.state.outcome;
		if (outcome) this.fire(record, events[outcome]);
	}

	private async loop(record: RunRecord, generation: number) {
		for (let attempt = 0; ; attempt += 1) {
			const controller = new AbortController();
			record.controller = controller;
			const end = await this.consume(record, controller.signal);
			if (record.generation !== generation) return;
			if (end === "terminal") this.settleOutcome(record);
			if (end === "disconnected") {
				this.fire(record, "disconnect", { notice: DISCONNECTED });
				this.commit(record, rewindGrowing(record.state));
			}
			if (end !== "busy") break;
			if (attempt >= BUSY_BACKOFF_MS.length) {
				this.fire(record, "fail", {
					notice: BUSY_EXHAUSTED,
					outcome: "failed",
				});
				break;
			}
			this.fire(record, "requeue", { outcome: null });
			await this.sleep(BUSY_BACKOFF_MS[attempt] ?? 0, controller.signal);
			if (record.generation !== generation || controller.signal.aborted) return;
		}
		record.controller = null;
	}
}

export function createActionStore(
	options: ActionStoreOptions = {},
): ActionStore {
	return new ActionStore(options);
}

function isBusy(state: ActionState): boolean {
	return state.outcome === "declined" && state.notice?.kind === "busy";
}

function requestNotice(error: ActionRequestError): ActionNotice {
	return {
		kind: "error",
		message: error.message,
		retryable: error.status >= 500 || error.status === 0,
		...(error.code ? { code: error.code } : {}),
		...(error.action ? { action: error.action } : {}),
	};
}

/** 应用级单例：切换路由不影响进行中的动作（RT-7）。 */
export const actionStore = createActionStore();
