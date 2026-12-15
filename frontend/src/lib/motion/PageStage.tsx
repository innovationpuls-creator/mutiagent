import {
	type AnimationScope,
	type Transition,
	useAnimate,
} from "framer-motion";
import {
	type CSSProperties,
	type ReactNode,
	useEffect,
	useLayoutEffect,
	useRef,
} from "react";
import { motionPresets, springTokens } from "../../styles/motion-tokens";
import { motionBudget } from "./budget";
import type { MotionTier } from "./environment";
import { flipFrom, type OriginRect, takeOrigin } from "./origin";
import {
	applyStartPose,
	clearPose,
	compositorTransition,
	poseTransform,
	REST_TRANSFORM,
} from "./pose";
import { takeTurn, useStageWaiting } from "./stage";
import { useMotionTier } from "./useMotionTier";
import { MINIMAL_FADE, verbMotion } from "./verbs";

type StageVariant = "student" | "admin";

interface PageStageProps {
	/** 换页的依据（通常是 pathname）。变化时新页面进入。 */
	routeKey: string;
	children: ReactNode;
	variant?: StageVariant;
	className?: string;
	style?: CSSProperties;
	/** 新页面挂载后调用（例如把滚动容器滚回顶部）。首屏不调用。 */
	onEnter?: () => void;
	/**
	 * 是否响应 `wait`（表面打开时略缩）。页面层嵌套时只让最内层响应，
	 * 外层设为 false，避免缩两次。
	 */
	reactsToWait?: boolean;
}

/** 表面打开时页面的姿态：略缩，不改布局，不用 filter（遮罩负责变暗）。 */
export const STAGE_WAIT_SCALE = 0.985;
/** 翻页：以左边为轴转入的起始角度与透视距离。 */
export const TURN_FROM_DEG = 24;
const TURN_PERSPECTIVE = 1400;

type Animate = ReturnType<typeof useAnimate>[1];

/**
 * 换页的起点：点了带 `originProps(PAGE_ORIGIN)` 的控件再跳转，新页面从它升起
 * （例如叶茂「章节测验」→ 测验页）。
 */
export const PAGE_ORIGIN = "page";

function playRest(
	el: HTMLElement,
	animate: Animate,
	tier: MotionTier,
	variant: StageVariant,
) {
	if (tier === "minimal") {
		el.style.opacity = "0";
		void animate(el, { opacity: [0, 1] }, MINIMAL_FADE).then(() =>
			clearPose(el),
		);
		return;
	}
	const preset =
		variant === "admin" ? motionPresets.pageAdmin : motionPresets.pageStudent;
	const from = preset.initial as Record<string, number>;
	const to = preset.animate as Record<string, unknown> & {
		transition?: object;
	};
	const { transition } = to;
	const moves = "x" in from || "y" in from || "scale" in from;
	applyStartPose(el, {
		...(moves ? { x: from.x, y: from.y, scale: from.scale } : {}),
		opacity: from.opacity,
	});
	const keyframes = {
		opacity: [from.opacity ?? 1, 1],
		...(moves ? { transform: [poseTransform(from), REST_TRANSFORM] } : {}),
	};
	void animate(
		el,
		keyframes,
		compositorTransition(transition as Transition),
	).then(() => clearPose(el));
}

function playTurn(el: HTMLElement, animate: Animate, tier: MotionTier) {
	const motion = verbMotion("turn", tier);
	if (!motion.allowTransform) {
		el.style.opacity = "0";
		void animate(el, { opacity: [0, 1] }, motion.transition).then(() =>
			clearPose(el),
		);
		return;
	}
	const release = motionBudget.acquireMajor("turn");
	const turned = (deg: number) =>
		`perspective(${TURN_PERSPECTIVE}px) rotateY(${deg}deg)`;
	el.style.transformOrigin = "left center";
	el.style.transform = turned(TURN_FROM_DEG);
	el.style.opacity = "0";
	const controls = animate(
		el,
		{ opacity: [0, 1], transform: [turned(TURN_FROM_DEG), turned(0)] },
		{
			...compositorTransition(motion.transition),
			opacity: { duration: 0.18, ease: "linear" },
		},
	);
	void controls.then(() => {
		clearPose(el);
		release?.();
	});
}

