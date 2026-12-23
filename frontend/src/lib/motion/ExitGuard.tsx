import { useIsPresent } from "framer-motion";
import { type RefObject, useLayoutEffect, useRef, useState } from "react";
import { suspendInteraction } from "./exitInteraction";

/** 挂载那一刻拿着焦点的控件，通常就是打开这块内容的按钮。 */
function currentFocus(): HTMLElement | null {
	const active = document.activeElement;
	return active instanceof HTMLElement && active !== document.body
		? active
		: null;
}

/**
 * 放在 AnimatePresence 管理的浮层里（菜单、抽屉、侧栏）：退场一开始就停用 `within`，
 * 焦点若在里面先还给打开它的控件；退到一半又打开则撤销。自己不渲染任何东西。
 * 用 Surface、Fold 的地方已经自带，不用再放。
 */
export function ExitGuard({ within }: { within: RefObject<HTMLElement> }) {
	const isPresent = useIsPresent();
	const [opener] = useState(currentFocus);
	const resume = useRef<(() => void) | null>(null);
	useLayoutEffect(() => {
		if (isPresent) {
			resume.current?.();
			resume.current = null;
		} else if (within.current && !resume.current) {
			resume.current = suspendInteraction(within.current, opener);
		}
	}, [isPresent, opener, within]);
	return null;
}
