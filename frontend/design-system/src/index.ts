/**
 * OneTree 设计系统的组件包入口。组件从产品代码（套上 product.patch 之后）导出；
 * 独立页面缺的几样在本文件夹里补，动效仍走同一套动词和弹簧。
 */
import {
	AnimatePresence,
	animate,
	cubicBezier,
	LayoutGroup,
	motion,
	useMotionValue,
	useTransform,
} from "framer-motion";
import {
	ArrowLeft,
	ArrowRight,
	Check,
	ChevronDown,
	ChevronLeft,
	ChevronRight,
	Plus,
	Search,
	X,
} from "lucide-react";
import { getMotionTier } from "../../src/lib/motion";
import { stopWhenReduced } from "./still";

export { CoverArt, coverSeed } from "../../src/components/brand/CoverArt";
export { courseMarkOf } from "../../src/components/brand/courseMark";
export { Mascot } from "../../src/components/brand/Mascot";
export { Button } from "../../src/components/ui/Button";
export { ConfirmDialog } from "../../src/components/ui/ConfirmDialog";
export { Dialog } from "../../src/components/ui/Dialog";
export { Drawer } from "../../src/components/ui/Drawer";
export { FeedbackState } from "../../src/components/ui/FeedbackState";
export { ProgressRing } from "../../src/components/ui/ProgressRing";
export { SlideToSubmit } from "../../src/components/ui/SlideToSubmit";
export { StatFigures } from "../../src/components/ui/StatFigures";
export { StatusBadge } from "../../src/components/ui/StatusBadge";
export { Tabs } from "../../src/components/ui/Tabs";
export {
	SelectField,
	TextAreaField,
	TextField,
} from "../../src/components/ui/TextField";
export {
	isActive as aiIsActive,
	transition as aiNextPhase,
} from "../../src/lib/ai-action/machine";
export {
	ExitGuard,
	Fold,
	FoldArrow,
	Grow,
	getMotionTier,
	installFold,
	originProps,
	PageStage,
	SHAKE_KEYFRAMES,
	SHAKE_TRANSITION,
	subscribeMotionTier,
	Unfold,
	useCountUp,
	useMotionTier,
	useVerb,
	VERBS,
	verbMotion,
} from "../../src/lib/motion";
export { compositorTransition } from "../../src/lib/motion/pose";
export {
	getStaggerDelay,
	motionPresets,
	motionTokens,
	springTokens,
} from "../../src/styles/motion-tokens";
export { lastCause } from "./cause";
export { type GrowStep, GrowSteps } from "./GrowSteps";
export {
	deck,
	easeHeight,
	flipList,
	leaveAll,
	moveAlong,
	revealOnView,
	swapText,
	turnPage,
} from "./kit";
export { Menu } from "./Menu";
export { openDialog } from "./openDialog";
export { play, stagger } from "./play";
export { Reveal } from "./Reveal";
export {
	deliver,
	leanTo,
	nudge,
	sendTo,
	takeBack,
	writeText,
} from "./relay";
export { Surface } from "./Surface";
export { wavePage } from "./wave";

/** 线性图标。需要别的图标时，从同一套图标 lucide 里取。 */
export const icons = {
	ArrowLeft,
	ArrowRight,
	Check,
	ChevronDown,
	ChevronLeft,
	ChevronRight,
	Plus,
	Search,
	X,
};

/** 需要直接写 framer-motion 时用这一份，不要再引一个版本。 */
export const framer = {
	AnimatePresence,
	LayoutGroup,
	animate,
	cubicBezier,
	motion,
	useMotionValue,
	useTransform,
};

// 一加载就写好 <html data-motion-tier>，样式和脚本从第一帧起用同一个档位。
getMotionTier();
stopWhenReduced();
