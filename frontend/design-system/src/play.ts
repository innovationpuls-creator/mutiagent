/**
 * 不用 React 的页面怎样播动词：`OneTree.play(元素, "grow")`。
 * 姿态、弹簧、档位、幅度预算都取自产品的动效库；减少动效时只做 120ms 淡入淡出。
 */
import type { Transition } from "framer-motion";
import {
	CONCURRENT_MOTION_LIMIT,
	getMotionTier,
	motionBudget,
	SHAKE_KEYFRAMES,
	SHAKE_TRANSITION,
	type Verb,
	verbMotion,
} from "../../src/lib/motion";
import { type OriginRect, rectOf } from "../../src/lib/motion/origin";
import { TURN_FROM_DEG } from "../../src/lib/motion/PageStage";
import { compositorTransition, poseTransform } from "../../src/lib/motion/pose";
import { getStaggerDelay } from "../../src/styles/motion-tokens";
import { causeDirection, lastCause } from "./cause";
import { hold, letGo, takeOver, transformOf } from "./live";
import { catchUp, deliver, fadeGrown, wake } from "./relay";

export interface PlayOptions {
	phase?: "enter" | "exit";
	/** 从哪里来（退场时：回哪里去）。`reveal` 不写时，默认是刚才按下的那一点。 */
	from?: Element | OriginRect;
	/** 秒。 */
	delay?: number;
}

interface Pose {
	transform: string;
	rest: string;
	opacity: number;
	origin?: string;
}

const PERSPECTIVE = 1400;
/** 结果送达时从原大的七成开始。 */
const ARRIVE_SCALE = 0.7;
const REST = poseTransform({});

/** 祖先有缩放（放映中的幻灯片）时，屏幕上的距离要换算成元素自己的 px。 */
const zoomOf = (el: HTMLElement) => {
	const box = el.parentElement;
	return box?.offsetWidth
		? box.getBoundingClientRect().width / box.offsetWidth
		: 1;
};

/** 从 `el` 的中心指向来处的中心。 */
function offsetTo(el: HTMLElement, from: PlayOptions["from"]) {
	if (!from) return null;
	const a = from instanceof Element ? rectOf(from) : from;
	const b = rectOf(el);
	const zoom = zoomOf(el);
	return {
		x: (a.x + a.width / 2 - (b.x + b.width / 2)) / zoom,
		y: (a.y + a.height / 2 - (b.y + b.height / 2)) / zoom,
	};
}

function poseOf(verb: Verb, el: HTMLElement, from: PlayOptions["from"]): Pose {
	const pose = (
		at: Parameters<typeof poseTransform>[0],
		opacity = 0,
		origin?: string,
	): Pose => ({ transform: poseTransform(at), rest: REST, opacity, origin });
	const offset = offsetTo(el, from);
	// 大画布（幻灯片）按 --motion-scale 放大位移，和 CSS 动词一致。
	const by =
		Number(getComputedStyle(el).getPropertyValue("--motion-scale")) || 1;
	switch (verb) {
		case "press":
			return pose({ scale: 0.98 }, 1);
		case "travel":
		case "gaze":
			return pose(offset ?? { x: -28 * by }, 1);
		case "grow":
			return pose({ scale: 0.96, y: 6 * by }, 0, "top center");
		case "rise":
			return pose({ ...(offset ?? { y: 16 * by }), scale: 0.96 });
		case "arrive":
			return pose({ ...(offset ?? { y: 24 * by }), scale: ARRIVE_SCALE });
		case "turn": {
			const turned = (deg: number) =>
				`perspective(${PERSPECTIVE}px) rotateY(${deg}deg)`;
			return {
				transform: turned(TURN_FROM_DEG),
				rest: turned(0),
				opacity: 0,
				origin: "left center",
			};
		}
		default: {
			// 从起因那一侧过来一小段；说不出起因的（首屏、滚动）从下面浮上来。
			const to = causeDirection(el, from ?? lastCause());
			return pose(
				to ? { x: to.x * 14 * by, y: to.y * 14 * by } : { y: 8 * by },
			);
		}
	}
}

/** 弹簧令牌换成浏览器自己跑的“时长 + 曲线”。 */
function timingOf(transition: Transition, delay = 0): KeyframeAnimationOptions {
	const { duration = 0.12, ease = "linear" } = compositorTransition(
		transition,
	) as { duration?: number; ease?: unknown };
	const named: Record<string, string> = { easeOut: "ease-out" };
	const easing =
		typeof ease === "function"
			? `linear(${Array.from({ length: 41 }, (_, i) => Number(ease(i / 40)).toFixed(4)).join(", ")})`
			: Array.isArray(ease)
				? `cubic-bezier(${ease.join(", ")})`
				: (named[String(ease)] ?? String(ease));
	return { duration: duration * 1000, delay: delay * 1000, easing };
}
const QUICK = { duration: 0.12, ease: "linear" } as const;

