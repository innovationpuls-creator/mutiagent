import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { useVerb } from "./useVerb";

/**
 * 动词 `reveal`：同一块地方换了内容（选了另一门课、另一节）时，新内容从下方 8px 淡入落位。
 * 用 `key` 换内容才会重新播放；换页的视图过渡进行中直接就位（useVerb）。
 */
export function Reveal({
	children,
	className,
}: {
	children: ReactNode;
	className?: string;
}) {
	const reveal = useVerb("reveal");
	return (
		<motion.div
			className={className}
			initial={reveal.pose({ opacity: 0, y: 8 })}
			animate={{ opacity: 1, y: 0, transition: reveal.enter }}
		>
			{children}
		</motion.div>
	);
}
