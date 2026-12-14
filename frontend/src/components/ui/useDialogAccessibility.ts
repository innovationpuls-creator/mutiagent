import { type RefObject, useEffect, useRef } from "react";

interface UseDialogAccessibilityOptions {
	isOpen: boolean;
	onClose: () => void;
	initialFocusRef: RefObject<HTMLElement>;
	/**
	 * 关闭后焦点回到哪里。默认是打开时的焦点元素；从起点升起的表面应回到起点控件
	 * （打开时它可能正处于禁用状态，比如提交中）。
	 */
	returnFocus?: () => HTMLElement | null;
}

export function useDialogAccessibility({
	isOpen,
	onClose,
	initialFocusRef,
	returnFocus,
}: UseDialogAccessibilityOptions) {
	const onCloseRef = useRef(onClose);
	const returnFocusTarget = useRef(returnFocus);
	returnFocusTarget.current = returnFocus;
	const returnFocusRef = useRef<HTMLElement | null>(null);

	useEffect(() => {
		onCloseRef.current = onClose;
	}, [onClose]);

	useEffect(() => {
		if (!isOpen) return;

		const activeElement = document.activeElement;
		returnFocusRef.current =
			activeElement instanceof HTMLElement ? activeElement : null;
		const previousOverflow = document.body.style.overflow;
		document.body.style.overflow = "hidden";

		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				event.preventDefault();
				onCloseRef.current();
				return;
			}
			if (event.key !== "Tab") return;
			const dialog = initialFocusRef.current?.closest(
				'[role="dialog"], [role="alertdialog"]',
			);
			const controls = Array.from(
				dialog?.querySelectorAll<HTMLElement>(
					'button:not(:disabled), a[href], input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex="0"]',
				) ?? [],
			).filter((element) => element.getClientRects().length > 0);
			const first = controls[0],
				last = controls.at(-1);
			if (event.shiftKey && document.activeElement === first) {
				event.preventDefault();
				last?.focus();
			} else if (!event.shiftKey && document.activeElement === last) {
				event.preventDefault();
				first?.focus();
			}
		};

		document.addEventListener("keydown", handleKeyDown);
		const focusTimer = window.setTimeout(() => {
			initialFocusRef.current?.focus();
		}, 0);

		return () => {
			window.clearTimeout(focusTimer);
			document.removeEventListener("keydown", handleKeyDown);
			document.body.style.overflow = previousOverflow;
			const target = returnFocusTarget.current?.() ?? returnFocusRef.current;
			returnFocusRef.current = null;
			if (!target) return;
			// 起点控件可能要等本次提交结束才解除禁用：那时下一轮再还焦点。
			if (target.matches(":disabled"))
				window.setTimeout(() => target.focus(), 0);
			else target.focus();
		};
	}, [initialFocusRef, isOpen]);
}
