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
