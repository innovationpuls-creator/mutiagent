import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { Link, Outlet } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { seedAuth } from "./test/modelConfigHarness";

/** 分包能不能取到，由每条测试决定。 */
const chunk = vi.hoisted(() => ({ ready: true, throws: false }));
vi.mock("./lib/lazyPage", async (original) => {
	const real = await original<typeof import("./lib/lazyPage")>();
	return {
		...real,
		lazyPage: ((load) =>
			real.lazyPage(async () => {
				const component = await load();
				if (!chunk.ready && String(component).includes("繁枝内容"))
					throw new TypeError("Failed to fetch dynamically imported module");
				return component;
			})) as typeof real.lazyPage,
	};
});
vi.mock("./pages/SproutPage", () => ({
	SproutPage: () => <p>萌芽内容</p>,
}));
vi.mock("./pages/branch/BranchPage", () => ({
	BranchPage: () => <p>繁枝内容</p>,
}));
vi.mock("./pages/canopy/CanopyPage", () => ({
	CanopyPage: () => {
		if (chunk.throws) throw new Error("render boom");
		return <p>成森内容</p>;
	},
}));
vi.mock("./components/onboarding/GlobalAiWidget", () => ({
	GlobalAiWidget: () => null,
}));
vi.mock("./components/layout/MainLayout", () => ({
	MainLayout: () => (
		<div>
			<Link to="/sprout">去萌芽</Link>
			<Link to="/branch">去繁枝</Link>
			<Link to="/canopy">去成森</Link>
			<Outlet />
		</div>
	),
}));

const PAGE = '<script type="module" src="/assets/index-new.js"></script>';
let router: ReturnType<typeof import("./App").createAppRouter>;
const reload = vi.fn();

beforeEach(() => {
	chunk.ready = true;
	chunk.throws = false;
	reload.mockReset();
	seedAuth("student");
	window.sessionStorage.clear();
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	const NativeRequest = globalThis.Request;
	vi.stubGlobal(
		"Request",
		class extends NativeRequest {
			constructor(input: RequestInfo | URL, init?: RequestInit) {
				super(input, { ...init, signal: undefined });
			}
		},
	);
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => new Response(PAGE)),
	);
	window.history.replaceState({}, "", "/sprout");
	const location = window.location;
	vi.stubGlobal(
		"location",
		// jsdom 的 reload 不可替换：用空对象代理，其余属性读真的。
		new Proxy({} as Location, {
			get: (_, key) => {
				if (key === "reload") return reload;
				const value = Reflect.get(location, key, location);
				return typeof value === "function" ? value.bind(location) : value;
			},
		}),
	);
});
afterEach(() => {
	router.dispose();
	cleanup();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	window.history.replaceState({}, "", "/");
});

/** 取到过的页面代码存在模块里：每条测试重新加载一份应用。 */
async function open() {
	vi.resetModules();
	const { App, createAppRouter } = await import("./App");
	const { AuthProvider } = await import("./contexts/AuthContext");
	router = createAppRouter();
	render(
		<AuthProvider>
			<App router={router} />
		</AuthProvider>,
	);
	await screen.findByText("萌芽内容");
}
const goTo = (name: string) =>
	act(async () => {
		fireEvent.click(screen.getByRole("link", { name }));
	});
const offline = () =>
	vi.mocked(fetch).mockRejectedValue(new TypeError("Failed to fetch"));

describe("页面打不开时", () => {
	it("断网：中文说明，导航还在；恢复后再点就能打开", async () => {
		await open();
		chunk.ready = false;
		offline();
		await goTo("去繁枝");
		expect(await screen.findByText("页面没有加载成功")).toBeTruthy();
		expect(screen.getByRole("button", { name: "重新加载" })).toBeTruthy();
		expect(screen.queryByText(/Unexpected Application Error/)).toBeNull();
		expect(reload).not.toHaveBeenCalled();
		chunk.ready = true;
		await goTo("去繁枝");
		expect(await screen.findByText("繁枝内容")).toBeTruthy();
	});

	it("断网时点重新加载不离开当前页，连上后才刷新", async () => {
		await open();
		chunk.ready = false;
		offline();
		await goTo("去繁枝");
		const button = await screen.findByRole("button", { name: "重新加载" });
		await act(async () => {
			fireEvent.click(button);
		});
		expect(await screen.findByText(/连不上服务器/)).toBeTruthy();
		expect(reload).not.toHaveBeenCalled();
		vi.mocked(fetch).mockImplementation(async () => new Response(PAGE));
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "重新加载" }));
		});
		await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
	});

	it("服务器连得上：自动刷新一次；刷新后还是打不开就停在说明页", async () => {
		await open();
		chunk.ready = false;
		await goTo("去繁枝");
		await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
		await goTo("去萌芽");
		await goTo("去繁枝");
		expect(await screen.findByText("页面没有加载成功")).toBeTruthy();
		expect(reload).toHaveBeenCalledTimes(1);
	});

	it("页面渲染出错：同一个说明页，不自动刷新，换页后恢复", async () => {
		await open();
		chunk.throws = true;
		await goTo("去成森");
		expect(await screen.findByText("页面显示出错")).toBeTruthy();
		expect(screen.getByRole("button", { name: "重新加载" })).toBeTruthy();
		expect(reload).not.toHaveBeenCalled();
		await goTo("去萌芽");
		expect(await screen.findByText("萌芽内容")).toBeTruthy();
	});
});
