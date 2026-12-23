/**
 * 退场一开始就停用这块内容：焦点若在里面先交还给触发控件，再设 inert，键盘和指针都进不去。
 * 返回撤销函数：中途重新打开时调用，默认把焦点放回原来的位置（学生已移到别处则不动）。
 */
export function suspendInteraction(
	element: HTMLElement,
	trigger: HTMLElement | null,
) {
	const focused = document.activeElement;
	const previous =
		focused instanceof HTMLElement && element.contains(focused)
			? focused
			: null;
	if (previous) {
		trigger?.focus({ preventScroll: true });
		if (document.activeElement === previous) previous.blur();
	}
	const wasInert = element.hasAttribute("inert");
	element.setAttribute("inert", "");
	return (restoreFocus = true) => {
		if (!wasInert) element.removeAttribute("inert");
		if (
			restoreFocus &&
			(document.activeElement === trigger ||
				document.activeElement === document.body)
		) {
			previous?.focus({ preventScroll: true });
		}
	};
}
