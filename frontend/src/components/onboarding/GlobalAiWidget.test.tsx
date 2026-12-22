import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import React from "react";
import { afterEach, expect, onTestFinished, test, vi } from "vitest";
import { AiWidgetProvider, useAiWidget } from "../../contexts/AiWidgetContext";
import { AuthProvider, useAuth } from "../../contexts/AuthContext";
import { motionBudget } from "../../lib/motion/budget";
import { installFakeWebAnimations } from "../../lib/motion/testing/fakeWebAnimations";
import { PageAiMascot } from "../brand/PageAiMascot";
import { GlobalAiWidget } from "./GlobalAiWidget";

// 空对话会读一次画像概览决定开场白；这里的用例按顺序排好了 fetch 回包，
// 概览单独 mock，默认当作新同学（读不到）。
const fetchProfileDashboardMock = vi.hoisted(() => vi.fn());
vi.mock("../../api/profile", () => ({
	// afterEach 会 reset 掉 mock 的实现：没有安排回包时一律当作读不到。
	fetchProfileDashboard: () =>
		fetchProfileDashboardMock() ?? Promise.reject(new Error("no dashboard")),
}));
vi.mock("react-router-dom", async () => {
	const actual =
		await vi.importActual<typeof import("react-router-dom")>(
			"react-router-dom",
		);
	return {
		...actual,
		useNavigate: () => vi.fn(),
	};
});

vi.mock("framer-motion", async () => {
	const actual =
		await vi.importActual<typeof import("framer-motion")>("framer-motion");

	const MotionDiv = React.forwardRef<
		HTMLDivElement,
		React.HTMLAttributes<HTMLDivElement> & {
			initial?: unknown;
			animate?: unknown;
			exit?: unknown;
			transition?: unknown;
			layout?: unknown;
			layoutId?: unknown;
			variants?: unknown;
		}
	>(
		(
			{
				children,
				initial: _initial,
				animate: _animate,
				exit: _exit,
				transition: _transition,
				layout: _layout,
				layoutId: _layoutId,
				variants: _variants,
				...props
			},
			ref,
		) => (
			<div ref={ref} {...props}>
				{children}
			</div>
		),
	);
	MotionDiv.displayName = "MotionDiv";

	return {
		...actual,
		AnimatePresence: ({ children }: { children: React.ReactNode }) => (
			<>{children}</>
		),
		motion: {
			div: MotionDiv,
			button: actual.motion.button,
			span: actual.motion.span,
			aside: actual.motion.aside,
		},
		useReducedMotion: () => false,
	};
});

function WidgetControls() {
	const { setWidgetState, pendingMessage, openWithMessage } = useAiWidget();
	const auth = useAuth();

	return (
		<div>
			<span data-testid="widget-pending">{pendingMessage?.text ?? ""}</span>
			<button type="button" onClick={() => setWidgetState("EXPANDED")}>
				expanded
			</button>
			<button type="button" onClick={() => setWidgetState("CENTER_INPUT")}>
				center
			</button>
			<button type="button" onClick={() => setWidgetState("WIDGET")}>
				widget
			</button>
			<button type="button" onClick={() => openWithMessage("开始第一门课")}>
				pending
			</button>
			<button type="button" onClick={() => auth.logout()}>
				logout
			</button>
			<button
				type="button"
				onClick={() =>
					auth.login({
						access_token: "token-2",
						token_type: "bearer",
						authType: "password",
						user: {
							uid: "user-2",
							username: "重新登录用户",
							identifier: "user2@example.com",
							provider: "password",
							is_active: true,
							created_at: "2026-06-03T00:00:00Z",
							last_login_at: null,
						},
					})
				}
			>
				login
			</button>
		</div>
	);
}

