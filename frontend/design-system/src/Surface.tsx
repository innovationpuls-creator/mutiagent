/**
 * 从控件长出来的表面。动效用产品的 Surface；这里补上每次都要重写的部分：
 * 遮罩和表面的样式、标题、关闭按钮、焦点移入和归还、Tab 循环、Esc 和点遮罩关闭。
 */
import { X } from "lucide-react";
import { type ReactNode, useId, useRef } from "react";
import { useDialogAccessibility } from "../../src/components/ui/useDialogAccessibility";
import { Surface as MotionSurface } from "../../src/lib/motion";
import { peekOriginElement } from "../../src/lib/motion/origin";

export interface SurfaceProps {
	open: boolean;
	/** 起点控件上 `originProps(编号)` 用的同一个编号。 */
	origin: string;
	title: string;
	onClose: () => void;
	/** 正在提交时设为 true：关闭按钮禁用，Esc 和点遮罩不关闭。 */
	busy?: boolean;
	size?: "compact" | "default" | "wide";
	footer?: ReactNode;
	children: ReactNode;
}

export function Surface({
	open,
	origin,
	title,
	onClose,
	busy = false,
	size = "default",
	footer,
	children,
}: SurfaceProps) {
	const titleRef = useRef<HTMLHeadingElement>(null);
	const id = useId();
	const close = () => {
		if (!busy) onClose();
	};
	useDialogAccessibility({
		isOpen: open,
		onClose: close,
		initialFocusRef: titleRef,
		returnFocus: () => peekOriginElement(origin),
	});
	return (
		<MotionSurface
			open={open}
			origin={origin}
			label={title}
			scrimClassName="ui-dialog-backdrop"
			className={`ui-dialog ot-surface ${size === "default" ? "" : `ui-dialog--${size}`}`}
			onDismiss={close}
		>
			<header className="ui-dialog-header">
				<h2 id={id} ref={titleRef} tabIndex={-1} className="ui-dialog-title">
					{title}
				</h2>
				<button
					type="button"
					className="ui-close-btn"
					onClick={close}
					disabled={busy}
					aria-label="关闭"
				>
					<X size={18} aria-hidden="true" />
				</button>
			</header>
			<div className="ui-dialog-body">{children}</div>
			{footer ? <footer className="ui-dialog-footer">{footer}</footer> : null}
		</MotionSurface>
	);
}
