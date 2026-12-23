/** 一次 AI 动作的整体阶段（docs/ui-design/12 §5.1）。 */
export type ActionPhase =
	| "idle"
	| "submitting"
	| "running"
	| "succeeded"
	| "partial"
	| "failed"
	| "paused"
	| "settled";

/** 单元在界面上的状态：种子 → 生长 → 就绪 / 失败 / 跳过。 */
export type UnitState = "seed" | "growing" | "ready" | "failed" | "skipped";

export interface Unit {
	/** 例如 "1.2:video" */
	readonly id: string;
	/** 例如 "1.2"（小节），界面按组布局 */
	readonly group: string;
	/** 例如 "video"（阶段） */
	readonly step: string;
	readonly state: UnitState;
	/** 中文、给学生看的原因 */
	readonly reason?: string;
	readonly retryable: boolean;
}

/** 服务端终态归一后的结果；`declined` 指“这次没开工”（繁忙、要侧重点、未开放）。 */
export type ActionOutcome = "succeeded" | "partial" | "failed" | "declined";

export type NoticeKind =
	| "busy"
	| "busy_exhausted"
	| "needs_focus"
	| "refused"
	| "error"
	| "disconnected";

export interface ActionNotice {
	readonly kind: NoticeKind;
	readonly message: string;
	readonly retryable: boolean;
	readonly code?: string;
	readonly action?: string;
}

export interface ActionState {
	readonly phase: ActionPhase;
	/** 组的展示顺序 */
	readonly groups: readonly string[];
	readonly units: Readonly<Record<string, Unit>>;
	/** 适配器读到终态帧后写入，运行时据此推进状态机 */
	readonly outcome: ActionOutcome | null;
	readonly notice: ActionNotice | null;
}

/** L0 解析后的帧：事件名加已解析的 JSON。 */
export interface ActionFrame {
	readonly event: string;
	readonly data: Readonly<Record<string, unknown>>;
}

export interface ActionAdapter<Params> {
	readonly kind: string;
	/** 用 L0 发起请求并逐帧产出；请求本身失败时抛 `ActionRequestError`。 */
	start(params: Params, signal: AbortSignal): AsyncIterable<ActionFrame>;
	/** 纯函数：未知或残缺的帧原样返回 state（同一引用）。 */
	reduce(state: ActionState, frame: ActionFrame): ActionState;
	canResume(state: ActionState): boolean;
	/** 单元对应的在场层锚点（AI 视线落点）。 */
	anchorOf(unit: Unit): string;
}

/** 请求没发出去或被服务端直接拒绝（非 2xx），带给学生看的中文说明。 */
export class ActionRequestError extends Error {
	readonly status: number;
	readonly code: string | null;
	readonly action: string | null;

	constructor(
		message: string,
		status: number,
		code: string | null = null,
		action: string | null = null,
	) {
		super(message);
		this.name = "ActionRequestError";
		this.status = status;
		this.code = code;
		this.action = action;
	}
}

export const EMPTY_ACTION_STATE: ActionState = Object.freeze({
	phase: "idle",
	groups: Object.freeze([]) as readonly string[],
	units: Object.freeze({}),
	outcome: null,
	notice: null,
});
