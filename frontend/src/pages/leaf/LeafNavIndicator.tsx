import { motion } from "framer-motion";
import { useLayoutEffect, useRef, useState } from "react";
import { useVerb } from "../../lib/motion";

interface Box {
	x: number;
	y: number;
	width: number;
	height: number;
}

/** 选中小节在目录里的位置（按目录自己的坐标量，和滚动无关）。 */
function selectedBox(list: HTMLElement): Box | null {
	const card = list.querySelector<HTMLElement>(
		'.leaf-markmap-card[data-status="running"]',
	);
	if (!card || card.offsetParent === null) return null;
	const listRect = list.getBoundingClientRect();
	const rect = card.getBoundingClientRect();
	return {
		x: rect.left - listRect.left,
		y: rect.top - listRect.top,
		width: rect.width,
		height: rect.height,
	};
}

/**
 * 章节导航的选中底块：一块，点别的小节时从上一节滑过去（travel 动词，同顶部导航的高亮块）。
 * 不用 framer 的 layoutId：它挂在布局投影树上，生成时导航每次重渲染都会顺带测量、写样式
 * （PF-6 每帧 DOM 提交超过 1）。这里只在选中的小节或目录尺寸变化时量一次。
 */
export function LeafNavIndicator({
	selectedSectionId,
}: {
	selectedSectionId: string | null;
}) {
	const travel = useVerb("travel").enter;
	const self = useRef<HTMLSpanElement>(null);
	const [box, setBox] = useState<Box | null>(null);
	useLayoutEffect(() => {
		// 依赖里的选中小节只用来触发重新测量
		void selectedSectionId;
		const list = self.current?.parentElement;
		if (!list) return;
		const measure = () => setBox(selectedBox(list));
		measure();
		const observer =
			typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
		observer?.observe(list);
		return () => observer?.disconnect();
	}, [selectedSectionId]);
	return (
		<motion.span
			ref={self}
			aria-hidden="true"
			className="leaf-markmap-current"
			initial={false}
			animate={box ? { x: box.x, y: box.y } : undefined}
			transition={travel}
			style={
				box
					? { width: box.width, height: box.height }
					: { visibility: "hidden" }
			}
		/>
	);
}
