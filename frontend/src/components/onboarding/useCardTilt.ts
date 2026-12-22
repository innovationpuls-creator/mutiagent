import { useMotionValue, useSpring, useTransform } from "framer-motion";
import { type RefObject, useCallback, useEffect } from "react";

const SPRING = { stiffness: 150, damping: 20 };
const clampHalf = (value: number) => Math.max(-0.5, Math.min(0.5, value));

/** 收起状态的 AI 角色朝指针方向微微倾斜。 */
export function useCardTilt(cardRef: RefObject<HTMLElement>, enabled: boolean) {
	const x = useMotionValue(0);
	const y = useMotionValue(0);
	const springX = useSpring(x, SPRING);
	const springY = useSpring(y, SPRING);
	const rotateX = useTransform(springY, [-0.5, 0.5], ["15deg", "-15deg"]);
	const rotateY = useTransform(springX, [-0.5, 0.5], ["-15deg", "15deg"]);
	const reset = useCallback(() => {
		x.set(0);
		y.set(0);
	}, [x, y]);

	useEffect(() => {
		if (!enabled) return;
		const onMove = (event: MouseEvent) => {
			if (!cardRef.current) return;
			const rect = cardRef.current.getBoundingClientRect();
			const centerX = rect.left + rect.width / 2;
			const centerY = rect.top + rect.height / 2;
			x.set(clampHalf((event.clientX - centerX) / window.innerWidth));
			y.set(clampHalf((event.clientY - centerY) / window.innerHeight));
		};
		window.addEventListener("mousemove", onMove);
		document.addEventListener("mouseleave", reset);
		return () => {
			window.removeEventListener("mousemove", onMove);
			document.removeEventListener("mouseleave", reset);
		};
	}, [enabled, cardRef, reset, x, y]);

	return { rotateX, rotateY, reset };
}
