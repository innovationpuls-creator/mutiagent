import {
	API_BASE_URL,
	authenticatedFetch,
	notifyAuthInvalidFromError,
	readApiError,
} from "../../../api/http";
import { frameJson, readSseFrames } from "../../sse";
import {
	type ActionAdapter,
	type ActionFrame,
	type ActionNotice,
	type ActionPhase,
	ActionRequestError,
	type ActionState,
	EMPTY_ACTION_STATE,
	type Unit,
	type UnitState,
} from "../types";
import { rewindGrowing } from "../units";

/** 每个小节的四个阶段，顺序即界面上的生长顺序。 */
export const LEAF_STEPS = [
	"markdown",
	"video",
	"animation",
	"compose",
] as const;
export type LeafStep = (typeof LEAF_STEPS)[number];

export const VIDEO_SKIPPED_REASON =
	"这一节暂时没有找到合适的视频，文字和动画照常可读。";
const STEP_FAILED_REASON = "这一步没有完成，可以重试。";
/** 心跳每 15 秒一次；90 秒毫无字节视为断线。 */
const IDLE_TIMEOUT_MS = 90_000;

export interface LeafChapterParams {
	token: string;
	courseId: string;
	chapterId: string;
	mode: "generate" | "regenerate";
	focus?: string;
}

export function leafChapterKey(courseId: string, chapterId: string): string {
	return `leaf.chapter:${courseId}:${chapterId}`;
}

export function leafUnitId(sectionId: string, step: LeafStep): string {
	return `${sectionId}:${step}`;
}

export function leafSectionAnchor(sectionId: string): string {
	return `leaf-section-${sectionId}`;
}

const warned = new Set<string>();
function warnOnce(reason: string) {
	if (!import.meta.env.DEV || warned.has(reason)) return;
	warned.add(reason);
	console.warn(`[leaf.chapter] 忽略无法识别的帧：${reason}`);
}

/** 仅供测试：清空“已告警”记录。 */
export function resetLeafAdapterWarnings() {
	warned.clear();
}

function isStep(value: unknown): value is LeafStep {
	return (
		typeof value === "string" &&
		(LEAF_STEPS as readonly string[]).includes(value)
	);
}

function seedUnit(group: string, step: LeafStep): Unit {
	return {
		id: leafUnitId(group, step),
		group,
		step,
		state: "seed",
		retryable: false,
	};
}

/** 补齐缺少的组；已有单元保持原引用。 */
function withGroups(
	state: ActionState,
	groups: readonly string[],
): ActionState {
	const missing = groups.filter((group) => !state.groups.includes(group));
	if (missing.length === 0) return state;
	const units = { ...state.units };
	for (const group of missing) {
		for (const step of LEAF_STEPS)
			units[leafUnitId(group, step)] ??= seedUnit(group, step);
	}
	return { ...state, groups: [...state.groups, ...missing], units };
}

function withUnit(state: ActionState, next: Unit): ActionState {
	const current = state.units[next.id];
	if (
		current &&
		current.state === next.state &&
		current.reason === next.reason &&
		current.retryable === next.retryable
	) {
		return state;
	}
	return { ...state, units: { ...state.units, [next.id]: next } };
}

function sectionUnitState(data: Readonly<Record<string, unknown>>): {
	state: UnitState;
	reason?: string;
	retryable: boolean;
} | null {
	if (data.status === "running") return { state: "growing", retryable: false };
	if (data.status === "error") {
		const message =
			typeof data.message === "string" && data.message
				? data.message
				: STEP_FAILED_REASON;
		return { state: "failed", reason: message, retryable: true };
	}
	if (data.status !== "completed") return null;
	if (data.phase === "video" && data.video_unavailable === true) {
		return { state: "skipped", reason: VIDEO_SKIPPED_REASON, retryable: false };
	}
	return { state: "ready", retryable: false };
}

function reduceSection(state: ActionState, frame: ActionFrame): ActionState {
	const { data } = frame;
	const group = data.section_id;
	const next = sectionUnitState(data);
	if (typeof group !== "string" || !group || !isStep(data.phase) || !next) {
		warnOnce(`${frame.event}:${String(data.phase)}:${String(data.status)}`);
		return state;
	}
	const grown = withGroups(state, [group]);
	const base =
		grown.units[leafUnitId(group, data.phase)] ?? seedUnit(group, data.phase);
	return withUnit(grown, {
		id: base.id,
		group,
		step: data.phase,
		state: next.state,
		retryable: next.retryable,
		...(next.reason ? { reason: next.reason } : {}),
	});
}

