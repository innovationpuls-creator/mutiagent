import { useEffect, useRef, useState } from "react";
import type { LookPoint, MascotMode } from "../../pages/landing/Mascot";

let measureCtx: CanvasRenderingContext2D | null = null;

/** 输入框里光标的大致位置：量一下光标前那段文字有多宽（canvas measureText）。 */
function caretPoint(input: HTMLInputElement): LookPoint {
	const box = input.getBoundingClientRect();
	const style = getComputedStyle(input);
	measureCtx ??= document.createElement("canvas").getContext("2d");
	let width = 0;
	if (measureCtx) {
		measureCtx.font = style.font;
		const before = input.value.slice(0, input.selectionStart ?? undefined);
		width = measureCtx.measureText(before).width;
	}
	const left = box.left + Number.parseFloat(style.paddingLeft || "0");
	const x = Math.min(box.right, left + width - input.scrollLeft);
	return { x, y: box.top + box.height / 2 };
}

function isHiddenPassword(target: EventTarget | null) {
	return target instanceof HTMLInputElement && target.type === "password";
}

/**
 * 登录卡上方的 AI 角色看着你填表：输入账号时眼睛跟着光标走，输密码时捂上眼睛，
 * 出错时一脸担心，登录成功时笑眯眼。
 * 用原生事件监听冒泡上来的焦点与输入，并推到下一帧再更新：不和受控输入框的 onChange 抢同一次派发
 * （在同一次派发里改父组件状态，会让 React 把输入框还原成旧值）。
 */
export function useMascotWatch(state: { error: string | null; done: boolean }) {
	const ref = useRef<HTMLDivElement>(null);
	const [lookAt, setLookAt] = useState<LookPoint | null>(null);
	const [covering, setCovering] = useState(false);
	const [touched, setTouched] = useState(false);

	useEffect(() => {
		const root = ref.current;
		if (!root) return;
		let frame = 0;
		const schedule = (target: EventTarget | null, leaving = false) => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(() => {
				const active = leaving ? document.activeElement : target;
				const inside = active instanceof Node && root.contains(active);
				setCovering(inside && isHiddenPassword(active));
				setLookAt(
					inside &&
						active instanceof HTMLInputElement &&
						!isHiddenPassword(active)
						? caretPoint(active)
						: null,
				);
			});
		};
		const onEvent = (event: Event) => {
			// 出错后重新打字，脸色才缓过来
			if (event.type === "input") requestAnimationFrame(() => setTouched(true));
			schedule(event.target);
		};
		const onLeave = (event: Event) => schedule(event.target, true);
		const kinds = ["focusin", "input", "keyup", "click"] as const;
		for (const kind of kinds) root.addEventListener(kind, onEvent);
		root.addEventListener("focusout", onLeave);
		return () => {
			cancelAnimationFrame(frame);
			for (const kind of kinds) root.removeEventListener(kind, onEvent);
			root.removeEventListener("focusout", onLeave);
		};
	}, []);

	let mode: MascotMode = "follow";
	if (state.done) mode = "happy";
	else if (covering) mode = "cover";
	else if (state.error && !touched) mode = "worried";
	return { ref, mode, lookAt, resetTouched: () => setTouched(false) };
}
