/** 动画播到一半，系统打开了“减少动态效果”：正在动的立刻到位，浪直接收掉。循环动画由样式停下。 */
import { MotionGlobalConfig } from "framer-motion";
import { finishWave } from "./wave";

export function stopWhenReduced() {
	const query = window.matchMedia?.("(prefers-reduced-motion: reduce)");
	const apply = () => {
		// framer-motion 之后开始的位移直接到终点；关掉设置后恢复。
		MotionGlobalConfig.skipAnimations = query.matches;
		if (!query.matches) return;
		finishWave();
		for (const a of document.getAnimations())
			if (Number.isFinite(Number(a.effect?.getComputedTiming().endTime)))
				a.finish();
	};
	query?.addEventListener?.("change", apply);
}
