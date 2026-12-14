import {
	AnimatePresence,
	type Transition,
	useAnimate,
	usePresence,
} from "framer-motion";
import {
	type CSSProperties,
	type ReactNode,
	useLayoutEffect,
	useRef,
} from "react";
import { createPortal } from "react-dom";
import { motionBudget } from "./budget";
import type { MotionTier } from "./environment";
import {
	flipFrom,
	type OriginRect,
	peekElementRect,
	rectOf,
	takeOrigin,
} from "./origin";
import {
	applyStartPose,
	compositorTransition,
	EMERGE_DELAY,
	poseTransform,
	REST_TRANSFORM,
	riseTransition,
} from "./pose";
import { holdStageWait } from "./stage";
import { useMotionTier } from "./useMotionTier";
import { verbMotion } from "./verbs";

/** 遮罩的最终透明度由样式里的背景色决定；这里只把整层从 0 淡到 1。 */
interface SurfaceProps {
	open: boolean;
	/** 起点控件的 id（`originProps(id)` 登记的那个）。 */
	origin: string;
	/** 对话框的可读名称。 */
	label: string;
	children: ReactNode;
	/** 遮罩层（全屏、居中排布）的类名。 */
	scrimClassName?: string;
	/** 表面本身的类名。 */
	className?: string;
	style?: CSSProperties;
	/** 点遮罩空白处（不是表面本身）时调用，通常就是关闭。 */
	onDismiss?: () => void;
}

/**
 * 动词 `rise`（设计稿 §7.2、§11.1）：表面从起点控件升起，在原位落定；
 * 关闭时飞回起点控件当前的位置。中途反向从当前位置和速度继续。
 *
 * - 渲染到 document.body：页面层在 wait 时有 transform，fixed 定位不能放在它里面。
 * - 打开期间页面层进入 wait（略缩），遮罩只改透明度，不用 filter。
 * - 占用“同一时刻一个主运动”的预算；预算被占时退化为淡入。
 * - 焦点与键盘由调用方的对话框逻辑负责，这里只负责运动。
 */
export function Surface(props: SurfaceProps) {
	if (typeof document === "undefined") return null;
	return createPortal(
		<AnimatePresence>
			{props.open ? <SurfaceBody key="surface" {...props} /> : null}
		</AnimatePresence>,
		document.body,
	);
}

type Animate = ReturnType<typeof useAnimate>[1];

interface RiseParts {
	scrim: HTMLDivElement;
	panel: HTMLDivElement;
	animate: Animate;
	origin: string;
	tier: MotionTier;
}

/** 遮罩淡入：≤120ms，减少动效档也一样（MQ-8）。 */
const SCRIM_FADE = { duration: 0.12, ease: "linear" } as const;
const PANEL_FADE = { duration: 0.12, ease: "linear" } as const;

/** 打开：从起点出发落到原位。返回本次占用的主运动预算的释放函数。 */
function riseIn(
	{ scrim, panel, animate, origin, tier }: RiseParts,
	rest: OriginRect,
) {
	const enter = verbMotion("rise", tier, "enter");
	const major = enter.allowTransform ? motionBudget.acquireMajor("rise") : null;
	scrim.style.opacity = "0";
	animate(scrim, { opacity: [0, 1] }, SCRIM_FADE);
	// 起点控件还在页面上就用它现在的位置（提交后滑块已到终点）；
	// 不在了（跨页面）才用点击时记下的矩形。两者都取走，避免过期的矩形留到下次。
	const captured = takeOrigin(origin);
	const from = peekElementRect(origin) ?? captured;
	if (!major || !from) {
		applyStartPose(panel, { opacity: 0 });
		animate(
			panel,
			{ opacity: [0, 1] },
			verbMotion("rise", "minimal").transition,
		);
		return major;
	}
	const start = flipFrom(from, rest);
	applyStartPose(panel, { ...start, opacity: 0 });
	animate(
		panel,
		{ transform: [poseTransform(start), REST_TRANSFORM], opacity: [0, 1] },
		// 先在起点处显出来（约两帧）再出发：第一帧可见时就在起点（MQ-4）。
		{
			...riseTransition(enter.transition, Math.hypot(start.x, start.y)),
			delay: EMERGE_DELAY,
			opacity: PANEL_FADE,
		},
	);
	return major;
}

