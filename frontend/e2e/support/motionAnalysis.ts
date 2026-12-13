/** 逐帧录制结果的纯分析函数（验收 MQ、CAL）。不依赖浏览器，便于校准。 */
export interface MotionSample {
	/** performance.now()，毫秒 */
	t: number;
	present: boolean;
	cx: number;
	cy: number;
	w: number;
	h: number;
	opacity: number;
	/** 元素及祖先的布局类属性快照，用于 MQ-1 */
	layout: string;
}

export const SETTLE_PX = 0.5;
export const SETTLE_SCALE = 0.002;
export const SETTLE_OPACITY = 0.01;

function visible(samples: MotionSample[]) {
	return samples.filter((s) => s.present);
}

/** 从 t0 起，到位移、缩放、透明度都稳定在最终值附近为止的时间（ms）。 */
export function settleTime(samples: MotionSample[], t0: number): number {
	const list = visible(samples);
	const last = list.at(-1);
	if (!last) return Number.POSITIVE_INFINITY;
	let settledAt = t0;
	for (const s of list) {
		const moving =
			Math.hypot(s.cx - last.cx, s.cy - last.cy) >= SETTLE_PX ||
			Math.abs(s.w / last.w - 1) >= SETTLE_SCALE ||
			Math.abs(s.opacity - last.opacity) >= SETTLE_OPACITY;
		if (moving) settledAt = s.t;
	}
	return Math.max(0, settledAt - t0);
}

/** 相邻两帧的最大中心位移（px）与最大缩放变化（比例）。 */
export function maxJump(samples: MotionSample[]) {
	const list = visible(samples);
	let px = 0;
	let scale = 0;
	for (let i = 1; i < list.length; i += 1) {
		const a = list[i - 1];
		const b = list[i];
		px = Math.max(px, Math.hypot(b.cx - a.cx, b.cy - a.cy));
		if (a.w > 0) scale = Math.max(scale, Math.abs(b.w / a.w - 1));
	}
	return { px, scale };
}

/** 沿主轴的过冲（相对总位移）和可见回摆次数（每次回摆幅度 ≥ 0.5px 才计）。 */
export function overshoot(samples: MotionSample[], axis: "x" | "y") {
	const list = visible(samples);
	if (list.length < 2) return { ratio: 0, reversals: 0 };
	const key = axis === "x" ? "cx" : "cy";
	const start = list[0][key];
	const end = list.at(-1)?.[key] ?? start;
	const distance = end - start;
	if (Math.abs(distance) < SETTLE_PX) return { ratio: 0, reversals: 0 };
	const dir = Math.sign(distance);
	let beyond = 0;
	let reversals = 0;
	let extreme = list[0][key];
	let heading = dir;
	for (const s of list) {
		const v = s[key];
		beyond = Math.max(beyond, (v - end) * dir);
		if ((v - extreme) * heading > 0) {
			extreme = v;
		} else if (Math.abs(v - extreme) >= SETTLE_PX) {
			reversals += 1;
			heading = -heading;
			extreme = v;
		}
	}
	return { ratio: beyond / Math.abs(distance), reversals };
}

/** 录制期间发生过变化的布局属性快照数（MQ-1：应为 0）。 */
export function layoutChanges(samples: MotionSample[]): string[] {
	const list = visible(samples);
	const changed: string[] = [];
	for (let i = 1; i < list.length; i += 1) {
		if (list[i].layout !== list[i - 1].layout) {
			changed.push(`${list[i - 1].layout} → ${list[i].layout}`);
		}
	}
	return changed;
}

/** 在 tReverse 时刻反向：反向后第一帧位移与反向前最后一帧位移之比（MQ-3）。 */
export function reversalRatio(
	samples: MotionSample[],
	tReverse: number,
): number {
	const list = visible(samples);
	const idx = list.findIndex((s) => s.t >= tReverse);
	if (idx < 2 || idx >= list.length - 1) return 0;
	const step = (a: MotionSample, b: MotionSample) =>
		Math.hypot(b.cx - a.cx, b.cy - a.cy);
	const before = step(list[idx - 2], list[idx - 1]);
	const after = step(list[idx - 1], list[idx]);
	return before === 0 ? 0 : after / before;
}

export function median(values: number[]): number {
	const sorted = [...values].sort((a, b) => a - b);
	const mid = Math.floor(sorted.length / 2);
	return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function percentile(values: number[], p: number): number {
	if (values.length === 0) return 0;
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[
		Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)
	];
}
