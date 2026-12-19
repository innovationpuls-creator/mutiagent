import { useLayoutEffect, useRef, useState } from "react";

interface Point {
	x: number;
	y: number;
}

/** 量出每个关卡圆心（相对路径这一段），关卡有 translateX，所以按 getBoundingClientRect 量。 */
function measure(list: HTMLElement): { points: Point[]; w: number; h: number } {
	const box = list.getBoundingClientRect();
	const points = [...list.querySelectorAll<HTMLElement>(".trail-puck")].map(
		(puck) => {
			const r = puck.getBoundingClientRect();
			return {
				x: r.left - box.left + r.width / 2,
				y: r.top - box.top + r.height / 2,
			};
		},
	);
	return { points, w: box.width, h: box.height };
}

/** 相邻两点之间用竖直方向的三次曲线连起来：像一条蜿蜒的小路，不是折线。 */
function curve(points: Point[]): string {
	return points
		.map((p, i) => {
			if (i === 0) return `M ${p.x} ${p.y}`;
			const prev = points[i - 1];
			const dy = (p.y - prev.y) / 2;
			return `C ${prev.x} ${prev.y + dy} ${p.x} ${p.y - dy} ${p.x} ${p.y}`;
		})
		.join(" ");
}

/**
 * 关卡之间的小路（借鉴 Duolingo 路径）：底下一条虚线是整段路，走过的部分盖一条实线。
 * 只在布局变化（尺寸、关卡长出来的动画结束）时量一次，不跟着每帧算。
 */
export function TrailLine({
	walked,
	layoutKey,
}: {
	/** 走过的关卡数：实线画到第 walked 个关卡（从 1 数）。 */
	walked: number;
	/** 关卡列表变化时重新量。 */
	layoutKey: string;
}) {
	const self = useRef<SVGSVGElement>(null);
	const [shape, setShape] = useState<ReturnType<typeof measure> | null>(null);
	useLayoutEffect(() => {
		void layoutKey;
		const list = self.current?.parentElement;
		if (!list) return;
		const update = () => setShape(measure(list));
		update();
		const observer =
			typeof ResizeObserver === "function" ? new ResizeObserver(update) : null;
		observer?.observe(list);
		list.addEventListener("animationend", update);
		return () => {
			observer?.disconnect();
			list.removeEventListener("animationend", update);
		};
	}, [layoutKey]);
	const points = shape?.points ?? [];
	const done = points.slice(0, Math.max(0, walked));
	return (
		<svg
			ref={self}
			className="trail-line"
			width={shape?.w ?? 0}
			height={shape?.h ?? 0}
			aria-hidden="true"
		>
			{points.length > 1 ? (
				<path className="trail-line-road" d={curve(points)} />
			) : null}
			{done.length > 1 ? (
				<path className="trail-line-walked" d={curve(done)} />
			) : null}
		</svg>
	);
}
