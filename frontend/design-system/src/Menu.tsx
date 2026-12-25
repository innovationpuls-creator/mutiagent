/** 按钮加小菜单：从按钮的角展开，方向键移动，Esc、点外面、选中后收起并把焦点还给按钮。 */
import { AnimatePresence } from "framer-motion";
import { Check, ChevronDown } from "lucide-react";
import {
	type KeyboardEvent,
	useEffect,
	useId,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { Unfold } from "../../src/lib/motion";

export interface MenuItem<T extends string = string> {
	value: T;
	label: string;
	disabled?: boolean;
}

export interface MenuProps<T extends string = string> {
	/** 按钮上的文字。 */
	label: string;
	items: readonly MenuItem<T>[];
	onSelect: (value: T) => void;
	/** 给了它就是单选菜单，当前项带勾。 */
	value?: T;
	/** 菜单和按钮的哪一边对齐。 */
	align?: "start" | "end";
}

const KEYS = ["ArrowDown", "ArrowUp", "Home", "End"];

const optionsOf = (list: HTMLElement | null) =>
	Array.from(
		list?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [],
	);

export function Menu<T extends string>({
	label,
	items,
	onSelect,
	value,
	align = "start",
}: MenuProps<T>) {
	const [open, setOpen] = useState(false);
	const id = useId();
	const root = useRef<HTMLDivElement>(null);
	const button = useRef<HTMLButtonElement>(null);
	const list = useRef<HTMLDivElement>(null);
	const close = (focus = true) => {
		setOpen(false);
		if (focus) button.current?.focus();
	};

	useLayoutEffect(() => {
		const panel = list.current?.parentElement;
		if (!open || !panel || !button.current) return;
		// 放进浏览器的顶层：不被对话框、表格裁掉；靠边时往里收，下面放不下就朝上开。
		panel.setAttribute("popover", "manual");
		if (!panel.matches(":popover-open")) panel.showPopover();
		const place = () => {
			const at = button.current?.getBoundingClientRect();
			if (!at) return;
			const { offsetWidth: w, offsetHeight: h } = panel;
			const left = align === "start" ? at.left : at.right - w;
			const below = at.bottom + 8 + h <= innerHeight - 8 || at.top < h + 16;
			panel.style.left = `${Math.max(8, Math.min(left, innerWidth - w - 8))}px`;
			// 上下都放不下（横屏手机、放大页面）：往里收，每一项都看得到。
			const top = below ? at.bottom + 8 : at.top - h - 8;
			panel.style.top = `${Math.max(8, Math.min(top, innerHeight - h - 8))}px`;
			panel.style.transformOrigin = `${below ? "top" : "bottom"} ${align === "start" ? "left" : "right"}`;
		};
		place();
		addEventListener("scroll", place, true);
		addEventListener("resize", place);
		const all = optionsOf(list.current);
		(
			all.find((el) => el.getAttribute("aria-checked") === "true") ?? all[0]
		)?.focus({ preventScroll: true });
		return () => {
			removeEventListener("scroll", place, true);
			removeEventListener("resize", place);
		};
	}, [open, align]);
	useEffect(() => {
		if (!open) return;
		const away = (event: Event) => {
			if (!root.current?.contains(event.target as Node)) setOpen(false);
		};
		document.addEventListener("pointerdown", away);
		// 焦点被别处拿走（例如弹出了对话框）也收起，不盖在它上面。
		document.addEventListener("focusin", away);
		return () => {
			document.removeEventListener("pointerdown", away);
			document.removeEventListener("focusin", away);
		};
	}, [open]);

	const onKeyDown = (event: KeyboardEvent) => {
		if (!open) {
			if (event.key === "ArrowDown") {
				event.preventDefault();
				setOpen(true);
			}
			return;
		}
		if (event.key === "Escape") {
			event.preventDefault();
			event.stopPropagation();
			close();
		} else if (event.key === "Tab") close(false);
		else if (KEYS.includes(event.key)) {
			event.preventDefault();
			const all = optionsOf(list.current);
			const at = all.indexOf(document.activeElement as HTMLButtonElement);
			const next = {
				ArrowDown: (at + 1) % all.length,
				ArrowUp: (at - 1 + all.length) % all.length,
				Home: 0,
				End: all.length - 1,
			}[event.key];
			all[next ?? 0]?.focus();
		}
	};

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: 键盘事件从里面的按钮和菜单项冒上来
		<div className="ot-menu" ref={root} onKeyDown={onKeyDown}>
			<button
				ref={button}
				type="button"
				className="button button-secondary"
				aria-haspopup="menu"
				aria-expanded={open}
				aria-controls={open ? id : undefined}
				onClick={() => (open ? close() : setOpen(true))}
			>
				{label}
				<ChevronDown size={16} aria-hidden="true" />
			</button>
			<AnimatePresence>
				{open ? (
					<Unfold
						from={align === "start" ? "top left" : "top right"}
						className="ot-menu-panel"
						data-align={align}
						role="menu"
						aria-label={label}
						id={id}
					>
						<div ref={list} role="none">
							{items.map((item) => (
								<button
									key={item.value}
									type="button"
									{...(value === undefined
										? { role: "menuitem" }
										: {
												role: "menuitemradio",
												"aria-checked": item.value === value,
											})}
									tabIndex={-1}
									disabled={item.disabled}
									className="ot-menu-item"
									onClick={() => {
										onSelect(item.value);
										close();
									}}
								>
									{item.label}
									{item.value === value ? (
										<Check size={16} aria-hidden="true" />
									) : null}
								</button>
							))}
						</div>
					</Unfold>
				) : null}
			</AnimatePresence>
		</div>
	);
}
