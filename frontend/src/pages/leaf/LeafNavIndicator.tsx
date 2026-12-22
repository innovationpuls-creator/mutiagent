import { motion } from "framer-motion";
import { useLayoutEffect, useRef, useState } from "react";
import { useVerb } from "../../lib/motion";

interface Box {
	x: number;
	y: number;
	width: number;
	height: number;
}

/**
 * 选中小节在目录里的位置：沿 offsetParent 一路加到目录为止。按布局位置量，不受 transform 影响——
 * 导航打开时各行还在做进场动画，按屏幕位置量会量到动画中途的位置，之后又没有尺寸变化来纠正。
 */
function selectedBox(list: HTMLElement): Box | null {
	const card = list.querySelector<HTMLElement>(
		'.leaf-markmap-card[data-status="running"]',
	);
	// 所在的章节正在收起：底块跟着内容一起走，不留在原处盖住下一章。
	if (!card || card.offsetParent === null || card.closest("[data-folding]"))
		return null;
	let x = 0;
	let y = 0;
	let node: HTMLElement | null = card;
	while (node && node !== list) {
		x += node.offsetLeft;
		y += node.offsetTop;
		node = node.offsetParent as HTMLElement | null;
	}
	if (node !== list) return null;
	return { x, y, width: card.offsetWidth, height: card.offsetHeight };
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
	// 第一次量到位置后才挂上底块：挂上时就在那一行（initial={false}），之后换小节才滑动。
	// 若先挂一个没有位置的底块再补位置，framer 不会把这第一个位置应用上，底块会停在目录顶上。
	return (
		<>
			<span
				ref={self}
				className="leaf-markmap-current-anchor"
				aria-hidden="true"
			/>
			{box ? (
				<motion.span
					aria-hidden="true"
					className="leaf-markmap-current"
					initial={false}
					animate={{ x: box.x, y: box.y }}
					transition={travel}
					style={{ width: box.width, height: box.height }}
				/>
			) : null}
		</>
	);
}
