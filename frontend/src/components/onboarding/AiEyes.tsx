import { motion } from "framer-motion";
import { useLayoutEffect, useRef, useState } from "react";
import styled from "styled-components";
import { useMotionTier, verbMotion } from "../../lib/motion";
import {
	gazeOffset,
	type Mood,
	measureAnchor,
	usePresence,
} from "../../lib/presence";

/** 视线最多偏离 6px：看得出在看哪里，又不至于“翻白眼”。 */
const GAZE_RADIUS_PX = 6;

/** 每种情绪对眼睛的形变，只用 transform（MQ-1）。 */
const MOOD_EYE: Record<Mood, { scaleY: number; rotate: number }> = {
	idle: { scaleY: 1, rotate: 0 },
	listening: { scaleY: 1.08, rotate: 0 },
	working: { scaleY: 0.78, rotate: 0 },
	worried: { scaleY: 0.7, rotate: 9 },
	happy: { scaleY: 1, rotate: 0 },
};

interface Props {
	layoutId?: string;
	/** 指定时覆盖在场层的情绪（例如悬停时的笑脸）。 */
	isHappy?: boolean;
	/** 悬停时替换显示的那张脸，不跟随在场层。 */
	hoverFace?: boolean;
}

/** 笑脸（两道弯弯的眼睛）。首页与登录页的 AI 角色也用它。 */
export function HappyFace() {
	const path =
		"M8.28386 16.2843C8.9917 15.7665 9.8765 14.731 12 14.731C14.1235 14.731 15.0083 15.7665 15.7161 16.2843C17.8397 17.8376 18.7542 16.4845 18.9014 15.7665C19.4323 13.1777 17.6627 11.1066 17.3088 10.5888C16.3844 9.23666 14.1235 8 12 8C9.87648 8 7.61556 9.23666 6.69122 10.5888C6.33728 11.1066 4.56771 13.1777 5.09858 15.7665C5.24582 16.4845 6.16034 17.8376 8.28386 16.2843Z";
	return (
		<>
			<svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
				<path fill="currentColor" d={path} />
			</svg>
			<svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
				<path fill="currentColor" d={path} />
			</svg>
		</>
	);
}

/** 视线：测量自身与锚点的位置，算出朝向锚点的偏移。 */
function useGaze(gaze: string | null) {
	const ref = useRef<HTMLSpanElement>(null);
	const [offset, setOffset] = useState({ x: 0, y: 0 });
	useLayoutEffect(() => {
		const self = ref.current?.getBoundingClientRect() ?? null;
		const target = gaze ? measureAnchor(gaze) : null;
		setOffset(self ? gazeOffset(self, target, GAZE_RADIUS_PX) : { x: 0, y: 0 });
	}, [gaze]);
	return { ref, offset };
}

function OpenEyes({ mood, gaze }: { mood: Mood; gaze: string | null }) {
	const tier = useMotionTier();
	const { transition, allowTransform } = verbMotion("gaze", tier);
	const { ref, offset } = useGaze(gaze);
	const shape = allowTransform ? MOOD_EYE[mood] : MOOD_EYE.idle;
	const look = allowTransform ? offset : { x: 0, y: 0 };
	return (
		<motion.span
			ref={ref}
			className="eyes-gaze"
			initial={false}
			animate={look}
			transition={transition}
		>
			{[-1, 1].map((side) => (
				<motion.span
					key={side}
					className="eye-shape"
					initial={false}
					animate={{ scaleY: shape.scaleY, rotate: shape.rotate * side }}
					transition={transition}
				>
					<span className="eye" />
				</motion.span>
			))}
		</motion.span>
	);
}

export function AiEyes({ layoutId, isHappy, hoverFace = false }: Props) {
	const presence = usePresence();
	const mood: Mood =
		isHappy === undefined ? presence.mood : isHappy ? "happy" : "idle";
	const happy = mood === "happy";
	return (
		<EyesWrapper
			as={motion.div}
			layoutId={layoutId}
			className={happy ? "eyes happy" : "eyes"}
			data-mood={mood}
			data-hover-face={hoverFace ? "" : undefined}
		>
			{happy ? (
				<HappyFace />
			) : (
				<OpenEyes mood={mood} gaze={hoverFace ? null : presence.gaze} />
			)}
		</EyesWrapper>
	);
}

const EyesWrapper = styled.div`
  /* 眼睛按所在玻璃块的边长等比（与首页、登录页的 AI 角色同一比例）：
   * 眼宽 0.15、眼高 0.3、间距 0.2 个边长。--eyes-m 由外壳给，默认右下角 80px 的那块。 */
  --m: var(--eyes-m, var(--space-80));
  display: flex;
  align-items: center;
  justify-content: center;
  height: calc(var(--m) * 0.5);

  &.happy { gap: 0; svg { width: calc(var(--m) * 0.42); color: var(--color-text-primary); } }

  & .eyes-gaze {
    display: flex;
    align-items: center;
    gap: calc(var(--m) * 0.2);
  }

  & .eye-shape { display: block; }

  & .eye {
    display: block;
    width: calc(var(--m) * 0.15);
    height: calc(var(--m) * 0.3);
    background-color: var(--color-text-primary);
    border-radius: calc(var(--m) * 0.075);
    transform-origin: center;
    animation: ai-eyes-blink 10s infinite linear;
  }

  @keyframes ai-eyes-blink {
    46% { transform: scaleY(1); }
    48% { transform: scaleY(0.38); }
    50% { transform: scaleY(1); }
    96% { transform: scaleY(1); }
    98% { transform: scaleY(0.38); }
    100% { transform: scaleY(1); }
  }

  @media (prefers-reduced-motion: reduce) {
    & .eye { animation: none; }
  }
`;
