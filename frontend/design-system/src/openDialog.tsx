/** 不用 React 的页面怎样开对话框：内容可以是文字，也可以是页面上现成的元素。 */
import { useLayoutEffect, useRef, useState } from "react";
import * as ReactDOM from "react-dom";
import { ConfirmDialog } from "../../src/components/ui/ConfirmDialog";
import { Dialog, type DialogProps } from "../../src/components/ui/Dialog";

export interface OpenDialogOptions
	extends Pick<DialogProps, "size" | "surface"> {
	title: string;
	content?: string | HTMLElement;
	/** 给了它就是确认框：点确认时调用。 */
	onConfirm?: () => void | Promise<void>;
	confirmLabel?: string;
	destructive?: boolean;
	onClose?: () => void;
}

interface Root {
	render(node: JSX.Element): void;
	unmount(): void;
}

/** 关闭动画最长 180ms，留足余量再卸下。 */
const UNMOUNT_AFTER_MS = 600;

function Slot({ node }: { node: HTMLElement }) {
	const ref = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		// 页面上现成的元素关闭后放回原处，不会从页面上消失。
		const { parentNode: home, nextSibling: next } = node;
		ref.current?.append(node);
		return () => {
			home?.insertBefore(node, next?.parentNode === home ? next : null);
		};
	}, [node]);
	return <div ref={ref} />;
}

function Host({
	options,
	bind,
	onClosed,
}: {
	options: OpenDialogOptions;
	bind: (close: () => void) => void;
	onClosed: () => void;
}) {
	const [open, setOpen] = useState(true);
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);
	const closed = useRef(false);
	const close = () => {
		if (closed.current) return;
		closed.current = true;
		setOpen(false);
		onClosed();
	};
	bind(close);
	const { content, onConfirm, onClose: _onClose, ...rest } = options;
	const body =
		content instanceof HTMLElement ? <Slot node={content} /> : content;
	if (onConfirm)
		return (
			<ConfirmDialog
				isOpen={open}
				title={rest.title}
				description={
					failed ? (
						<>
							{body}
							<span
								role="alert"
								className="text-field-error"
								style={{ display: "block" }}
							>
								没能完成“{rest.confirmLabel ?? "确认"}”，请再试一次。
							</span>
						</>
					) : (
						body
					)
				}
				confirmLabel={rest.confirmLabel}
				destructive={rest.destructive}
				busy={busy}
				onClose={close}
				onConfirm={async () => {
					setBusy(true);
					setFailed(false);
					try {
						await onConfirm();
						close();
					} catch (error) {
						setFailed(true);
						throw error;
					} finally {
						setBusy(false);
					}
				}}
			/>
		);
	return (
		<Dialog
			isOpen={open}
			onClose={close}
			title={rest.title}
			size={rest.size}
			surface={rest.surface}
		>
			{body}
		</Dialog>
	);
}

/** 从当前拿着焦点的按钮长出一个对话框，关闭时缩回去。返回 `{ close }`。 */
export function openDialog(options: OpenDialogOptions): { close: () => void } {
	const { createRoot } = ReactDOM as unknown as {
		createRoot(el: Element): Root;
	};
	// Safari 点按钮不会给它焦点：先补上，才能从它长出来、关闭后回到它。
	const event = window.event as (Event & Partial<SubmitEvent>) | undefined;
	const clicked = (
		(event?.submitter ?? event?.target) as Element | null | undefined
	)?.closest?.("button, a[href], summary");
	if (clicked instanceof HTMLElement) clicked.focus({ preventScroll: true });
	const mount = document.createElement("div");
	document.body.append(mount);
	const root = createRoot(mount);
	let early = false;
	let close: () => void = () => {
		early = true;
	};
	root.render(
		<Host
			options={options}
			bind={(fn) => {
				close = fn;
				if (early) queueMicrotask(fn);
			}}
			onClosed={() => {
				options.onClose?.();
				setTimeout(() => {
					root.unmount();
					mount.remove();
				}, UNMOUNT_AFTER_MS);
			}}
		/>,
	);
	return { close: () => close() };
}
