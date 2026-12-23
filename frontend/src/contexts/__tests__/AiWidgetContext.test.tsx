import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { seedAuth } from "../../test/modelConfigHarness";
import {
	AiWidgetProvider as BareAiWidgetProvider,
	useAiWidget,
} from "../AiWidgetContext";
import { AuthProvider, useAuth } from "../AuthContext";

function AiWidgetProvider({ children }: { children: ReactNode }) {
	return (
		<AuthProvider>
			<BareAiWidgetProvider>{children}</BareAiWidgetProvider>
		</AuthProvider>
	);
}

beforeEach(() => {
	seedAuth("student");
	window.sessionStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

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

test("登出时由 Provider 自己清掉排队内容和展开状态，不靠对话框组件", () => {
	let widget = {} as ReturnType<typeof useAiWidget>;
	let auth = {} as ReturnType<typeof useAuth>;
	function Grab() {
		widget = useAiWidget();
		auth = useAuth();
		return null;
	}
	window.sessionStorage.setItem("mutiagent-ai-widget-state", "WIDGET");
	render(
		<AiWidgetProvider>
			<Grab />
		</AiWidgetProvider>,
	);
	// 刷新页面时读到已登录的账号，不算换账号：收起状态要留着。
	expect(auth.user?.uid).toBe("uid-student");
	expect(widget.widgetState).toBe("WIDGET");

	act(() => widget.openWithMessage("生成学习路径"));
	act(() => widget.openSession("s-draft"));
	let finishCollapse: () => boolean | undefined = () => undefined;
	act(() => {
		widget.registerCollapse((commit) => {
			finishCollapse = commit as () => boolean;
		});
		widget.setWidgetState("WIDGET");
	});
	act(() => auth.logout());
	expect(widget.pendingMessage).toBeNull();
	expect(widget.pendingSession).toBeNull();
	expect(widget.widgetState).toBe("HIDDEN");
	expect(window.sessionStorage.getItem("mutiagent-ai-widget-state")).toBeNull();
	act(() => {
		finishCollapse();
	});
	expect(widget.widgetState).toBe("HIDDEN");
});