function reduceChapter(state: ActionState, frame: ActionFrame): ActionState {
	const ids = frame.data.section_ids;
	if (frame.event !== "agent_calling") return state;
	if (!Array.isArray(ids) || !ids.every((id) => typeof id === "string")) {
		warnOnce("agent_calling:section_ids");
		return state;
	}
	return withGroups(state, ids as string[]);
}

function completionNotice(
	data: Readonly<Record<string, unknown>>,
): ActionNotice | null {
	const message = typeof data.message === "string" ? data.message : "";
	const kinds = {
		busy: "busy",
		needs_focus: "needs_focus",
		refused: "refused",
	} as const;
	const kind = kinds[data.outcome as keyof typeof kinds];
	if (kind) return { kind, message, retryable: kind === "busy" };
	if (data.outcome === "failed")
		return { kind: "error", message, retryable: true };
	return null;
}

function reduceCompleted(state: ActionState, frame: ActionFrame): ActionState {
	const { data } = frame;
	const failed = Array.isArray(data.failed) ? data.failed.length : 0;
	const outcomes = {
		completed: failed > 0 ? "partial" : "succeeded",
		failed: "failed",
		busy: "declined",
		needs_focus: "declined",
		refused: "declined",
	} as const;
	const outcome = outcomes[data.outcome as keyof typeof outcomes];
	if (!outcome) {
		warnOnce(`generation_completed:${String(data.outcome)}`);
		return state;
	}
	const settled = outcome === "succeeded" ? state : rewindGrowing(state);
	return { ...settled, outcome, notice: completionNotice(data) };
}

function reduceError(state: ActionState, frame: ActionFrame): ActionState {
	const { data } = frame;
	const message =
		typeof data.message === "string" && data.message
			? data.message
			: "本章内容生成中断，请稍后继续。";
	const notice: ActionNotice = {
		kind: "error",
		message,
		retryable: data.retryable !== false,
		...(typeof data.error_code === "string" ? { code: data.error_code } : {}),
		...(typeof data.action === "string" ? { action: data.action } : {}),
	};
	return { ...rewindGrowing(state), outcome: "failed", notice };
}

/** 纯函数归约：服务端一帧 → 单元变化（CT-2、CT-6）。 */
/**
 * 本地帧：服务端接受了一次“重新生成”。重新生成会逐节覆盖旧内容，进度要从零数起；
 * 等服务端真正开跑（agent_calling）才清，被拒绝（忙、未配置模型）时旧状态原样保留。
 */
export const LEAF_RESTART_EVENT = "leaf_restart";

function reduceRestart(state: ActionState): ActionState {
	const units: Record<string, Unit> = {};
	for (const { id, group, step } of Object.values(state.units))
		units[id] = { id, group, step, state: "seed", retryable: false };
	return { ...state, units };
}

export function reduceLeafChapter(
	state: ActionState,
	frame: ActionFrame,
): ActionState {
	if (frame.event === LEAF_RESTART_EVENT) return reduceRestart(state);
	if (frame.event === "generation_completed")
		return reduceCompleted(state, frame);
	if (frame.event === "generation_error") return reduceError(state, frame);
	const isAgentFrame =
		frame.event === "agent_calling" ||
		frame.event === "agent_progress" ||
		frame.event === "agent_result";
	if (!isAgentFrame) {
		warnOnce(`event:${frame.event}`);
		return state;
	}
	if (frame.data.kind === "course_resource_section")
		return reduceSection(state, frame);
	if (frame.data.kind === "course_resource_chapter")
		return reduceChapter(state, frame);
	warnOnce(`kind:${String(frame.data.kind)}`);
	return state;
}

export interface LeafSnapshotInput {
	/** 本章叶子小节，按展示顺序 */
	sectionIds: readonly string[];
	progress: Readonly<
		Record<string, Partial<Record<LeafStep, "completed" | "failed" | null>>>
	>;
	errors: Readonly<
		Record<string, { phase: string; message: string; retryable: boolean }>
	>;
	composed: ReadonlySet<string>;
	/** 重新生成还没完成的小节：composed 里是上一版，进度看检查点 */
	regenerating: ReadonlySet<string>;
}

