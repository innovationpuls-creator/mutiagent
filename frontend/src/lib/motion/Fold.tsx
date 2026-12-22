import { ChevronDown } from "lucide-react";
import {
	type ReactNode,
	type RefObject,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { suspendInteraction } from "./exitInteraction";
import { foldAway, unfold } from "./foldMotion";

interface FoldProps {
	open: boolean;
	children: ReactNode;
	className?: string;
	id?: string;
	/** 展开收起的按钮：收起时焦点若在内容里，就还给它。 */
	triggerRef?: RefObject<HTMLElement>;
}

/**
 * 条件渲染的展开收起：内容放在里面，由 `open` 决定。收起后内容从文档里移除。
 * 首次挂载不播放。折叠块（按钮加内容）要有自己的一层父元素，它的邻居负责让位。
 */
export function Fold({ open, children, className, id, triggerRef }: FoldProps) {
	const ref = useRef<HTMLDivElement>(null);
	const [present, setPresent] = useState(open);
	const shown = useRef(open);
	const restore = useRef<ReturnType<typeof suspendInteraction> | null>(null);
	if (open && !present) setPresent(true);
	useLayoutEffect(() => {
		const box = ref.current;
		if (!box || shown.current === open) return;
		shown.current = open;
		const target = { box, anchor: box };
		if (open) {
			restore.current?.();
			restore.current = null;
			unfold(target);
		} else {
			restore.current = suspendInteraction(box, triggerRef?.current ?? null);
			foldAway(target, () => {
				restore.current = null;
				setPresent(false);
			});
		}
	}, [open, triggerRef]);
	if (!present) return null;
	return (
		<div ref={ref} id={id} className={className} data-fold="">
			{children}
		</div>
	);
}

/** 展开收起按钮里的小箭头：一个图标转过去，不换图标。展开朝下，收起朝右。 */
export function FoldArrow({
	open,
	className,
	size,
}: {
	open: boolean;
	className?: string;
	size?: number;
}) {
	return (
		<ChevronDown
			className={["fold-arrow", className].filter(Boolean).join(" ")}
			data-open={open}
			size={size}
			aria-hidden="true"
		/>
	);
}
