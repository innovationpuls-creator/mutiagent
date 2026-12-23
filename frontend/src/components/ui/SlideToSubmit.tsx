import {
	animate,
	type MotionValue,
	motion,
	useMotionValue,
	useTransform,
} from "framer-motion";
import { ChevronsRight, LoaderCircle } from "lucide-react";
import {
	type PointerEvent,
	type RefObject,
	useEffect,
	useId,
	useRef,
} from "react";
import {
	originProps,
	SHAKE_KEYFRAMES,
	SHAKE_TRANSITION,
	useVerb,
} from "../../lib/motion";
import { springTokens } from "../../styles/motion-tokens";
import "./slide-to-submit.css";

/** 拖过轨道的这个比例松手即提交（设计稿 §11.1）。 */
export const SLIDE_COMMIT_RATIO = 0.8;
/** 指针移动小于这个距离视为点按，不是拖动。 */
const TAP_SLOP_PX = 4;

interface SlideToSubmitProps {
	/** 读屏名称，也是滑块的动作，例如“提交测验”。 */
	label: string;
	/** 起点 id：结果表面从这里升起，关闭后焦点回到这里。 */
	origin: string;
	onSubmit(): void;
	disabled?: boolean;
	/** 不可提交的原因，显示在轨道上。 */
	disabledText?: string;
	/** 提交中：滑块停在终点，轨道显示当前步骤。 */
	busy?: boolean;
	busyText?: string;
	/** 每次变化表示一次失败：滑块回到起点并轻摇一次。 */
	failureKey?: number;
	/** 放在什么面上：纸面（默认）或深墨面（凹槽轨道、可提交时珊瑚旋钮）。 */
	tone?: "paper" | "ink";
}

interface Drag {
	pointerId: number;
	startX: number;
	moved: number;
}

function travelOf(track: HTMLElement | null, thumb: HTMLElement | null) {
	if (!track || !thumb) return 0;
	const inset = thumb.offsetLeft;
	return Math.max(0, track.clientWidth - thumb.offsetWidth - inset * 2);
}

function useSlide(
	x: MotionValue<number>,
	refs: {
		track: RefObject<HTMLDivElement>;
		thumb: RefObject<HTMLButtonElement>;
	},
	commit: () => void,
) {
	const press = useVerb("press");
	const drag = useRef<Drag | null>(null);
	const travel = useRef(0);
	const settleBack = () =>
		press.allowTransform ? animate(x, 0, press.enter) : x.set(0);

	const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
		if (event.button !== 0) return;
		travel.current = travelOf(refs.track.current, refs.thumb.current);
		drag.current = {
			pointerId: event.pointerId,
			startX: event.clientX,
			moved: 0,
		};
		event.currentTarget.setPointerCapture?.(event.pointerId);
	};
	const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
		const d = drag.current;
		if (!d || d.pointerId !== event.pointerId) return;
		const dx = event.clientX - d.startX;
		d.moved = Math.max(d.moved, Math.abs(dx));
		x.set(Math.min(travel.current, Math.max(0, dx)));
	};
	const onPointerUp = (event: PointerEvent<HTMLButtonElement>) => {
		const d = drag.current;
		drag.current = null;
		if (!d || d.pointerId !== event.pointerId || d.moved < TAP_SLOP_PX) return;
		if (travel.current > 0 && x.get() >= travel.current * SLIDE_COMMIT_RATIO)
			commit();
		else settleBack();
	};
	/** 点按（不是拖动、也不是键盘）：轻推一下提示“要滑”，不提交。 */
	const nudge = () => {
		const t = travelOf(refs.track.current, refs.thumb.current);
		if (!press.allowTransform || t === 0) return;
		void animate(x, Math.min(t * 0.18, 28), press.enter).then(settleBack);
	};
	return {
		onPointerDown,
		onPointerMove,
		onPointerUp,
		onPointerCancel: onPointerUp,
		nudge,
		travel,
	};
}

