/**
 * 同一块地方换了内容：新内容从引起它的那一侧过来。点右边的标签就从右边来，点上面的按钮就从上面来。
 * 用 `key` 换内容才会播放；首屏直接显示。
 */
import { type ReactNode, useLayoutEffect, useRef } from "react";
import { lastCause } from "./cause";
import { play } from "./play";

export function Reveal({
	children,
	className,
}: {
	children: ReactNode;
	className?: string;
}) {
	const box = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		if (box.current && lastCause()) void play(box.current, "reveal");
	}, []);
	return (
		<div ref={box} className={className}>
			{children}
		</div>
	);
}
