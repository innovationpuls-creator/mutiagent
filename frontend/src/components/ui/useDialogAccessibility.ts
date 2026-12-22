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

const tabStopSelector =
	'button, a[href], input:not([type="hidden"]), textarea, select, details > summary:first-of-type, [contenteditable]:not([contenteditable="false"]), [tabindex]';

function tabOrder(element: HTMLElement): number {
	if (!element.hasAttribute("tabindex")) return 0;
	return element.tabIndex;
}

function isVisibleTabStop(element: HTMLElement): boolean {
	if (tabOrder(element) < 0 || element.matches(":disabled")) return false;
	if (element.closest("[inert]") || !element.getClientRects().length)
		return false;
	const visibility = getComputedStyle(element).visibility;
	if (visibility === "hidden" || visibility === "collapse") return false;
	for (
		let ancestor = element.parentElement;
		ancestor;
		ancestor = ancestor.parentElement
	) {
		if (
			ancestor.matches("details:not([open])") &&
			!ancestor.querySelector(":scope > summary")?.contains(element)
		)
			return false;
	}
	return true;
}

function getTabStops(dialog: Element): HTMLElement[] {
	const visible = Array.from(
		dialog.querySelectorAll<HTMLElement>(tabStopSelector),
	).filter(isVisibleTabStop);
	const order = (element: HTMLElement) =>
		tabOrder(element) || Number.POSITIVE_INFINITY;
	return visible
		.filter((element) => {
			if (
				!(element instanceof HTMLInputElement) ||
				element.type !== "radio" ||
				!element.name
			)
				return true;
			const group = visible.filter(
				(candidate) =>
					candidate instanceof HTMLInputElement &&
					candidate.type === "radio" &&
					candidate.name === element.name &&
					candidate.form === element.form,
			);
			return (
				element ===
				(group.find((candidate) => (candidate as HTMLInputElement).checked) ??
					group[0])
			);
		})
		.sort((a, b) => order(a) - order(b));
}

const dialogOf = (element: HTMLElement | null) =>
	element?.closest('[role="dialog"], [role="alertdialog"]') ?? null;

/** 焦点已经在对话框以外的某个控件上。 */
function focusMovedOn(dialog: Element): boolean {
	const active = document.activeElement;
	return (
		active !== null && active !== document.body && !dialog.contains(active)
	);
}

function wrapDialogFocus(
	event: KeyboardEvent,
	initialFocus: HTMLElement | null,
) {
	const dialog = dialogOf(initialFocus);
	if (!dialog) return;
	const controls = getTabStops(dialog);
	const boundary = event.shiftKey ? controls[0] : controls.at(-1);
	if (document.activeElement !== boundary) return;
	event.preventDefault();
	(event.shiftKey ? controls.at(-1) : controls[0])?.focus();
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

		const dialog = dialogOf(initialFocusRef.current);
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
			if (event.key === "Tab") wrapDialogFocus(event, initialFocusRef.current);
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
			// 退场动画播放时焦点已经交还；这期间学生移到了别处，就不再抢回来。
			if (!target || (dialog && focusMovedOn(dialog))) return;
			// 起点控件可能要等本次提交结束才解除禁用：那时下一轮再还焦点。
			if (target.matches(":disabled"))
				window.setTimeout(() => target.focus(), 0);
			else target.focus();
		};
	}, [initialFocusRef, isOpen]);
}
