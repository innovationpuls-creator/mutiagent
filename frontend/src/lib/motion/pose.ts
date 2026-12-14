import { spring, type Transition } from "framer-motion";

/**
 * 在动画开始前同步写好起始姿态。
 *
 * 动画第一帧之前浏览器可能先绘制一次：不先写好，第一帧会是“已在原位、开始变得可见”，
 * 下一帧才跳到起点（验收 MQ-2、MQ-4）。在 layout effect 里调用，绘制前生效。
 *
 * 整块表面、整页的运动一律动 `transform` 字符串而不是 x / y / scale：前者由 framer
 * 交给 WAAPI 在合成线程上跑（弹簧转成 linear() 缓动），主线程忙时也不掉帧；后者走 JS
 * 帧循环，挂载大块内容的那几帧会卡住运动（M5 实测相邻两帧跳了 126px）。
 */
export function applyStartPose(
	el: HTMLElement,
	pose: { x?: number; y?: number; scale?: number; opacity?: number },
) {
	const { x, y, scale, opacity } = pose;
	if (x !== undefined || y !== undefined || scale !== undefined)
		el.style.transform = poseTransform({ x, y, scale });
	if (opacity !== undefined) el.style.opacity = String(opacity);
}

/** 平移 + 缩放的 transform 字符串。函数列表固定，WAAPI 能逐项插值，中途反向也连续。 */
export function poseTransform(pose: {
	x?: number;
	y?: number;
	scale?: number;
}) {
	return `translateX(${pose.x ?? 0}px) translateY(${pose.y ?? 0}px) scale(${pose.scale ?? 1})`;
}

/** 原位姿态（与 poseTransform 同一函数列表）。 */
export const REST_TRANSFORM = poseTransform({});

/**
 * 升起前先在起点停留的时间（秒，约两帧）：第一帧可见时就在起点（MQ-4）。
 * M5 实测不停留时第一帧已离开起点 33px。
 */
export const EMERGE_DELAY = 0.034;

/**
 * 动画结束后清掉内联的 transform / opacity：恒等 transform 也会让元素成为
 * position: fixed 后代的包含块，里面的浮层会跟着错位。
 */
export function clearPose(el: HTMLElement) {
	el.style.transform = "";
	el.style.opacity = "";
	el.style.transformOrigin = "";
}

type SpringSpec = { type: "spring"; visualDuration: number; bounce: number };
/** 剩余距离 < 0.4% 即结束：与 MQ 4.1 在 120px 典型位移上的 0.5px 落定标准一致。 */
const SETTLE = 0.004;
const cache = new Map<
	string,
	{ duration: number; ease: (t: number) => number }
>();

/**
 * 把弹簧令牌换成等价的“时长 + 缓动函数”。transform 写成字符串时 framer 不能直接跑弹簧
 * （弹簧只认数值，字符串会悄悄退回默认补间）；缓动函数会被转成 WAAPI 的 linear()，
 * 在合成线程上跑出与弹簧相同的曲线。补间原样返回。
 */
export function compositorTransition<T extends Transition>(
	transition: T,
): T | Transition {
	if (transition.type !== "spring") return transition;
	const { visualDuration, bounce } = transition as unknown as SpringSpec;
	const key = `${visualDuration}:${bounce}`;
	let hit = cache.get(key);
	if (!hit) {
		const gen = spring({ keyframes: [0, 1], visualDuration, bounce });
		let end = 0;
		for (let t = 0; t <= 3000; t += 4) {
			if (Math.abs(gen.next(t).value - 1) > SETTLE) end = t + 4;
		}
		const duration = Math.max(end, 16);
		hit = {
			duration: duration / 1000,
			ease: (p: number) => (p >= 1 ? 1 : gen.next(p * duration).value),
		};
		cache.set(key, hit);
	}
	const {
		type: _type,
		visualDuration: _v,
		bounce: _b,
		...rest
	} = transition as Record<string, unknown>;
	return { ...rest, duration: hit.duration, ease: hit.ease } as Transition;
}

/** 一帧（60fps）的毫秒数。 */
const FRAME_MS = 1000 / 60;
/**
 * 相邻两帧的目标最大位移。MQ-2 上限 40px，留 25% 余量给帧间隔抖动
 * （M6 实测按 34px 设计时，生产构建里最大一帧 41px）。
 */
const MAX_STEP_PX = 30;
/** 长距离升起的时长上限（秒）：加上 EMERGE_DELAY 仍在 550ms 落定之内。 */
const MAX_FLIGHT_S = 0.5;
/** smoothstep：两端速度为 0（第一帧仍在起点、落地不过冲），最大斜率 1.5。 */
const glide = (t: number) => (t >= 1 ? 1 : t * t * (3 - 2 * t));
const GLIDE_PEAK_SLOPE = 1.5;

/** 这条曲线在 60fps 下相邻两帧的最大进度差。 */
function peakStep(ease: (t: number) => number, durationS: number) {
	const dt = FRAME_MS / (durationS * 1000);
	let peak = 0;
	for (let t = 0; t < 1; t += dt / 4)
		peak = Math.max(peak, ease(Math.min(1, t + dt)) - ease(t));
	return peak;
}

/**
 * 升起的过渡：弹簧时长固定，飞得越远单帧位移越大。预计单帧位移超过上限时，
 * 改用 smoothstep 滑行，时长按距离加长（不超过 MAX_FLIGHT_S）。
 * M6 实测：AI 角色（右下角）升到屏幕中央约 650px，弹簧单帧位移 63px。
 */
export function riseTransition<T extends Transition>(
	transition: T,
	distancePx: number,
): T | Transition {
	const base = compositorTransition(transition);
	const { duration, ease } = base as { duration?: unknown; ease?: unknown };
	if (typeof duration !== "number" || typeof ease !== "function") return base;
	const step = distancePx * peakStep(ease as (t: number) => number, duration);
	if (step <= MAX_STEP_PX) return base;
	const needed =
		(distancePx * GLIDE_PEAK_SLOPE * FRAME_MS) / MAX_STEP_PX / 1000;
	return {
		...base,
		duration: Math.min(MAX_FLIGHT_S, Math.max(duration, needed)),
		ease: glide,
	} as Transition;
}