function snapshotUnit(
	input: LeafSnapshotInput,
	group: string,
	step: LeafStep,
): Unit {
	const unit = seedUnit(group, step);
	if (input.composed.has(group) && !input.regenerating.has(group))
		return { ...unit, state: "ready" };
	const status = input.progress[group]?.[step];
	if (status === "completed") return { ...unit, state: "ready" };
	if (status !== "failed") return unit;
	const error = input.errors[group];
	const reason =
		error && error.phase === step ? error.message : STEP_FAILED_REASON;
	return {
		...unit,
		state: "failed",
		reason,
		retryable: error?.retryable ?? true,
	};
}

/**
 * 快照只有检查点，没有“这次运行怎么结束的”。按检查点推断：
 * 全部拼装 → 已完成；每个没拼装的小节都有失败步骤 → 跑完了但有失败（部分完成）；
 * 还有没失败也没完成的小节 → 中途停下（已暂停）；什么都没有 → 空闲。
 * 重新生成一开始就停下时也什么都没有，但它已经发起过，算已暂停。
 */
function snapshotPhase(
	units: readonly Unit[],
	regenerating: ReadonlySet<string>,
): ActionPhase {
	const composes = units.filter((unit) => unit.step === "compose");
	const unfinished = composes
		.filter((unit) => unit.state !== "ready")
		.map((unit) => unit.group);
	if (composes.length > 0 && unfinished.length === 0) return "settled";
	if (!units.some((unit) => unit.state !== "seed"))
		return unfinished.some((group) => regenerating.has(group))
			? "paused"
			: "idle";
	const failedGroups = new Set(
		units.filter((unit) => unit.state === "failed").map((unit) => unit.group),
	);
	return unfinished.every((group) => failedGroups.has(group))
		? "partial"
		: "paused";
}

/** 用服务器快照恢复基线：刷新后显示“已暂停”，如实而不假装还在生成（RT-5）。 */
export function leafChapterFromSnapshot(input: LeafSnapshotInput): ActionState {
	const units: Record<string, Unit> = {};
	for (const group of input.sectionIds) {
		for (const step of LEAF_STEPS)
			units[leafUnitId(group, step)] = snapshotUnit(input, group, step);
	}
	const phase = snapshotPhase(Object.values(units), input.regenerating);
	return { ...EMPTY_ACTION_STATE, phase, groups: [...input.sectionIds], units };
}

async function* requestLeafChapter(
	params: LeafChapterParams,
	signal: AbortSignal,
): AsyncIterable<ActionFrame> {
	const url = `${API_BASE_URL}/api/leaf/courses/${encodeURIComponent(params.courseId)}/chapters/${encodeURIComponent(params.chapterId)}/generate`;
	const response = await authenticatedFetch(url, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			Authorization: `Bearer ${params.token}`,
		},
		body: JSON.stringify({
			mode: params.mode,
			...(params.focus ? { focus: params.focus } : {}),
		}),
		signal,
	});
	if (!response.ok || !response.body) {
		const error = await readApiError(response);
		notifyAuthInvalidFromError(response, error);
		const detail =
			typeof error?.detail === "string"
				? error.detail
				: "这次没能发起生成，请稍后再试。";
		throw new ActionRequestError(
			detail,
			response.status,
			error?.error_code ?? null,
			error?.action ?? null,
		);
	}
	let restartPending = params.mode === "regenerate";
	for await (const frame of readSseFrames(response.body, {
		signal,
		idleTimeoutMs: IDLE_TIMEOUT_MS,
	})) {
		const data = frameJson(frame);
		if (!data || typeof data !== "object") continue;
		if (restartPending && frame.event === "agent_calling") {
			restartPending = false;
			yield { event: LEAF_RESTART_EVENT, data: {} };
		}
		yield { event: frame.event, data: data as Record<string, unknown> };
	}
}

export const leafChapterAdapter: ActionAdapter<LeafChapterParams> = {
	kind: "leaf.chapter",
	start: requestLeafChapter,
	reduce: reduceLeafChapter,
	canResume: (state) =>
		state.phase === "paused" ||
		state.phase === "partial" ||
		(state.phase === "failed" && state.notice?.retryable !== false),
	anchorOf: (unit) => leafSectionAnchor(unit.group),
};
