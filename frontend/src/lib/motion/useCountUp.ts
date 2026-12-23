import { animate } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { getMotionTier } from "./environment";

/** 数字跑到目标值的时长：够看清在涨，又不让人等。 */
export const COUNT_UP_MS = 720;

/**
 * 统计数字第一次出现时从 0 数到当前值，之后变化时从旧值数到新值（减速停下）。
 * 只改文字，不动布局；减少动效时直接显示目标值。返回当前应显示的整数。
 */
export function useCountUp(value: number): number {
	const [shown, setShown] = useState(() =>
		getMotionTier() === "minimal" ? value : 0,
	);
	const from = useRef(shown);
	useEffect(() => {
		if (getMotionTier() === "minimal") {
			from.current = value;
			setShown(value);
			return;
		}
		const run = animate(from.current, value, {
			duration: COUNT_UP_MS / 1000,
			ease: [0.2, 0, 0, 1],
			onUpdate: (v) => {
				from.current = v;
				setShown(Math.round(v));
			},
		});
		return () => run.stop();
	}, [value]);
	return shown;
}
