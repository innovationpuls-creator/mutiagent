import type { Transition } from "framer-motion";
import { type SpringToken, springTokens } from "../../styles/motion-tokens";
import type { MotionTier } from "./environment";

/** 设计稿 §7.2 动词表：组件只能用登记过的动词，不能私写时长和曲线。 */
export type Verb =
	| "press"
	| "reveal"
	| "grow"
	| "travel"
	| "rise"
	| "arrive"
	| "turn"
	| "shake"
	| "gaze";

export type Magnitude = 1 | 2 | 3 | 4 | 5;

interface VerbSpec {
	level: Magnitude;
	enter: SpringToken;
	exit: SpringToken;
	usedFor: string;
	notFor: string;
}

export const VERBS: Record<Verb, VerbSpec> = {
	press: {
		level: 1,
		enter: "press",
		exit: "press",
		usedFor: "按钮、选项",
		notFor: "展示元素",
	},
	travel: {
		level: 1,
		enter: "gaze",
		exit: "gaze",
		usedFor: "导航透镜、选中态、进度",
		notFor: "页面切换",
	},
	gaze: {
		level: 1,
		enter: "gaze",
		exit: "gaze",
		usedFor: "AI 视线",
		notFor: "其他元素",
	},
	shake: {
		level: 1,
		enter: "press",
		exit: "leave",
		usedFor: "校验或保存失败",
		notFor: "网络等待",
	},
	reveal: {
		level: 2,
		enter: "settle",
		exit: "leave",
		usedFor: "目录、详情、就地重试",
		notFor: "需要页面等待的事",
	},
	grow: {
		level: 2,
		enter: "grow",
		exit: "leave",
		usedFor: "AI 生成的内容单元",
		notFor: "普通列表加载",
	},
	rise: {
		level: 3,
		enter: "land",
		exit: "return",
		usedFor: "测验、对话、配置",
		notFor: "提示信息",
	},
	arrive: {
		level: 4,
		enter: "land",
		exit: "return",
		usedFor: "AI 结果送达",
		notFor: "普通通知",
	},
	turn: {
		level: 5,
		enter: "turn",
		exit: "leave",
		usedFor: "登录进入萌芽、学完一章进入成森",
		notFor: "其他一切",
	},
};

/**
 * `shake`：校验或保存失败时左右轻摇一次（MQ 4.1：≤300ms，回摆 ≤3 次）。
 * 用关键帧而不是弹簧：它没有“目标位置”，只是在原地表达“没成”。
 */
export const SHAKE_KEYFRAMES = [0, -6, 5, -3, 0];
export const SHAKE_TRANSITION: Transition = { duration: 0.28, ease: "easeOut" };

/** 最少档（减少动效）：只保留 120ms 以内的透明度变化。 */
export const MINIMAL_FADE: Transition = { duration: 0.12, ease: "linear" };
/** 立即到位：状态由别处的动画负责时，framer 这一层不再自己补间。 */
export const INSTANT: Transition = { duration: 0 };

export interface VerbMotion {
	transition: Transition;
	/** 为 false 时组件只能改透明度，不能改 transform */
	allowTransform: boolean;
	level: Magnitude;
}

export function verbMotion(
	verb: Verb,
	tier: MotionTier,
	phase: "enter" | "exit" = "enter",
): VerbMotion {
	const spec = VERBS[verb];
	if (tier === "minimal") {
		const transition =
			verb === "press" || verb === "gaze" || verb === "travel"
				? INSTANT
				: MINIMAL_FADE;
		return { transition, allowTransform: false, level: spec.level };
	}
	if (tier === "lite" && spec.level >= 4) {
		return {
			transition: MINIMAL_FADE,
			allowTransform: false,
			level: spec.level,
		};
	}
	return {
		transition: springTokens[phase === "enter" ? spec.enter : spec.exit],
		allowTransform: true,
		level: spec.level,
	};
}

/** 同时运动元素上限（验收 MQ-7）。 */
export const CONCURRENT_MOTION_LIMIT: Record<MotionTier, number> = {
	full: 12,
	lite: 6,
	minimal: 0,
};
