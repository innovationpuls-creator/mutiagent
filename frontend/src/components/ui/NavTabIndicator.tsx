import { animate, motion, useMotionValue } from "framer-motion";
import { useLayoutEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { INSTANT } from "../../lib/motion";
import { motionTokens } from "../../styles/motion-tokens";

interface Box {
	x: number;
	y: number;
	width: number;
	height: number;
}

/** 当前路径属于哪个标签：/leaf/某课 也算“叶茂”。 */
function activeBox(bar: HTMLElement, pathname: string): Box | null {
	const tab = [
		...bar.querySelectorAll<HTMLAnchorElement>("a[data-nav-tab]"),
	].find((a) => {
		const path = a.getAttribute("href") ?? "";
		return pathname === path || pathname.startsWith(`${path}/`);
	});
	if (!tab) return null;
	return {
		x: tab.offsetLeft,
		y: tab.offsetTop,
		width: tab.offsetWidth,
		height: tab.offsetHeight,
	};
}

/**
 * 导航标签的高亮块：一块，跟着当前标签在标签栏里横向滑动。只有横向位置做动画；
 * 高度、上下位置跟着标签栏即时变化（导航滚动后收紧时不会慢半拍）。
 *
 * 位置按标签栏自己的坐标（offsetLeft）量，和页面滚动无关。以前用 framer 的 layoutId，
 * 它按页面坐标量，导航吸顶、换页时页面滚回顶部，高亮块会从“滚动前的位置”斜着飞回来。
 */
export function NavTabIndicator({
	className,
	animated,
}: {
	className: string;
	animated: boolean;
}) {
	const { pathname } = useLocation();
	const [box, setBox] = useState<Box | null>(null);
	// 按自己的父元素（标签栏）量：父元素的 ref 要等子组件的 layout effect 之后才挂上。
	const self = useRef<HTMLSpanElement>(null);
	// 横向位置自己管：第一次量到直接落位（整页刷新时不从最左边滑过来，也不会卡在第一个标签上），
	// 之后换标签才滑动。framer 的 animate 从“没有值”变成有值时不会播第一段，块会停在 x=0。
	const x = useMotionValue(0);
	const placed = useRef(false);
	useLayoutEffect(() => {
		const bar = self.current?.parentElement;
		if (!bar) return;
		const measure = () => {
			const next = activeBox(bar, pathname);
			setBox(next);
			if (!next) return;
			if (!placed.current) {
				placed.current = true;
				x.set(next.x);
				return;
			}
			animate(x, next.x, animated ? motionTokens.routeStudent : INSTANT);
		};
		measure();
		const observer =
			typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
		observer?.observe(bar);
		return () => observer?.disconnect();
	}, [pathname, animated, x]);
	return (
		<motion.span
			ref={self}
			aria-hidden="true"
			data-nav-indicator=""
			className={className}
			style={
				box
					? { x, top: box.y, width: box.width, height: box.height }
					: { x, visibility: "hidden" }
			}
		/>
	);
}
