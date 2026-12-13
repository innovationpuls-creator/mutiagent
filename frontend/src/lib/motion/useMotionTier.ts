import { useSyncExternalStore } from "react";
import {
	getMotionTier,
	type MotionTier,
	subscribeMotionTier,
} from "./environment";

export function useMotionTier(): MotionTier {
	return useSyncExternalStore(subscribeMotionTier, getMotionTier, () => "full");
}