/** 页面可见部分（页面可能比视口高）：升起时对准它的中心。 */
function visiblePart(el: HTMLElement): { rect: OriginRect; originY: number } {
	const r = el.getBoundingClientRect();
	const top = Math.max(r.top, 0);
	const bottom = Math.max(top, Math.min(r.bottom, window.innerHeight));
	return {
		rect: { x: r.left, y: top, width: r.width, height: bottom - top },
		originY: (top + bottom) / 2 - r.top,
	};
}

/** 从起点控件升起；预算不允许时返回 false，交给普通进入。 */
function playRise(
	el: HTMLElement,
	animate: Animate,
	tier: MotionTier,
	from: OriginRect,
): boolean {
	const motion = verbMotion("rise", tier);
	if (!motion.allowTransform) return false;
	const release = motionBudget.acquireMajor("rise");
	if (!release) return false;
	const { rect, originY } = visiblePart(el);
	const start = flipFrom(from, rect);
	el.style.transformOrigin = `50% ${originY}px`;
	applyStartPose(el, { ...start, opacity: 0 });
	const controls = animate(
		el,
		{ transform: [poseTransform(start), REST_TRANSFORM], opacity: [0, 1] },
		{
			...compositorTransition(motion.transition),
			opacity: { duration: 0.12, ease: "linear" },
		},
	);
	void controls.then(() => {
		clearPose(el);
		release();
	});
	return true;
}

function useWaitReaction(
	scope: AnimationScope<HTMLDivElement>,
	animate: Animate,
	tier: MotionTier,
	enabled: boolean,
) {
	const waiting = useStageWaiting();
	// 缩小的是哪一页：换页后新页面有自己的进入动画，等待结束时不能再去动它（会盖掉翻页）。
	const shrunk = useRef<HTMLElement | null>(null);
	useEffect(() => {
		const el = scope.current;
		if (!el || !enabled || tier === "minimal") return;
		if (!waiting && shrunk.current !== el) {
			shrunk.current = null;
			return;
		}
		shrunk.current = waiting ? el : null;
		// 起点写明：不写时 framer 从“none”或进入动画留下的 perspective 矩阵插值，
		// 会先塌到很小再弹回来（整页像重新飞进来一次）。按此刻的实际比例出发，
		// 中途反向也从当前大小接着走。
		const current = el.offsetWidth
			? el.getBoundingClientRect().width / el.offsetWidth
			: 1;
		const controls = animate(
			el,
			{
				transform: [
					`scale(${current})`,
					waiting ? `scale(${STAGE_WAIT_SCALE})` : "scale(1)",
				],
			},
			compositorTransition(waiting ? springTokens.settle : springTokens.leave),
		);
		if (!waiting) void controls.then(() => clearPose(el));
	}, [waiting, enabled, tier, animate, scope]);
}

/**
 * 页面层（docs/ui-design/12 §7.4）：路由内容外层，整页动效的唯一执行者。
 *
 * - 只做进入，不保留旧页面：旧页面在换页的同一次提交里卸载。以前用
 *   `AnimatePresence mode="wait"`，按需加载的页面挂起时会停在中间那一页。
 * - 进入方式在提交后的 layout effect 里决定（翻页 > 从起点升起 > 普通进入），被丢弃的渲染
 *   不会取走待执行的翻页。首屏不做进入动画。
 * - `wait`：有表面打开时最内层的页面层略缩。
 */
export function PageStage({
	routeKey,
	children,
	variant = "student",
	className,
	style,
	onEnter,
	reactsToWait = true,
}: PageStageProps) {
	const tier = useMotionTier();
	const [scope, animate] = useAnimate<HTMLDivElement>();
	const firstKey = useRef(routeKey);
	const latest = useRef({ onEnter, tier, variant });
	latest.current = { onEnter, tier, variant };

	useLayoutEffect(() => {
		if (routeKey === firstKey.current) return;
		const { onEnter: enter, tier: t, variant: v } = latest.current;
		enter?.();
		const el = scope.current;
		if (!el) return;
		if (takeTurn()) {
			playTurn(el, animate, t);
			return;
		}
		const from = takeOrigin(PAGE_ORIGIN);
		if (from && playRise(el, animate, t, from)) return;
		playRest(el, animate, t, v);
	}, [routeKey, animate, scope]);

	useWaitReaction(scope, animate, tier, reactsToWait);

	return (
		<div
			ref={scope}
			key={routeKey}
			className={className}
			style={style}
			data-page-stage={routeKey}
		>
			{children}
		</div>
	);
}
