import { AnimatePresence } from "framer-motion";
import { X } from "lucide-react";
import { type ReactNode, type RefObject, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { triggerOrigin, useRiseSurface } from "../../lib/motion";
import { useDialogAccessibility } from "./useDialogAccessibility";

export interface DialogProps {
	isOpen: boolean;
	onClose: () => void;
	title?: ReactNode;
	ariaLabel?: string;
	size?: "compact" | "default" | "wide";
	surface?: "light" | "dark";
	closeOnBackdrop?: boolean;
	showCloseButton?: boolean;
	initialFocusRef?: RefObject<HTMLElement>;
	footer?: ReactNode;
	className?: string;
	backdropClassName?: string;
	children: ReactNode;
}

export function Dialog({
	isOpen,
	onClose,
	title,
	ariaLabel,
	size = "default",
	surface = "light",
	closeOnBackdrop = true,
	showCloseButton = true,
	initialFocusRef,
	footer,
	className,
	backdropClassName,
	children,
}: DialogProps) {
	const titleId = useId();
	const defaultTitleRef = useRef<HTMLHeadingElement>(null);
	useDialogAccessibility({
		isOpen,
		onClose,
		initialFocusRef: initialFocusRef ?? defaultTitleRef,
	});

	if (typeof document === "undefined") return null;
	// 挂到 body：页面层打开表面时会略缩（wait），对话框不能跟着它一起缩。
	return createPortal(
		<AnimatePresence>
			{isOpen ? (
				<DialogBody
					key="dialog"
					titleId={titleId}
					titleRef={defaultTitleRef}
					onClose={onClose}
					title={title}
					ariaLabel={ariaLabel}
					size={size}
					surface={surface}
					closeOnBackdrop={closeOnBackdrop}
					showCloseButton={showCloseButton}
					footer={footer}
					className={className}
					backdropClassName={backdropClassName}
				>
					{children}
				</DialogBody>
			) : null}
		</AnimatePresence>,
		document.body,
	);
}

type DialogBodyProps = Omit<DialogProps, "isOpen" | "initialFocusRef"> & {
	titleId: string;
	titleRef: RefObject<HTMLHeadingElement>;
};

/**
 * 对话框由点开它的按钮长成、关闭时缩回那个按钮（容器变形，docs/ui-design/12 §7.2 rise）。
 * 找不到按钮（例如由程序打开）或减少动效时只淡入淡出。
 */
function DialogBody({
	titleId,
	titleRef,
	onClose,
	title,
	ariaLabel,
	size,
	surface,
	closeOnBackdrop,
	showCloseButton,
	footer,
	className,
	backdropClassName,
	children,
}: DialogBodyProps) {
	// 首次渲染时焦点还在点开它的按钮上（焦点要到副作用里才移进对话框）。
	const [origin] = useState(triggerOrigin);
	const { scope, backdropRef, panelRef } = useRiseSurface<
		HTMLDivElement,
		HTMLElement
	>(origin);
	const sizeClass =
		size === "compact"
			? "ui-dialog--compact"
			: size === "wide"
				? "ui-dialog--wide"
				: "";

	return (
		<div
			ref={scope}
			className={["ui-dialog-backdrop", backdropClassName]
				.filter(Boolean)
				.join(" ")}
		>
			<div
				ref={backdropRef}
				aria-hidden="true"
				style={{ position: "absolute", inset: 0, zIndex: -1 }}
			/>
			{closeOnBackdrop ? (
				<button
					type="button"
					tabIndex={-1}
					aria-hidden="true"
					className="ui-backdrop-dismiss"
					onClick={onClose}
				/>
			) : null}
			<section
				ref={panelRef}
				role="dialog"
				aria-modal="true"
				aria-labelledby={title ? titleId : undefined}
				aria-label={!title ? ariaLabel : undefined}
				className={[
					"ui-dialog",
					sizeClass,
					surface === "dark" ? "ui-dialog--dark" : "",
					className,
				]
					.filter(Boolean)
					.join(" ")}
				style={{ zIndex: 1 }}
			>
				{(title || showCloseButton) && (
					<header className="ui-dialog-header">
						{title ? (
							<h2
								id={titleId}
								ref={titleRef}
								tabIndex={-1}
								className="ui-dialog-title"
							>
								{title}
							</h2>
						) : (
							<span />
						)}
						{showCloseButton ? (
							<button
								type="button"
								className="ui-close-btn"
								onClick={onClose}
								aria-label="关闭"
							>
								<X size={18} aria-hidden="true" />
							</button>
						) : null}
					</header>
				)}
				<div className="ui-dialog-body">{children}</div>
				{footer ? <footer className="ui-dialog-footer">{footer}</footer> : null}
			</section>
		</div>
	);
}
