import "./primitives.css";

export { bringIntoView } from "./bringIntoView";
export { createMotionBudget, motionBudget, type TurnMilestone } from "./budget";
export { ExitGuard } from "./ExitGuard";
export {
	degradeTier,
	getMotionTier,
	type MotionTier,
	reportFrameDuration,
	resetMotionEnvironmentForTest,
	subscribeMotionTier,
} from "./environment";
export { Fold, FoldArrow } from "./Fold";
export { installFold, toggleDetails } from "./foldMotion";
export { Grow } from "./Grow";
export {
	captureOrigin,
	type OriginRect,
	originProps,
	peekElementRect,
	peekOriginElement,
	takeOrigin,
} from "./origin";
export { PageStage, STAGE_WAIT_SCALE } from "./PageStage";
export {
	actionHintVariants,
	breathingGlowClassName,
	whisperTransition,
	whisperVariants,
} from "./presets";
export { Reveal } from "./Reveal";
export {
	type RiseOrigin,
	registeredOrigin,
	Surface,
	triggerOrigin,
	useRiseSurface,
} from "./Surface";
export { holdStageWait, requestTurn, useStageWaiting } from "./stage";
export { Unfold } from "./Unfold";
export { COUNT_UP_MS, useCountUp } from "./useCountUp";
export {
	type CollapseAnimator,
	type MorphRiseOptions,
	useMorphRise,
} from "./useMorphRise";
export { useMotionTier } from "./useMotionTier";
export { useVerb, type VerbHandle } from "./useVerb";
export {
	CONCURRENT_MOTION_LIMIT,
	INSTANT,
	MINIMAL_FADE,
	SHAKE_KEYFRAMES,
	SHAKE_TRANSITION,
	VERBS,
	type Verb,
	type VerbMotion,
	verbMotion,
} from "./verbs";
export {
	installViewTravel,
	isTravelling,
	READY_TIMEOUT_MS,
	targetPathname,
} from "./viewTravel";