afterEach(() => {
	cleanup();
	window.history.replaceState({}, "", "/");
	window.sessionStorage.clear();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

function stubLoggedInAuth(extraStore: Record<string, string> = {}) {
	const store: Record<string, string> = {
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
		...extraStore,
	};
	vi.stubGlobal("localStorage", {
		getItem: vi.fn((key: string) => store[key] ?? null),
		setItem: vi.fn((key: string, value: string) => {
			store[key] = value;
		}),
		removeItem: vi.fn((key: string) => {
			delete store[key];
		}),
	});
}

test("shows overlay only in expanded mode", async () => {
	stubLoggedInAuth();

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<WidgetControls />
				<GlobalAiWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	expect(screen.queryByTestId("global-ai-widget-overlay")).toBeNull();

	fireEvent.click(screen.getByRole("button", { name: "expanded" }));

	const overlay = await screen.findByTestId("global-ai-widget-overlay");
	expect(overlay).toBeTruthy();
	expect((overlay as HTMLDivElement).style.pointerEvents).toBe("none");
	expect(screen.getByTestId("global-ai-widget-shell")).toBeTruthy();
});

test("uses transform offset for center input mode instead of margin-top", () => {
	stubLoggedInAuth();

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<WidgetControls />
				<GlobalAiWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	fireEvent.click(screen.getByRole("button", { name: "center" }));

	const frame = screen.getByTestId("global-ai-widget-frame");
	expect(frame.style.transform).toContain("translateY(");
	expect(frame.style.marginTop).toBe("");
});

test("shows the bottom-right widget after a logged-in page reload", async () => {
	window.history.replaceState({}, "", "/branch");
	stubLoggedInAuth();

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<GlobalAiWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	await waitFor(() => {
		expect(screen.getByTestId("global-ai-widget-shell")).toBeTruthy();
	});

	const shell = screen.getByTestId("global-ai-widget-shell") as HTMLDivElement;
	expect(screen.queryByTestId("global-ai-widget-overlay")).toBeNull();
	expect(shell.style.justifyContent).toBe("flex-end");
	expect(shell.style.alignItems).toBe("flex-end");
});

test("shows the center input on sprout when no intro overlay is pending", async () => {
	window.history.replaceState({}, "", "/sprout");
	stubLoggedInAuth();

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<GlobalAiWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	await waitFor(() => {
		expect(screen.getByTestId("global-ai-widget-shell")).toBeTruthy();
	});

	const frame = screen.getByTestId("global-ai-widget-frame");
	expect(frame.style.transform).toContain("translateY(");
	expect(screen.queryByTestId("global-ai-widget-overlay")).toBeNull();
});

test("resets expanded widget state after logout before a later login returns to the docked widget", async () => {
	stubLoggedInAuth();

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<WidgetControls />
				<GlobalAiWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	fireEvent.click(screen.getByRole("button", { name: "expanded" }));
	expect(await screen.findByTestId("global-ai-widget-overlay")).toBeTruthy();

	fireEvent.click(screen.getByRole("button", { name: "logout" }));

	expect(screen.queryByTestId("global-ai-widget-shell")).toBeNull();

	fireEvent.click(screen.getByRole("button", { name: "login" }));

	await waitFor(() => {
		expect(screen.getByTestId("global-ai-widget-shell")).toBeTruthy();
	});
	expect(screen.queryByTestId("global-ai-widget-overlay")).toBeNull();
});

test("reopens the chat panel when a logged-in sprout page contains a recoverable session_id", async () => {
	window.history.replaceState(
		{},
		"",
		"/sprout?session_id=session-recover-profile",
	);
	stubLoggedInAuth({
		"session-session-recover-profile": JSON.stringify({
			userUid: "user-1",
			savedAt: 1000,
			messages: [
				{
					id: "user-1",
					role: "user",
					content: "继续恢复我的画像",
					status: "completed",
					timestamp: 1000,
				},
				{
					id: "assistant-1",
					role: "assistant",
					content:
						"【基础学习画像总结】大三软件工程，当前以 AI 应用开发为主线。",
					status: "completed",
					timestamp: 1001,
					sessionMessage: {
						type: "basic_profile",
						stage: "generated",
						question_mode: "question_box",
						confirmed_info: {
							current_grade: "大三",
							major: "软件工程",
							learning_stage: "有基础",
							has_clear_goal: "大致有方向",
							learning_method_preference: "项目驱动学习",
							learning_pace_preference: "按项目里程碑推进",
							content_preference: ["代码实践", "项目案例"],
							need_guidance: "需要轻量提醒",
							knowledge_foundation: "软件工程基础",
							strengths: "工程实现",
							weaknesses: "大型项目实战经验",
							experience: "做过课程项目",
							short_term_goal: "完成 AI 功能模块",
							long_term_goal: "形成 AI 应用开发能力",
							weekly_available_time: "每周 8 小时",
							constraints: "时间有限",
						},
						defaulted_fields: [],
						question_md: "画像已生成，是否进入学习路径草案智能体？",
						question_box: {
							question: "画像已生成，下一步要进入学习路径草案智能体吗？",
							options: [],
						},
						text: "【基础学习画像总结】大三软件工程，当前以 AI 应用开发为主线。",
					},
					runTrace: [],
					activeStepId: null,
				},
			],
		}),
	});
	vi.stubGlobal("fetch", vi.fn());

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<GlobalAiWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	await waitFor(() => {
		expect(screen.getByLabelText("AI 基础画像对话")).toBeTruthy();
		expect(screen.getByRole("heading", { name: "基础画像" })).toBeTruthy();
	});
});

test("docks the expanded sprout recovery panel to the right edge", async () => {
	window.history.replaceState(
		{},
		"",
		"/sprout?session_id=session-recover-docked",
	);
	stubLoggedInAuth({
		"session-session-recover-docked": JSON.stringify({
			userUid: "user-1",
			savedAt: 1000,
			messages: [
				{
					id: "assistant-1",
					role: "assistant",
					content:
						"【基础学习画像总结】大三软件工程，当前以 AI 应用开发为主线。",
					status: "completed",
					timestamp: 1001,
					sessionMessage: {
						type: "basic_profile",
						stage: "generated",
						question_mode: "question_box",
						confirmed_info: {
							current_grade: "大三",
							major: "软件工程",
							learning_stage: "有基础",
							has_clear_goal: "大致有方向",
							learning_method_preference: "项目驱动学习",
							learning_pace_preference: "按项目里程碑推进",
							content_preference: ["代码实践", "项目案例"],
							need_guidance: "需要轻量提醒",
							knowledge_foundation: "软件工程基础",
							strengths: "工程实现",
							weaknesses: "大型项目实战经验",
							experience: "做过课程项目",
							short_term_goal: "完成 AI 功能模块",
							long_term_goal: "形成 AI 应用开发能力",
							weekly_available_time: "每周 8 小时",
							constraints: "时间有限",
						},
						defaulted_fields: [],
						question_md: "画像已生成，是否进入学习路径草案智能体？",
						question_box: {
							question: "画像已生成，下一步要进入学习路径草案智能体吗？",
							options: [],
						},
						text: "【基础学习画像总结】大三软件工程，当前以 AI 应用开发为主线。",
					},
					runTrace: [],
					activeStepId: null,
				},
			],
		}),
	});
	vi.stubGlobal("fetch", vi.fn());

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<GlobalAiWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	await waitFor(() => {
		expect(screen.getByLabelText("AI 基础画像对话")).toBeTruthy();
	});

	expect(
		screen
			.getByTestId("global-ai-widget-frame")
			.getAttribute("data-expanded-layout"),
	).toBe("docked");
	expect(
		(screen.getByTestId("global-ai-widget-shell") as HTMLDivElement).style
			.justifyContent,
	).toBe("flex-end");
});

function renderMascots(labels: string[]) {
	stubLoggedInAuth();
	window.sessionStorage.setItem("mutiagent-ai-widget-state", "WIDGET");
	const tree = (names: string[]) => (
		<AuthProvider>
			<AiWidgetProvider>
				{names.map((label) => (
					<PageAiMascot key={label} label={label} />
				))}
				<GlobalAiWidget />
			</AiWidgetProvider>
		</AuthProvider>
	);
	const { rerender } = render(tree(labels));
	return (names: string[]) => rerender(tree(names));
}

function mockMascotObserver() {
	const configure = vi.fn<(options?: IntersectionObserverInit) => void>();
	const observers = new Map<
		Element,
		(entry: IntersectionObserverEntry) => void
	>();
	vi.stubGlobal(
		"IntersectionObserver",
		class {
			constructor(
				private callback: (records: IntersectionObserverEntry[]) => void,
				options?: IntersectionObserverInit,
			) {
				configure(options);
			}

			observe(target: Element) {
				observers.set(target, (entry) => this.callback([entry]));
			}

			disconnect() {}
		},
	);
	const originalHitTest = Object.getOwnPropertyDescriptor(
		document,
		"elementFromPoint",
	);
	const hitTest = vi.fn();
	Object.defineProperty(document, "elementFromPoint", {
		configurable: true,
		value: hitTest,
	});
	onTestFinished(() => {
		if (originalHitTest)
			Object.defineProperty(document, "elementFromPoint", originalHitTest);
		else Reflect.deleteProperty(document, "elementFromPoint");
	});
	const rect = new DOMRect(10, 20, 40, 40);
	vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
		rect,
	);
	return {
		configure,
		hitTest,
		report(target: HTMLElement, hit: Element | null, intersectionRatio = 1) {
			const isIntersecting = intersectionRatio > 0;
			hitTest.mockReturnValue(hit);
			act(() =>
				observers.get(target)?.({
					target,
					isIntersecting,
					boundingClientRect: rect,
					intersectionRect: isIntersecting
						? new DOMRect(
								rect.x,
								rect.y,
								rect.width,
								rect.height * intersectionRatio,
							)
						: new DOMRect(),
					intersectionRatio,
					rootBounds: null,
					time: 0,
				}),
			);
		},
	};
}

const frame = () => screen.getByTestId("global-ai-widget-frame");
const globalButton = () =>
	screen.getByRole("button", { name: "打开 AI 学习助手" });
const mascotButton = (name: string) => screen.getByRole("button", { name });

async function collapseWidget() {
	fireEvent.keyDown(window, { key: "Escape" });
	await waitFor(() =>
		expect(
			screen.getByTestId("global-ai-widget-shell").dataset.widgetState,
		).toBe("WIDGET"),
	);
}

test("没有 IntersectionObserver 时保留全局入口", () => {
	vi.stubGlobal("IntersectionObserver", undefined);
	renderMascots(["页面角色"]);
	expect(mascotButton("页面角色")).toBeTruthy();
	expect(frame().dataset.yield).toBeUndefined();
	expect(globalButton()).toBeTruthy();
});

test("等待观察结果，角色被固定导航遮挡时保留全局入口，命中角色子元素时让位并转移焦点", () => {
	const observer = mockMascotObserver();
	renderMascots(["页面角色"]);
	const mascot = mascotButton("页面角色");
	const navigation = document.createElement("nav");
	navigation.style.position = "fixed";

	const opener = globalButton();
	expect(frame().dataset.yield).toBeUndefined();
	opener.focus();
	observer.report(mascot, navigation);
	expect(observer.hitTest).toHaveBeenCalledWith(30, 40);
	expect(frame().dataset.yield).toBeUndefined();
	expect(document.activeElement).toBe(opener);

	observer.report(mascot, mascot.firstElementChild);
	expect(frame().dataset.yield).toBe("page-mascot");
	expect(frame().hidden).toBe(true);
	expect(frame().style.pointerEvents).toBe("none");
	expect(document.activeElement).toBe(mascot);

	observer.report(mascot, null, 0);
	expect(frame().dataset.yield).toBeUndefined();
	expect(globalButton()).toBe(opener);
});

test("角色从固定导航后滑出时，可见比例增加后全局入口让位", () => {
	const observer = mockMascotObserver();
	renderMascots(["页面角色"]);
	const mascot = mascotButton("页面角色");
	const navigation = document.createElement("nav");
	navigation.style.position = "fixed";
	const opener = globalButton();

	expect(observer.configure).toHaveBeenCalledWith({
		threshold: [0, 0.25, 0.5, 0.75, 1],
	});
	observer.report(mascot, navigation, 0.25);
	expect(frame().dataset.yield).toBeUndefined();
	expect(globalButton()).toBe(opener);

	observer.report(mascot, mascot, 0.75);
	expect(frame().dataset.yield).toBe("page-mascot");
	expect(frame().hidden).toBe(true);
});

test("全局按钮没有焦点时，让位不抢焦点", () => {
	const observer = mockMascotObserver();
	renderMascots(["页面角色"]);
	const mascot = mascotButton("页面角色");
	observer.report(mascot, mascot);
	expect(frame().dataset.yield).toBe("page-mascot");
	expect(document.activeElement).toBe(document.body);
});

test.each([
	"可见",
	"离开视口",
	"被遮挡",
	"无法聚焦",
	"已卸载",
])("收起时根据原触发角色的状态恢复焦点（%s）", async (sourceState) => {
	const observer = mockMascotObserver();
	const update = renderMascots(["先登记的角色", "打开对话的角色"]);
	const alternative = mascotButton("先登记的角色");
	const opener = mascotButton("打开对话的角色");
	observer.report(opener, opener);
	opener.focus();
	fireEvent.click(opener);
	expect(screen.getByTestId("global-ai-widget-shell").dataset.widgetState).toBe(
		"EXPANDED",
	);
	expect(document.activeElement).not.toBe(opener);

	observer.report(alternative, alternative);
	if (sourceState === "离开视口") observer.report(opener, null, 0);
	if (sourceState === "被遮挡") observer.report(opener, alternative);
	if (sourceState === "无法聚焦") opener.setAttribute("disabled", "");
	if (sourceState === "已卸载") update(["先登记的角色"]);

	await collapseWidget();
	expect(frame().dataset.yield).toBe("page-mascot");
	expect(document.activeElement).toBe(
		sourceState === "可见" ? opener : alternative,
	);
});

test("打开对话的页面角色卸载且没有其他可见角色时，焦点回到全局入口", async () => {
	const observer = mockMascotObserver();
	const update = renderMascots(["页面角色"]);
	const opener = mascotButton("页面角色");
	observer.report(opener, opener);
	opener.focus();
	fireEvent.click(opener);
	update([]);

	await collapseWidget();
	expect(frame().dataset.yield).toBeUndefined();
	expect(document.activeElement).toBe(globalButton());
});

/** 页面里有 AI 角色，但对话是由另一个按钮打开的：变形起点和触发控件不是同一个。 */
async function openFromPageButton() {
	const waapi = installFakeWebAnimations();
	onTestFinished(() => {
		cleanup();
		waapi.restore();
		motionBudget.reset();
	});
	const observer = mockMascotObserver();
	stubLoggedInAuth();
	// 对话打开后会读草案：不拦的话会打到本机后端，被 401 登出。
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => new Response("{}", { status: 404 })),
	);
	window.sessionStorage.setItem("mutiagent-ai-widget-state", "WIDGET");
	render(
		<AuthProvider>
			<AiWidgetProvider>
				<WidgetControls />
				<PageAiMascot label="页面角色" />
				<GlobalAiWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);
	const mascot = mascotButton("页面角色");
	observer.report(mascot, mascot);
	const opener = screen.getByRole("button", { name: "expanded" });
	opener.focus();
	fireEvent.click(opener);
	await act(async () => waapi.finishAll());
	screen.getByLabelText("发送给 AI 的消息").focus();
	fireEvent.keyDown(window, { key: "Escape" });
	expect(screen.getByTestId("global-ai-widget-shell").dataset.widgetState).toBe(
		"EXPANDED",
	);
	const finish = async () => {
		await act(async () => waapi.finishAll());
		await waitFor(() =>
			expect(
				screen.getByTestId("global-ai-widget-shell").dataset.widgetState,
			).toBe("WIDGET"),
		);
	};
	return { opener, finish };
}

test("由页面按钮打开的对话，收起时焦点回到那个按钮，不停在页面角色上", async () => {
	const { opener, finish } = await openFromPageButton();
	expect(document.activeElement).toBe(opener);
	await finish();
	expect(document.activeElement).toBe(opener);
});

test("收起动画途中焦点移到了页面别的控件，播完不抢回来", async () => {
	const { finish } = await openFromPageButton();
	const next = screen.getByRole("button", { name: "center" });
	next.focus();
	await finish();
	expect(document.activeElement).toBe(next);
});
