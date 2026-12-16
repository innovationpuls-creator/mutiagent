import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { useMotionTier } from "./useMotionTier";
import { verbMotion } from "./verbs";

type Corner = "top left" | "top right" | "bottom left" | "bottom right";

interface UnfoldProps {
	children: ReactNode;
	className?: string;
	/** 触发它的按钮在哪个角：从那个角展开，收起时缩回那里。 */
	from?: Corner;
	id?: string;
	role?: string;
	"aria-label"?: string;
}

/**
 * 弹出层（菜单、小面板）从触发它的按钮那个角展开：96% → 原大、向下（或向上）4px 落位、淡入；
 * 放在 AnimatePresence 里收起时沿原路缩回，比展开快。减少动效时只淡入淡出。
 */
export function Unfold({
	children,
	className,
	from = "top right",
	...rest
}: UnfoldProps) {
	const tier = useMotionTier();
	const enter = verbMotion("grow", tier, "enter");
	const exit = verbMotion("grow", tier, "exit");
	const lift = from.startsWith("top") ? -4 : 4;
	const hidden = enter.allowTransform
		? { opacity: 0, scale: 0.96, y: lift }
		: { opacity: 0 };
	return (
		<motion.div
			{...rest}
			className={className}
			style={{ transformOrigin: from }}
			initial={hidden}
			animate={{ opacity: 1, scale: 1, y: 0, transition: enter.transition }}
			exit={{ ...hidden, transition: exit.transition }}
		>
			{children}
		</motion.div>
	);
}
