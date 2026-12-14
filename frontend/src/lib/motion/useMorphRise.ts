import { animate } from "framer-motion";
import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";
import { motionBudget } from "./budget";
import type { MotionTier } from "./environment";
import { flipFrom, type OriginRect, rectOf } from "./origin";
import {
	applyStartPose,
	clearPose,
	EMERGE_DELAY,
	poseTransform,
	REST_TRANSFORM,
	riseTransition,
} from "./pose";
import { holdStageWait } from "./stage";
import { useMotionTier } from "./useMotionTier";
import { MINIMAL_FADE, verbMotion } from "./verbs";

function play(el: HTMLElement, from: OriginRect, tier: MotionTier) {
	const motion = verbMotion("rise", tier);
	const release = motion.allowTransform
		? motionBudget.acquireMajor("rise")
		: null;
	if (!release) {
		// 减少动效或已有主角在动：只淡入，不位移（MQ-5、MQ-8）。
		el.style.opacity = "0";
		void animate(el, { opacity: [0, 1] }, MINIMAL_FADE).then(() =>
			clearPose(el),
		);
		return;
	}
	const start = flipFrom(from, rectOf(el));
	el.style.transformOrigin = "50% 50%";
	applyStartPose(el, start);
	void animate(
		el,
		{ transform: [poseTransform(start), REST_TRANSFORM] },
		// 先在 AI 角色处停两帧再出发：第一帧可见时就在角色处（MQ-4）。
		{
			...riseTransition(motion.transition, Math.hypot(start.x, start.y)),
			delay: EMERGE_DELAY,
		},
	).then(() => {
		clearPose(el);
		release();
	});
}

/**
 * 同一个元素从它上一个形态升起（docs/ui-design/12 §11，M6：对话从 AI 角色升起）。
 *
 * 每次 `state` 变化后记下元素矩形；变成 `riseWhen` 时，从上一个形态的矩形（例如右下角的
 * AI 角色）FLIP 到新位置，只动合成线程上的 transform。展开期间页面层进入 `wait`。
 * 首次挂载就处于 `riseWhen`（刷新后直接展开）时不播放。
 */
export function useMorphRise(
	ref: RefObject<HTMLElement | null>,
	state: string,
	riseWhen: string,
): void {
	const tier = useMotionTier();
	const last = useRef<{ state: string; rect: OriginRect } | null>(null);
	// 先处理状态切换（用上一次记下的矩形），再记下这一帧的矩形。
	useLayoutEffect(() => {
		const el = ref.current;
		const previous = last.current;
		if (!el || state !== riseWhen || !previous || previous.state === riseWhen)
			return;
		play(el, previous.rect, tier);
	}, [ref, state, riseWhen, tier]);
	// 收起时每次渲染都重新量：AI 角色自己有入场动画，挂载那一刻的位置不是它最终停下的位置。
	useLayoutEffect(() => {
		const el = ref.current;
		if (!el) return;
		if (state !== riseWhen || last.current?.state !== state)
			last.current = { state, rect: rectOf(el) };
	});
	// 用户按下 AI 角色那一刻再量一次：此时的位置最准。
	useEffect(() => {
		const el = ref.current;
		if (!el || state === riseWhen) return;
		const remember = () => {
			last.current = { state, rect: rectOf(el) };
		};
		el.addEventListener("pointerdown", remember, true);
		window.addEventListener("resize", remember);
		return () => {
			el.removeEventListener("pointerdown", remember, true);
			window.removeEventListener("resize", remember);
		};
	}, [ref, state, riseWhen]);
	const open = state === riseWhen;
	useEffect(() => (open ? holdStageWait() : undefined), [open]);
}
