import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { useMotionTier } from "./useMotionTier";
import { verbMotion } from "./verbs";

interface GrowProps {
	children: ReactNode;
	className?: string;
	/** 进入时从多小开始；只用于 transform，减少动效时忽略。 */
	from?: number;
}

/**
 * 动词 `grow`：AI 生成的内容在原位长出来（docs/ui-design/12 §7.2）。
 * 只动 transform 与 opacity；放在 AnimatePresence 里时退场比进场快。
 */
export function Grow({ children, className, from = 0.96 }: GrowProps) {
	const tier = useMotionTier();
	const enter = verbMotion("grow", tier, "enter");
	const exit = verbMotion("grow", tier, "exit");
	const hidden = enter.allowTransform
		? { opacity: 0, scale: from, y: 6 }
		: { opacity: 0 };
	return (
		<motion.div
			className={className}
			style={{ transformOrigin: "top center" }}
			initial={hidden}
			animate={{ opacity: 1, scale: 1, y: 0, transition: enter.transition }}
			exit={{ ...hidden, transition: exit.transition }}
		>
			{children}
		</motion.div>
	);
}