/** 落回起点后再溶解的时间（秒）：最后一帧可见时已在起点（MQ-4），退场总长仍 ≤260ms。 */
const DISSOLVE_AFTER = 0.02;

/** 退场淡出放在飞行的最后一段，落到起点后 DISSOLVE_AFTER 秒完成。 */
function tailFade(transition: Transition) {
	const total =
		"duration" in transition && typeof transition.duration === "number"
			? transition.duration
			: PANEL_FADE.duration;
	return {
		...PANEL_FADE,
		delay: Math.max(0, total + DISSOLVE_AFTER - PANEL_FADE.duration),
	};
}

/** 关闭：飞回起点控件当前的位置（找不到就原地淡出）。 */
function riseOut(
	{ scrim, panel, animate, origin, tier }: RiseParts,
	rest: OriginRect,
) {
	const exit = verbMotion("rise", tier, "exit");
	const to = exit.allowTransform ? peekElementRect(origin) : null;
	const panelDone = to
		? animate(
				panel,
				// 不给起始值：从当前（可能正在升起的半途）姿态直接反向。
				{ transform: poseTransform(flipFrom(to, rest)), opacity: 0 },
				// 飞行的最后一段才淡出：看得见它回到了起点（MQ-4 关闭的最后一帧）。
				{
					...compositorTransition(exit.transition),
					opacity: tailFade(exit.transition),
				},
			)
		: animate(panel, { opacity: 0 }, verbMotion("rise", "minimal").transition);
	// 遮罩是表面的父层：也放到最后一段淡出，否则表面跟着它提前看不见。
	const scrimDone = animate(
		scrim,
		{ opacity: 0 },
		to ? tailFade(exit.transition) : PANEL_FADE,
	);
	return Promise.all([panelDone, scrimDone]);
}

function useRise(origin: string) {
	const tier = useMotionTier();
	const [scope, animate] = useAnimate<HTMLDivElement>();
	const panelRef = useRef<HTMLDivElement>(null);
	const [isPresent, safeToRemove] = usePresence();
	/** 表面落定后的矩形（不含 transform）；中途关闭也按它计算回程。 */
	const restRect = useRef<OriginRect | null>(null);
	const parts = (): RiseParts | null =>
		scope.current && panelRef.current
			? { scrim: scope.current, panel: panelRef.current, animate, origin, tier }
			: null;
	const partsRef = useRef(parts);
	partsRef.current = parts;

	// 打开：在首帧绘制前把表面放到起点，再落到原位；打开期间页面层 wait。
	useLayoutEffect(() => {
		const release = holdStageWait();
		const p = partsRef.current();
		if (!p) return release;
		restRect.current = rectOf(p.panel);
		const major = riseIn(p, restRect.current);
		return () => {
			release();
			major?.();
		};
	}, []);

	useLayoutEffect(() => {
		if (isPresent) return;
		const p = partsRef.current();
		if (!p) {
			safeToRemove?.();
			return;
		}
		void riseOut(p, restRect.current ?? rectOf(p.panel)).then(() =>
			safeToRemove?.(),
		);
	}, [isPresent, safeToRemove]);

	return { scope, panelRef };
}

function SurfaceBody({
	origin,
	label,
	children,
	scrimClassName,
	className,
	style,
	onDismiss,
}: SurfaceProps) {
	const { scope, panelRef } = useRise(origin);
	return (
		// 键盘关闭（Esc）由调用方的对话框逻辑负责；这里只补上点遮罩关闭。
		// biome-ignore lint/a11y/useKeyWithClickEvents: Esc 由 useDialogAccessibility 处理
		<div
			ref={scope}
			className={scrimClassName}
			role="dialog"
			aria-modal="true"
			aria-label={label}
			data-surface-origin={origin}
			onClick={
				onDismiss
					? (event) => {
							if (event.target === event.currentTarget) onDismiss();
						}
					: undefined
			}
		>
			<div ref={panelRef} className={className} style={style}>
				{children}
			</div>
		</div>
	);
}