/**
 * 播完返回 true；中途被下一次播放接手返回 false，占用的预算当场交还。
 * 用浏览器自己的动画：停下就是停下，不会事后再往元素上写一遍样式。
 */
async function run(
	el: HTMLElement,
	frames: Keyframe[],
	timing: KeyframeAnimationOptions,
	release: () => void = () => undefined,
): Promise<boolean> {
	takeOver(el);
	const a = el.animate(frames, { ...timing, fill: "both" });
	const stop = () => {
		a.cancel();
		release();
	};
	hold(el, stop);
	const finished = await a.finished.then(
		() => true,
		() => false,
	);
	if (!letGo(el, stop)) return false;
	release();
	a.cancel();
	return finished;
}

/** 大动作（幅度 ≥ 3）同一时刻只放一个；占不到就退成淡入。 */
function major(verb: Verb, level: number) {
	if (level < 3) return { allowed: true, release: () => undefined };
	const release = motionBudget.acquireMajor(verb);
	return { allowed: release !== null, release: release ?? (() => undefined) };
}

async function shake(el: HTMLElement, delay: number) {
	await run(
		el,
		SHAKE_KEYFRAMES.map((x) => ({ transform: `translateX(${x}px)` })),
		timingOf(SHAKE_TRANSITION, delay),
	);
}

/**
 * 播放一个动词。进场从起始姿态走到元素自己的样子；退场走到起始姿态并停在那里，
 * 由调用方随后移除或隐藏元素。同一元素再次播放，从此刻的位置和深浅接着走。
 */
export async function play(
	el: HTMLElement,
	verb: Verb,
	{ phase = "enter", from, delay = 0 }: PlayOptions = {},
): Promise<void> {
	const leaving = phase === "exit";
	if (leaving) {
		const fading = fadeGrown(el);
		if (fading) return fading;
	} else {
		wake(el);
		// 还在从 AI 身上长出来：把这一段长完，不跳到别的样子。
		const growing = catchUp(el);
		if (growing) return growing;
	}
	if (verb === "arrive" && !leaving && from instanceof Element) {
		// 等的时候还没来，不能先露出来。
		const wait = [{ opacity: 0 }, { opacity: 0 }];
		if (delay && !(await run(el, wait, { duration: delay * 1000 }))) return;
		return deliver(el, from);
	}
	const spec = verbMotion(verb, getMotionTier(), phase);
	if (verb === "shake") {
		if (spec.allowTransform) await shake(el, delay);
		return;
	}
	// 先记下此刻的样子再停：同一元素再次播放从这里接着走。
	const now = Number(getComputedStyle(el).opacity);
	const held = takeOver(el);
	el.style.transform = "";
	if (!leaving) el.style.opacity = "";
	const pose = poseOf(verb, el, from);
	const budget = major(verb, spec.level);
	const moves = spec.allowTransform && budget.allowed;
	// 没有位移的选中不用动；但接手了别人的半透明，就要把它补完。
	if (!moves && pose.opacity === 1 && !held) return budget.release();
	const own = el.style.transformOrigin;
	if (moves && pose.origin) el.style.transformOrigin = pose.origin;
	const here = held && transformOf(el, held);
	const start = {
		opacity: held ? now : pose.opacity,
		transform: pose.transform,
	};
	const rest = { opacity: 1, transform: pose.rest };
	const away = { opacity: pose.opacity, transform: pose.transform };
	const path = leaving
		? [{ opacity: now, transform: here ?? pose.rest }, away]
		: verb === "press"
			? [
					{ opacity: start.opacity, transform: here ?? pose.rest },
					{ opacity: 1, transform: pose.transform },
					rest,
				]
			: [{ ...start, transform: here ?? pose.transform }, rest];
	const done = await run(
		el,
		moves ? path : path.map(({ opacity }) => ({ opacity })),
		timingOf(moves ? spec.transition : QUICK, delay),
		() => {
			budget.release();
			// 播完、被接手都还原，下一个动作不会从别人的边上放大。
			el.style.transformOrigin = own;
		},
	);
	if (!done || !leaving) return;
	// 退场停在离开的样子，等调用方移除。
	el.style.opacity = String(away.opacity);
	if (moves) el.style.transform = away.transform;
}

/** 一组元素依次出现：每个晚 45ms，最多晚 240ms；超过同时运动上限的直接就位。 */
export function stagger(
	els: Iterable<HTMLElement>,
	verb: Verb = "reveal",
): Promise<unknown> {
	const list = [...els];
	const limit = CONCURRENT_MOTION_LIMIT[getMotionTier()] || list.length;
	return Promise.all(
		list.map((el, i) => {
			const delay = getStaggerDelay(i);
			if (i < limit) return play(el, verb, { delay });
			// 超过上限的不位移，跟最后一批一起淡入，不能比前面的先出现。
			return run(el, [{ opacity: 0 }, { opacity: 1 }], timingOf(QUICK, delay));
		}),
	);
}
