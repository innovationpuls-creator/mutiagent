import { useCallback, useEffect, useRef, useState } from "react";

/**
 * 本章目录：平时收起，从“本章目录 / 目录”打开，浮在正文上面（宽屏左侧一栏、窄屏抽屉）。
 * 打开时焦点移到目录的收起按钮，Esc 或选了小节后收起，焦点回到打开它的那个按钮。
 */
export function useLeafToc() {
	const [open, setOpen] = useState(false);
	const opener = useRef<HTMLElement | null>(null);
	const show = useCallback(() => {
		opener.current =
			document.activeElement instanceof HTMLElement
				? document.activeElement
				: null;
		setOpen(true);
	}, []);
	/** restore=false：选了别的小节，打开它的按钮会随旧小节卸载，焦点交给新小节标题。 */
	const close = useCallback((restore = true) => {
		setOpen(false);
		const back = opener.current;
		opener.current = null;
		if (restore && back?.isConnected) back.focus({ preventScroll: true });
	}, []);
	useEffect(() => {
		if (!open) return;
		document
			.querySelector<HTMLElement>(".leaf-floating-markmap-close")
			?.focus({ preventScroll: true });
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") close();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [open, close]);
	return { open, show, close };
}
