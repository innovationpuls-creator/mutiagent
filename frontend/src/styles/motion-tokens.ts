import type { Transition, Variants } from "framer-motion";

/**
 * Framer Motion 唯一动效数据源（derived from docs/ui-design/07-motion-physics.md）
 *
 * 速度分级原则：
 * - instant (0.12s): 按压、开关、瞬时退场
 * - routeAdmin (0.16s): 管理端纯净淡入切页
 * - fast (0.18s): 浮层遮罩、小型控件状态反馈
 * - routeStudent (0.24s): 学生端轻位移路由切换（退出走 instant，不阻塞访问）
 * - lazy (0.42s): 悬浮、抽屉滑入、共享滑块
 * - editorial (0.76s): 首屏叙事浮现、阶段编排
 */

export const EASING = {
	editorial: [0.25, 1, 0.5, 1] as const,
	lazy: [0.33, 1, 0.68, 1] as const,
	flip: [0.64, 0, 0.35, 1] as const,
};

export const DURATION_INSTANT = 0.12;
export const DURATION_ROUTE_ADMIN = 0.16;
export const DURATION_FAST = 0.18;
export const DURATION_ROUTE_STUDENT = 0.24;
export const DURATION_LAZY = 0.42;
export const DURATION_EDITORIAL = 0.76;
export const DURATION_ROUTE = 0.98;
export const DURATION_FLIP = 1.2;

export const motionTokens = {
	/** 即时反馈 — 按钮按压、错误轻震、快速退场 */
	instant: {
		duration: DURATION_INSTANT,
		ease: EASING.lazy,
	} satisfies Transition,
	/** 轻快反馈 — 遮罩淡入、微状态切换、消息浮现 */
	fast: {
		duration: DURATION_FAST,
		ease: EASING.editorial,
	} satisfies Transition,
	/** 管理端切页 — 纯净淡入 */
	routeAdmin: {
		duration: DURATION_ROUTE_ADMIN,
		ease: EASING.editorial,
	} satisfies Transition,
	/** 学生端切页 — 轻柔位移动效，退出用 instant 不阻塞操作 */
	routeStudent: {
		duration: DURATION_ROUTE_STUDENT,
		ease: EASING.editorial,
	} satisfies Transition,
	/** 慵懒悬浮 — hover、focus、滑块与抽屉滑入 */
	lazy: {
		duration: DURATION_LAZY,
		ease: EASING.lazy,
	} satisfies Transition,
	/** 纸面浮现 — 内容入场、列表出现 */
	editorial: {
		duration: DURATION_EDITORIAL,
		ease: EASING.editorial,
	} satisfies Transition,
	/** 厚纸翻页 — 大型转场与共享元素过渡 */
	route: {
		duration: DURATION_ROUTE,
		ease: EASING.flip,
	} satisfies Transition,
	/** 翻页节奏 — 长序列节奏控制 */
	flip: {
		duration: DURATION_FLIP,
		ease: EASING.flip,
	} satisfies Transition,
} as const;

export const motionPresets = {
	fadeBackdrop: {
		initial: { opacity: 0 },
		animate: { opacity: 1, transition: motionTokens.fast },
		exit: { opacity: 0, transition: motionTokens.instant },
	} satisfies Variants,
	overlayPanel: {
		initial: { opacity: 0, y: 12, scale: 0.985 },
		animate: {
			opacity: 1,
			y: 0,
			scale: 1,
			transition: motionTokens.routeStudent,
		},
		exit: { opacity: 0, y: 8, scale: 0.985, transition: motionTokens.instant },
	} satisfies Variants,
	drawerSlide: {
		initial: { x: "100%" },
		animate: { x: 0, transition: motionTokens.lazy },
		exit: { x: "100%", transition: motionTokens.fast },
	} satisfies Variants,
	pageStudent: {
		initial: { opacity: 0, y: 10 },
		animate: { opacity: 1, y: 0, transition: motionTokens.routeStudent },
		exit: { opacity: 0, y: -6, transition: motionTokens.instant },
	} satisfies Variants,
	pageAdmin: {
		initial: { opacity: 0 },
		animate: { opacity: 1, transition: motionTokens.routeAdmin },
		exit: { opacity: 0, transition: motionTokens.instant },
	} satisfies Variants,
	editorialContainer: {
		initial: {},
		animate: {
			transition: {
				staggerChildren: 0.05,
			},
		},
	} satisfies Variants,
	editorialItem: {
		initial: { opacity: 0, y: 10 },
		animate: { opacity: 1, y: 0, transition: motionTokens.routeStudent },
	} satisfies Variants,
	fieldErrorShake: {
		x: [0, -4, 4, -2, 0] as number[],
		transition: motionTokens.fast,
	},
};

/** 计算有限上限的轻量列表交错延迟，避免长列表拖慢可交互时机 */
export function getStaggerDelay(
	index: number,
	step = 0.045,
	cap = 0.24,
): number {
	return Math.min(Math.max(0, index) * step, cap);
}
