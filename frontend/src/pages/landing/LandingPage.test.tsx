import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LandingPage } from "./LandingPage";

const auth = vi.hoisted(() => ({
	user: null as null | { role: "student" | "admin" },
}));
vi.mock("../../contexts/AuthContext", () => ({
	useAuth: () => ({ user: auth.user }),
}));

// jsdom 没有 IntersectionObserver（滚到才出现的区块、自动轮播都用它）
beforeEach(() => {
	vi.stubGlobal(
		"IntersectionObserver",
		class {
			constructor(
				private cb: (entries: { isIntersecting: boolean }[]) => void,
			) {}
			// 一观察就当作已经靠近视口：第一屏以下的区块随即挂载
			observe() {
				this.cb([{ isIntersecting: true }]);
			}
			unobserve() {}
			disconnect() {}
		},
	);
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	auth.user = null;
});

const renderPage = () =>
	render(
		<MemoryRouter>
			<LandingPage />
		</MemoryRouter>,
	);

const hrefOf = (name: RegExp | string) =>
	screen.getAllByRole("link", { name })[0].getAttribute("href");

describe("首页", () => {
	it("没登录：主按钮去注册，另一个去登录", () => {
		renderPage();
		expect(
			screen.getByRole("heading", {
				level: 1,
				name: "说出你想成为谁，一整年的课替你排好。",
			}),
		).toBeTruthy();
		expect(hrefOf(/开始学习/)).toBe("/login?mode=register");
		expect(hrefOf("已有账号，登录")).toBe("/login");
		expect(hrefOf("登录")).toBe("/login");
	});

	it("学生已登录：直接进学习，不再显示登录", () => {
		auth.user = { role: "student" };
		renderPage();
		expect(hrefOf(/进入学习/)).toBe("/sprout");
		expect(screen.queryByRole("link", { name: "已有账号，登录" })).toBeNull();
	});

	it("管理员已登录：进管理端", () => {
		auth.user = { role: "admin" };
		renderPage();
		expect(hrefOf(/进入学习/)).toBe("/admin/programs");
	});

	it("五个阶段和三个智能体都列出，截图都有替代文字", () => {
		renderPage();
		expect(screen.getAllByRole("tab")).toHaveLength(5);
		expect(screen.getByRole("heading", { name: "画像智能体" })).toBeTruthy();
		expect(screen.getByRole("heading", { name: "检索智能体" })).toBeTruthy();
		expect(screen.getByRole("heading", { name: "路径智能体" })).toBeTruthy();
		expect(screen.getByRole("img", { name: /萌芽学习首页/ })).toBeTruthy();
	});
});
