import type { Transition, Variants } from "framer-motion";

/**
 * Framer Motion 唯一动效数据源（derived from docs/ui-design/07-motion-physics.md）
 *
 * 速度分级原则：
 * - instant (0.12s): 按压、开关、瞬时退场
 * - routeAdmin (0.16s): 管理端纯净淡入切页
 * - fast (0.18s): 悬停、选中、浮层遮罩、小型控件状态反馈
 * - routeStudent (0.24s): 学生端换标签、导航高亮块（全程可点）
 * - lazy (0.42s): 抽屉滑入等低频展示，不用于日常控件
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
	/** 低频展示 — 抽屉滑入；日常控件的悬停、选中用 fast，按压用 instant */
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

/**
 * 进出课程、测验（lib/motion/viewTravel）：从按下的控件长出、缩回同一处。
 * 日常操作的上限是 320ms；`fade` 是新页面不透明度上升的那一段进度。来处的照片淡掉时
 * 新页面已经开始出现（见 viewTravel.css），中间不留空白的一帧。
 */
export const travelMotion = {
	grow: { duration: 0.3, ease: [0.4, 0, 0.2, 1] as const },
	shrink: { duration: 0.28, ease: [0.4, 0, 0.2, 1] as const },
	fade: {
		grow: [0.26, 0.52] as [number, number],
		shrink: [0.3, 0.58] as [number, number],
		near: [0, 0.4] as [number, number],
	},
	/** 没有照片接应时旧页面当帧就没了：新页面从这个不透明度起步，不闪一下空白。 */
	nearFrom: 0.35,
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

/**
 * 弹簧令牌（docs/ui-design/12-动效与AI动作框架.md §7.1）。
 *
 * 弹簧保留速度，任何时候换目标都从当前位置和速度继续，所以动画可以中途反向而不跳。
 * 默认临界阻尼（bounce 0）不过冲；只有物理接触类（按压、落地、生长）允许一次轻微回弹。
 * 参数以验收标准 MQ 4.1 的落定时间和过冲上限为准，调整时须附逐帧测量结果。
 */
export const springTokens = {
	/** 默认：位置、选中态、局部展开 */
	settle: { type: "spring", visualDuration: 0.22, bounce: 0 },
	/** 表面落地：测验升起、结果送达 */
	land: { type: "spring", visualDuration: 0.3, bounce: 0.06 },
	/** 按压与回弹 */
	press: { type: "spring", visualDuration: 0.1, bounce: 0.06 },
	/** AI 视线、导航透镜 */
	gaze: { type: "spring", visualDuration: 0.18, bounce: 0 },
	/** 退场：比进入快，不回弹 */
	leave: { type: "spring", visualDuration: 0.12, bounce: 0 },
	/** 内容原地生长、新叶 */
	grow: { type: "spring", visualDuration: 0.34, bounce: 0.06 },
	/** 翻页：只给里程碑；大动作要稳，临界阻尼不过冲 */
	turn: { type: "spring", visualDuration: 0.55, bounce: 0 },
	/**
	 * 表面飞回起点（rise / arrive 的退场）。唯一的补间：退场 ≤260ms 又要逐帧位移 ≤40px（MQ-2），
	 * 弹簧把速度集中在开头，350px 的回程峰值约 90px/帧；这条曲线中段平、到达时减速：400px、240ms 时
	 * 峰值 37px/帧，最后一帧只走 5px，落回起点前一帧离起点很近（MQ-4）。原曲线 (0.3, 0.1, 0.7, 0.9)
	 * 到达时仍有约 14px/帧，M6 回归时“关闭最后一帧距起点”5 次里 1 次超过 8px。
	 * 时长不超过进场（land，320px 落定 402ms）的 60%。
	 */
	return: { type: "tween", duration: 0.24, ease: [0.2, 0.2, 0.7, 1] },
} as const satisfies Record<string, Transition>;

export type SpringToken = keyof typeof springTokens;

/** 管理端培养方案图：连线描出、进行中连线上的流动脉冲（环境循环，只在 full 档）。 */
export const graphMotion = {
	draw: { duration: 0.8, ease: "easeOut" },
	pulse: {
		duration: 3,
		repeat: Number.POSITIVE_INFINITY,
		ease: "linear",
	},
} as const satisfies Record<string, Transition>;
