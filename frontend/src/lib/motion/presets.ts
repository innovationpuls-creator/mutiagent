import type { Transition, Variants } from "framer-motion";
import { motionTokens } from "../../styles/motion-tokens";

export const whisperTransition: Transition = motionTokens.fast;

export const whisperVariants: Variants = {
	initial: { opacity: 0 },
	animate: { opacity: 1, transition: motionTokens.fast },
	exit: { opacity: 0, transition: motionTokens.instant },
};

/** 呼吸光晕：颜色来自 --shadow-glow-active，只做透明度动画，见 global.css 的 .breathing-glow */
export const breathingGlowClassName = "breathing-glow";

export const actionHintVariants: Variants = {
	rest: {
		opacity: 0,
		x: -8,
		transition: motionTokens.instant,
	},
	hover: {
		opacity: 1,
		x: 0,
		transition: motionTokens.fast,
	},
};
