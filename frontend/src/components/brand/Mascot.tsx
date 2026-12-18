import { motion, useMotionValue, useSpring } from "framer-motion";
import { type RefObject, useEffect, useRef } from "react";
import { useMotionTier } from "../../lib/motion";
import { HappyFace } from "../onboarding/AiEyes";
import "../../styles/mascot.css";

/**
 * follow：看着指针（或 lookAt 给的点）；cover：两只小爪子升上来捂住眼睛（输密码时）；
 * happy：笑眯眼；worried：眼睛垂下、微微歪着（出错时）。
 */
export type MascotMode = "follow" | "cover" | "happy" | "worried";

export interface LookPoint {
	x: number;
	y: number;
}

interface MascotProps {
	mode?: MascotMode;
	size?: "lg" | "md";
	/** 指定时看向这个视口坐标（例如正在输入的光标）；不指定时看指针。 */
	lookAt?: LookPoint | null;
	className?: string;
}

/** 视线最远偏离身体宽度的 9%：看得出在看哪里，又不翻白眼。 */
const GAZE_RATIO = 0.09;

function gazeTo(body: HTMLElement, point: LookPoint) {
	const box = body.getBoundingClientRect();
	const dx = point.x - (box.left + box.width / 2);
	const dy = point.y - (box.top + box.height / 2);
	const length = Math.hypot(dx, dy) || 1;
	const reach = Math.min(1, length / 320) * box.width * GAZE_RATIO;
	return { x: (dx / length) * reach, y: (dy / length) * reach };
}

/** 视线：跟着指针或指定的点，弹簧跟随。只在 full 档动，其余档位直视前方。 */
function useGaze(
	body: RefObject<HTMLElement>,
	lookAt: LookPoint | null | undefined,
	live: boolean,
) {
	const x = useMotionValue(0);
	const y = useMotionValue(0);
	useEffect(() => {
		const el = body.current;
		if (!live || !el) return;
		const look = (point: LookPoint) => {
			const offset = gazeTo(el, point);
			x.set(offset.x);
			y.set(offset.y);
		};
		if (lookAt) {
			look(lookAt);
			return;
		}
		const onMove = (event: PointerEvent) =>
			look({ x: event.clientX, y: event.clientY });
		window.addEventListener("pointermove", onMove, { passive: true });
		return () => window.removeEventListener("pointermove", onMove);
	}, [body, lookAt, live, x, y]);
	const spring = { stiffness: 220, damping: 22, mass: 0.6 };
	return { x: useSpring(x, spring), y: useSpring(y, spring) };
}

/**
 * one-tree 的 AI 角色：产品里右下角那只会看人的“眼睛”，在首页和登录页放大成主角。
 * 一块暖色磨砂玻璃，两只竖着的圆角眼睛，会眨眼、跟着人看、输密码时捂眼。
 * 纯装饰（aria-hidden）；动作只用 transform 与 opacity，减少动效时只保留表情、不眨眼不转眼。
 */
export function Mascot({
	mode = "follow",
	size = "lg",
	lookAt,
	className,
}: MascotProps) {
	const body = useRef<HTMLSpanElement>(null);
	const live = useMotionTier() === "full";
	const gaze = useGaze(body, lookAt, live && mode === "follow");
	return (
		<div
			className={`lp-mascot lp-mascot--${size}${className ? ` ${className}` : ""}`}
			data-mode={mode}
			aria-hidden="true"
		>
			<span className="lp-mascot-glow" />
			<span className="lp-mascot-body" ref={body}>
				{mode === "happy" ? (
					<span className="lp-mascot-happy">
						<HappyFace />
					</span>
				) : (
					<motion.span
						className="lp-mascot-eyes"
						style={mode === "follow" ? gaze : undefined}
					>
						<span className="lp-mascot-eye lp-mascot-eye--l">
							<i />
						</span>
						<span className="lp-mascot-eye lp-mascot-eye--r">
							<i />
						</span>
					</motion.span>
				)}
				<span className="lp-mascot-paw lp-mascot-paw--l" />
				<span className="lp-mascot-paw lp-mascot-paw--r" />
			</span>
		</div>
	);
}
