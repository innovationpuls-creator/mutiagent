import {
	AnimatePresence,
	animate,
	useIsPresent,
	usePresence,
} from "framer-motion";
import {
	type CSSProperties,
	type ReactNode,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";
import { motionBudget } from "./budget";
import {
	letPointerThrough,
	type MorphParts,
	type MorphRun,
	morphClose,
	morphOpen,
	morphResume,
	showSource,
	snapshotMorph,
	supportsMorph,
} from "./containerMorph";
import type { MotionTier } from "./environment";
import { suspendInteraction } from "./exitInteraction";
import {
	type OriginRect,
	peekOriginElement,
	rectOf,
	settledRectOf,
	takeOrigin,
} from "./origin";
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
 * 动词 `rise`（设计稿 §7.2、§11.1）：起点控件自己长成表面（容器变形，见 containerMorph），
 * 关闭时缩回起点控件此刻的位置并变回它。中途关闭从当前姿态接着缩回。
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

/** 减少动效、预算被占或找不到起点时：表面和遮罩只淡入淡出，不位移（MQ-5、MQ-8）。 */
const FADE = { duration: 0.12, ease: "linear" } as const;

/** 表面从哪个控件长出来、关闭时缩回哪个控件。 */
export interface RiseOrigin {
	/** 起点控件此刻在页面上的元素（不在了返回 null）。 */
	source: () => HTMLElement | null;
	/** 起点控件已不在页面上时（跨页面打开），点击那一刻记下的矩形。 */
	captured: () => OriginRect | null;
}

/** 用 `originProps(id)` 登记的起点控件。 */
export const registeredOrigin = (id: string): RiseOrigin => ({
	source: () => peekOriginElement(id),
	captured: () => takeOrigin(id),
});

/**
 * 打开时拿着焦点的控件（通常就是刚点的那个按钮）。表面里的元素、页面主体不算。
 * 必须在表面挂载、焦点移进表面之前调用。
 */
export function triggerOrigin(): RiseOrigin {
	const active =
		typeof document !== "undefined" ? document.activeElement : null;
	const el =
		active instanceof HTMLElement && active !== document.body ? active : null;
	return {
		source: () => (el?.isConnected ? el : null),
		captured: () => null,
	};
}

interface RiseParts {
	scrim: HTMLElement;
	backdrop: HTMLElement;
	panel: HTMLElement;
	origin: RiseOrigin;
	tier: MotionTier;
}

const contentOf = (panel: HTMLElement) =>
	Array.from(panel.children).filter(
		(el): el is HTMLElement => el instanceof HTMLElement,
	);

/**
 * 遮罩颜色写在调用方的 scrimClassName 上。把它挪到单独的背景层：容器本身保持不透明，
 * 表面第一帧就能以完整的不透明度出现在起点上（容器淡入会让表面头几帧看不见）。
 */
function liftBackdrop(scrim: HTMLElement, backdrop: HTMLElement) {
	const style = getComputedStyle(scrim);
	backdrop.style.background = style.backgroundColor;
	backdrop.style.backgroundImage = style.backgroundImage;
	// 毛玻璃也一起挪：它要跟着遮罩一起由浅到深，不能一打开就整屏糊掉。
	backdrop.style.backdropFilter = style.backdropFilter;
	backdrop.style.setProperty(
		"-webkit-backdrop-filter",
		style.getPropertyValue("-webkit-backdrop-filter"),
	);
	scrim.style.background = "transparent";
	scrim.style.backdropFilter = "none";
	scrim.style.setProperty("-webkit-backdrop-filter", "none");
}

function fadeIn({ backdrop, panel }: RiseParts) {
	panel.style.opacity = "0";
	backdrop.style.opacity = "0";
	void animate(backdrop, { opacity: [0, 1] }, FADE);
	void animate(panel, { opacity: [0, 1] }, FADE).then(() => {
		panel.style.opacity = "";
	});
}

/** 打开：起点控件长成表面。返回本次占用的主运动预算的释放函数和正在进行的变形。 */
function riseIn(p: RiseParts, rest: OriginRect) {
	const enter = verbMotion("rise", p.tier, "enter");
	// 起点控件还在页面上就用它现在的位置；不在了（跨页面）才用点击时记下的矩形。
	const captured = p.origin.captured();
	const source = p.origin.source();
	const from = (source && rectOf(source)) ?? captured;
	const major =
		enter.allowTransform && from && supportsMorph()
			? motionBudget.acquireMajor("rise")
			: null;
	if (!major || !from) {
		fadeIn(p);
		return { release: major, run: null };
	}
	const run = morphOpen(
		{
			shell: p.panel,
			content: contentOf(p.panel),
			source,
			ghostHost: p.scrim,
			backdrop: p.backdrop,
		},
		from,
		rest,
	);
	let released = false;
	const release = () => {
		if (released) return;
		released = true;
		major();
	};
	void run.finished.then(release);
	return { release, run };
}

const morphPartsOf = (p: RiseParts): MorphParts => ({
	shell: p.panel,
	content: contentOf(p.panel),
	source: p.origin.source(),
	ghostHost: p.scrim,
	backdrop: p.backdrop,
});

/** 关到一半又打开：从此刻的样子长回去；不能变形时直接就位。 */
function riseBack(
	p: RiseParts,
	rest: OriginRect,
	running: MorphRun | null,
): MorphRun | null {
	const parts = morphPartsOf(p);
	const now = snapshotMorph(parts);
	running?.stop();
	if (verbMotion("rise", p.tier).allowTransform && supportsMorph())
		return morphResume(parts, rest, now);
	fadeIn(p);
	return null;
}

/** 关闭：缩回起点控件的位置，最后一帧它重新出现；找不到起点就原地淡出。 */
function riseOut(
	p: RiseParts,
	rest: OriginRect,
	running: MorphRun | null,
): MorphRun {
	const parts = morphPartsOf(p);
	// 先记下此刻的样子，再停掉打开的动画：停掉会让元素跳回起始样式。
	const now = snapshotMorph(parts);
	running?.stop();
	const exit = verbMotion("rise", p.tier, "exit");
	const { source } = parts;
	if (!exit.allowTransform || !source || !supportsMorph()) {
		if (source) showSource(source);
		const fades = [
			animate(p.panel, { opacity: [now.shellOpacity, 0] }, FADE),
			animate(p.backdrop, { opacity: [now.backdropOpacity, 0] }, FADE),
		];
		return {
			finished: Promise.all(fades).then(() => undefined),
			stop: () => {
				for (const fade of fades) fade.stop();
			},
		};
	}
	return morphClose(parts, rest, settledRectOf(source), now);
}

/** 打开表面并返回卸下时的清理。 */
function openSurface(
	p: RiseParts | null,
	restRect: { current: OriginRect | null },
	running: { current: MorphRun | null },
) {
	if (!p) return;
	liftBackdrop(p.scrim, p.backdrop);
	// 量落定矩形之前清掉上一次（StrictMode 重挂载）留下的姿态。
	p.panel.style.transform = "";
	restRect.current = rectOf(p.panel);
	const opened = riseIn(p, restRect.current);
	running.current = opened.run;
	return () => {
		// 卸下（含开发环境 StrictMode 的“挂载—卸载—再挂载”）时停掉变形、交还预算，
		// 不把副本留在屏幕上，也不把起点控件留在隐藏状态。
		opened.run?.stop();
		opened.release?.();
		p.panel.style.transform = "";
		p.panel.style.opacity = "";
		if (running.current === opened.run) running.current = null;
		const source = p.origin.source();
		if (source) showSource(source);
	};
}

type Ref<T> = { current: T };

/** 关闭：缩回起点控件，播完才卸下；关到一半又打开就从此刻的样子长回去。 */
function useClosing(
	partsRef: Ref<() => RiseParts | null>,
	restRect: Ref<OriginRect | null>,
	running: Ref<MorphRun | null>,
) {
	const [isPresent, safeToRemove] = usePresence();
	/** 正在关闭时：打断它、长回去的办法。 */
	const closing = useRef<((p: RiseParts) => MorphRun | null) | null>(null);
	useLayoutEffect(() => {
		const p = partsRef.current();
		if (isPresent) {
			// 关到一半又点开（起点控件此时已经点得到）：从此刻的样子长回去。
			const leaving = closing.current;
			closing.current = null;
			if (leaving && p) running.current = leaving(p);
			return;
		}
		if (!p) {
			safeToRemove?.();
			return;
		}
		if (closing.current) return;
		const rest = restRect.current ?? rectOf(p.panel);
		const restoreInteraction = suspendInteraction(p.scrim, p.origin.source());
		const restorePointer = letPointerThrough(p.scrim);
		const run = riseOut(p, rest, running.current);
		running.current = run;
		const comeBack = (now: RiseParts) => {
			restorePointer();
			restoreInteraction();
			return riseBack(now, rest, run);
		};
		closing.current = comeBack;
		void run.finished.then(() => {
			if (closing.current === comeBack) safeToRemove?.();
		});
	}, [isPresent, safeToRemove, partsRef, restRect, running]);
}

/**
 * 表面的容器变形（打开长成、关闭缩回）。三个 ref 分别挂在：全屏容器（遮罩所在层）、
 * 容器内一个铺满的空层（遮罩色会挪到这里）、表面本身。须在 AnimatePresence 的直接子组件里用。
 */
export function useRiseSurface<
	S extends HTMLElement = HTMLDivElement,
	P extends HTMLElement = HTMLDivElement,
>(origin: RiseOrigin) {
	const tier = useMotionTier();
	const scope = useRef<S>(null);
	const backdropRef = useRef<HTMLDivElement>(null);
	const panelRef = useRef<P>(null);
	const isPresent = useIsPresent();
	/** 表面落定后的矩形（不含 transform）；中途关闭也按它计算回程。 */
	const restRect = useRef<OriginRect | null>(null);
	const running = useRef<MorphRun | null>(null);
	const parts = (): RiseParts | null =>
		scope.current && backdropRef.current && panelRef.current
			? {
					scrim: scope.current,
					backdrop: backdropRef.current,
					panel: panelRef.current,
					origin,
					tier,
				}
			: null;
	const partsRef = useRef(parts);
	partsRef.current = parts;

	// 打开：在首帧绘制前把表面放到起点控件上，再长到原位。
	useLayoutEffect(() => openSurface(partsRef.current(), restRect, running), []);
	// 打开期间页面层 wait；关闭一开始就放开，页面和表面一起回到原样。
	useLayoutEffect(() => (isPresent ? holdStageWait() : undefined), [isPresent]);

	useClosing(partsRef, restRect, running);

	return { scope, backdropRef, panelRef };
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
	// 起点只在挂载时解析一次：id 不变，关闭时仍从同一个控件找。
	const [rise] = useState(() => registeredOrigin(origin));
	const { scope, backdropRef, panelRef } = useRiseSurface(rise);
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
			{/* 遮罩色从容器挪到这一层（见 liftBackdrop），跟着变形进度变暗。 */}
			<div
				ref={backdropRef}
				data-surface-backdrop=""
				aria-hidden="true"
				style={{ position: "absolute", inset: 0, zIndex: -1 }}
			/>
			<div ref={panelRef} className={className} style={style}>
				{children}
			</div>
		</div>
	);
}
