import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { AiWidgetProvider, useAiWidget } from "../AiWidgetContext";

function TestComponent() {
	const {
		widgetState,
		setWidgetState,
		pendingMessage,
		openWithMessage,
		clearPendingMessage,
	} = useAiWidget();
	return (
		<div>
			<span data-testid="state">{widgetState}</span>
			<span data-testid="pending">{pendingMessage?.text ?? ""}</span>
			<button type="button" onClick={() => setWidgetState("EXPANDED")}>
				Expand
			</button>
			<button type="button" onClick={() => openWithMessage("开始第一门课")}>
				Open With Message
			</button>
			<button type="button" onClick={clearPendingMessage}>
				Clear Pending
			</button>
		</div>
	);
}

test("provides default state and allows state updates", () => {
	render(
		<AiWidgetProvider>
			<TestComponent />
		</AiWidgetProvider>,
	);
	expect(screen.getByTestId("state").textContent).toBe("HIDDEN");
	fireEvent.click(screen.getByText("Expand"));
	expect(screen.getByTestId("state").textContent).toBe("EXPANDED");
	fireEvent.click(screen.getByText("Open With Message"));
	expect(screen.getByTestId("state").textContent).toBe("EXPANDED");
	expect(screen.getByTestId("pending").textContent).toBe("开始第一门课");
	fireEvent.click(screen.getByText("Clear Pending"));
	expect(screen.getByTestId("pending").textContent).toBe("");
});

function PendingMessageIdProbe() {
	const { pendingMessage, openWithMessage } = useAiWidget();
	return (
		<div>
			<span data-testid="pending-id">{pendingMessage?.id ?? ""}</span>
			<span data-testid="pending-text">{pendingMessage?.text ?? ""}</span>
			<button type="button" onClick={() => openWithMessage("第一条消息")}>
				First Pending
			</button>
			<button type="button" onClick={() => openWithMessage("第二条消息")}>
				Second Pending
			</button>
		</div>
	);
}

test("assigns unique pending message ids across rapid openWithMessage calls", () => {
	render(
		<AiWidgetProvider>
			<PendingMessageIdProbe />
		</AiWidgetProvider>,
	);

	fireEvent.click(screen.getByText("First Pending"));
	const firstId = screen.getByTestId("pending-id").textContent;
	expect(screen.getByTestId("pending-text").textContent).toBe("第一条消息");

	fireEvent.click(screen.getByText("Second Pending"));
	const secondId = screen.getByTestId("pending-id").textContent;
	expect(screen.getByTestId("pending-text").textContent).toBe("第二条消息");

	expect(firstId).not.toBe("");
	expect(secondId).not.toBe("");
	expect(secondId).not.toBe(firstId);
});

test("收起动画播到一半组件卸载：状态照样生效，之后还能打开，迟到的完成回调不算", () => {
	let widget = {} as ReturnType<typeof useAiWidget>;
	function Grab() {
		widget = useAiWidget();
		return null;
	}
	render(
		<AiWidgetProvider>
			<Grab />
		</AiWidgetProvider>,
	);
	let finishAnimation: () => boolean | undefined = () => undefined;
	let unmount: () => void = () => undefined;
	act(() => {
		widget.setWidgetState("EXPANDED");
		unmount = widget.registerCollapse((commit) => {
			finishAnimation = commit as () => boolean;
		});
	});
	act(() => widget.setWidgetState("WIDGET"));
	expect(widget.widgetState).toBe("EXPANDED");

	act(() => unmount());
	expect(widget.widgetState).toBe("WIDGET");
	act(() => widget.setWidgetState("EXPANDED"));
	expect(widget.widgetState).toBe("EXPANDED");
	act(() => {
		finishAnimation();
	});
	expect(widget.widgetState).toBe("EXPANDED");
});
