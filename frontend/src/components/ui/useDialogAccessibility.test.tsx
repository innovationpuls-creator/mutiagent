import { cleanup, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, expect, it } from "vitest";
import { useDialogAccessibility } from "./useDialogAccessibility";

afterEach(cleanup);

function DialogBody() {
	const close = useRef<HTMLButtonElement>(null);
	useDialogAccessibility({
		isOpen: true,
		onClose: () => {},
		initialFocusRef: close,
	});
	return (
		<div role="dialog" aria-label="详情">
			<button type="button" ref={close}>
				关闭
			</button>
		</div>
	);
}

function Page({ open }: { open: boolean }) {
	return (
		<>
			<button type="button">打开</button>
			<button type="button">下一个控件</button>
			{open && <DialogBody />}
		</>
	);
}

function openFrom(name: string) {
	const view = render(<Page open={false} />);
	screen.getByRole("button", { name }).focus();
	view.rerender(<Page open />);
	return view;
}

it("关闭后焦点回到打开它的控件", () => {
	const view = openFrom("打开");
	screen.getByRole("button", { name: "关闭" }).focus();
	view.rerender(<Page open={false} />);
	expect(document.activeElement).toBe(
		screen.getByRole("button", { name: "打开" }),
	);
});

it("退场期间焦点已经移到别的控件，卸载时不抢回来", () => {
	const view = openFrom("打开");
	const next = screen.getByRole("button", { name: "下一个控件" });
	next.focus();
	view.rerender(<Page open={false} />);
	expect(document.activeElement).toBe(next);
});
