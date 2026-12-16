import type { Transition } from "framer-motion";
import { useMotionTier } from "./useMotionTier";
import { type Verb, verbMotion } from "./verbs";
import { isTravelling } from "./viewTravel";

export type MotionPose = Record<string, number | string>;

export interface VerbHandle {
	enter: Transition;
	exit: Transition;
	/** false 时（减少动效、精简档的大动作）只能用透明度 */
	allowTransform: boolean;
	/** 按档位裁掉 transform：减少动效时只保留透明度 */
	pose(pose: MotionPose): MotionPose;
}

/** 组件里用动词而不是时长：按当前档位给出进退场的弹簧与允许的属性。 */
export function useVerb(verb: Verb): VerbHandle {
	const tier = useMotionTier();
	const enter = verbMotion(verb, tier, "enter");
	const exit = verbMotion(verb, tier, "exit");
	return {
		enter: enter.transition,
		exit: exit.transition,
		allowTransform: enter.allowTransform,
		pose: (pose) => {
			// 换页的视图过渡在编排新页面怎么出现：页面里的“显现”直接就位，不再叠一层自己的进场。
			if (verb === "reveal" && isTravelling()) return {};
			if (enter.allowTransform) return pose;
			return "opacity" in pose ? { opacity: Number(pose.opacity) } : {};
		},
	};
}
