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
/** 60fps 一帧的毫秒数。 */
const FRAME_MS = 1000 / 60;

/**
 * 相邻两帧的最大位移与尺寸变化（MQ-2），按“每帧”折算：采样的 rAF 偶尔漏掉一帧时，
 * 两个样本之间隔了两帧，位移要除以 2。合成线程上的动画不会因为主线程漏采而跳帧
 * （M6 实测一次漏采把 2×24px 记成了 48px）。
 */
export function maxJump(samples: MotionSample[]) {
	const list = visible(samples);
	let px = 0;
	let scale = 0;
	for (let i = 1; i < list.length; i += 1) {
		const a = list[i - 1];
		const b = list[i];
		const frames = Math.max(1, Math.round((b.t - a.t) / FRAME_MS));
		px = Math.max(px, Math.hypot(b.cx - a.cx, b.cy - a.cy) / frames);
		if (a.w > 0) scale = Math.max(scale, Math.abs(b.w / a.w - 1) / frames);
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

/**
 * 被“动画驱动”的布局属性（MQ-1）：同一元素同一属性在 ≥2 个相邻帧间连续变化才算。
 * 内容插入或数据到达造成的一次性尺寸变化（例如出现一条报错、图表数据就位）不是动画，
 * 只会在一帧里变一次；`layoutChanges` 仍给出严格计数，两者都记录。
 */
export function animatedLayoutChanges(samples: MotionSample[]): string[] {
	const list = visible(samples);
	const runs = new Map<string, number>();
	const hits = new Set<string>();
	for (let i = 1; i < list.length; i += 1) {
		const a = list[i - 1].layout.split("/");
		const b = list[i].layout.split("/");
		const changed = new Set<string>();
		a.forEach((node, n) => {
			const fa = node.split("|");
			const fb = (b[n] ?? "").split("|");
			fa.forEach((v, f) => {
				if (v !== fb[f]) changed.add(`${n}:${f}`);
			});
		});
		for (const key of runs.keys()) if (!changed.has(key)) runs.delete(key);
		for (const key of changed) {
			const run = (runs.get(key) ?? 0) + 1;
			runs.set(key, run);
			if (run >= 2) hits.add(key);
		}
	}
	return [...hits];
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

/**
 * 容器变形（rise：起点控件自己长成表面）的单帧上限（doc 13 MQ-2）。
 * 位移和尺寸是起点到终点固定的一段路，单帧变化由时长决定：打开从 540ms 缩到 300ms、
 * 关闭缩到 180ms 以内后，同一段路每帧要走得更多（原来是 40px、0.18）。
 * 路程不变、曲线不变，所以仍能查出“跳了一帧”（实测最大 52.6px、0.315）。普通位移类动作仍按 40px、0.08。
 */
export const MORPH_MAX_STEP = { px: 60, scale: 0.34 };
/** 打开、关闭的落定上限（ms）：300 和 200，各加一两帧采样误差。 */
export const MORPH_OPEN_MS = 340;
export const MORPH_CLOSE_MS = 217;

/** 容器变形期间新增合成图层上限（doc 13 PF-5）：外壳、起点照片、内容淡入各一层，外加遮罩。 */
export const MORPH_EXTRA_LAYERS = 8;