/**
 * 滑动提交（设计稿 §11.1）：拖过 80% 松手提交，不到就弹回；
 * 键盘和读屏用户按 Enter / 空格（click 的 detail 为 0）直接提交。
 * 只动 transform：滑块平移、填充条横向缩放。
 */
export function SlideToSubmit({
	label,
	origin,
	onSubmit,
	disabled = false,
	disabledText,
	busy = false,
	busyText,
	failureKey = 0,
	tone = "paper",
}: SlideToSubmitProps) {
	const hintId = useId();
	const track = useRef<HTMLDivElement>(null);
	const thumb = useRef<HTMLButtonElement>(null);
	const x = useMotionValue(0);
	const settle = useVerb("travel");
	const commit = () => {
		const t = travelOf(track.current, thumb.current);
		if (settle.allowTransform) void animate(x, t, settle.enter);
		else x.set(t);
		onSubmit();
	};
	const slide = useSlide(x, { track, thumb }, commit);
	const fill = useTransform(x, (v) =>
		slide.travel.current ? v / slide.travel.current : 0,
	);
	useParkAndShake({
		x,
		track,
		thumb,
		busy,
		failureKey,
		allowTransform: settle.allowTransform,
	});

	const inactive = disabled || busy;
	const text = busy
		? (busyText ?? "正在提交…")
		: disabled
			? disabledText
			: "向右滑动提交";
	return (
		<div
			ref={track}
			className="slide-submit"
			data-state={busy ? "busy" : disabled ? "disabled" : "idle"}
			data-tone={tone}
		>
			<motion.span
				className="slide-submit-fill"
				style={{ scaleX: fill }}
				aria-hidden="true"
			/>
			<span className="slide-submit-text" aria-live="polite">
				{text}
			</span>
			<motion.button
				ref={thumb}
				type="button"
				className="slide-submit-thumb"
				style={{ x }}
				aria-label={label}
				aria-describedby={hintId}
				aria-busy={busy || undefined}
				disabled={inactive}
				{...originProps(origin)}
				onPointerDown={slide.onPointerDown}
				onPointerMove={slide.onPointerMove}
				onPointerUp={slide.onPointerUp}
				onPointerCancel={slide.onPointerCancel}
				onClick={(event) => {
					if (event.detail === 0) commit();
					else if (x.get() === 0) slide.nudge();
				}}
			>
				{busy ? (
					<LoaderCircle aria-hidden="true" className="slide-submit-spin" />
				) : (
					<ChevronsRight aria-hidden="true" />
				)}
			</motion.button>
			<span id={hintId} className="sr-only">
				把滑块拖到右端提交，或按回车键提交
			</span>
		</div>
	);
}

function useParkAndShake({
	x,
	track,
	thumb,
	busy,
	failureKey,
	allowTransform,
}: {
	x: MotionValue<number>;
	track: RefObject<HTMLDivElement>;
	thumb: RefObject<HTMLButtonElement>;
	busy: boolean;
	failureKey: number;
	allowTransform: boolean;
}) {
	// 提交中：滑块停在终点（例如刷新后恢复待确认的提交）；结束后回到起点。
	const wasBusy = useRef(busy);
	useEffect(() => {
		const ended = wasBusy.current && !busy;
		wasBusy.current = busy;
		// 刚滑到底时弹簧还在收尾，不打断。
		if (busy && !x.isAnimating())
			x.jump(travelOf(track.current, thumb.current));
		if (!ended) return;
		if (allowTransform) void animate(x, 0, springTokens.leave);
		else x.jump(0);
	}, [busy, x, track, thumb, allowTransform]);
	// 失败：回到起点并轻摇一次（减少动效时只回位、不摇）。
	const seen = useRef(failureKey);
	useEffect(() => {
		if (failureKey === seen.current) return;
		seen.current = failureKey;
		x.jump(0); // jump 会先停下仍在冲向终点的弹簧

		if (allowTransform && track.current)
			void animate(track.current, { x: SHAKE_KEYFRAMES }, SHAKE_TRANSITION);
	}, [failureKey, allowTransform, x, track]);
}
