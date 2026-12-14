import { motion } from "framer-motion";
import {
	type CSSProperties,
	type ReactNode,
	useLayoutEffect,
	useRef,
} from "react";
import { motionPresets } from "../../styles/motion-tokens";
import { useMotionTier } from "./useMotionTier";
import { MINIMAL_FADE } from "./verbs";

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
}

const ENTER = {
	student: motionPresets.pageStudent,
	admin: motionPresets.pageAdmin,
} as const;

/**
 * 页面层（docs/ui-design/12 §7.4）：路由内容外层，整页动效的唯一执行者。
 *
 * 只做进入，不保留旧页面：旧页面在换页的同一次提交里卸载。
 * 以前用 `AnimatePresence mode="wait"` 等旧页面退场，退场本身是瞬时的，
 * 却带来一个真问题：按需加载的页面还在挂起时再次跳转，AnimatePresence
 * 在被丢弃的渲染里记下的子元素不会回滚，界面停在中间那一页（地址已经是新页）。
 * `turn` 与 `wait` 在 M5 接入。
 */
export function PageStage({
	routeKey,
	children,
	variant = "student",
	className,
	style,
	onEnter,
}: PageStageProps) {
	const tier = useMotionTier();
	const preset = ENTER[variant];
	const firstKey = useRef(routeKey);
	const enterRef = useRef(onEnter);
	enterRef.current = onEnter;

	useLayoutEffect(() => {
		if (routeKey !== firstKey.current) enterRef.current?.();
	}, [routeKey]);

	const minimal = tier === "minimal";
	return (
		<motion.div
			key={routeKey}
			className={className}
			style={style}
			// 首屏不做进入动画（与以前 AnimatePresence initial={false} 一致）：
			// 整页加载时内容直接就位，只有换页才进入。
			initial={
				routeKey === firstKey.current
					? false
					: minimal
						? { opacity: 0 }
						: preset.initial
			}
			animate={
				minimal ? { opacity: 1, transition: MINIMAL_FADE } : preset.animate
			}
		>
			{children}
		</motion.div>
	);
}
