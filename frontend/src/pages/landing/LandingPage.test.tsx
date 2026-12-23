import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HERO_TITLE, LandingPage } from "./LandingPage";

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
				name: HERO_TITLE,
			}),
		).toBeTruthy();
		expect(hrefOf(/开始学习/)).toBe("/login?mode=register");
		expect(hrefOf("我已有账号")).toBe("/login");
		expect(hrefOf("登录")).toBe("/login");
	});

	it("学生已登录：直接进学习，不再显示登录", () => {
		auth.user = { role: "student" };
		renderPage();
		expect(hrefOf(/进入学习/)).toBe("/sprout");
		expect(screen.queryByRole("link", { name: "我已有账号" })).toBeNull();
	});

	it("管理员已登录：进管理端", () => {
		auth.user = { role: "admin" };
		renderPage();
		expect(hrefOf(/进入学习/)).toBe("/admin/programs");
	});

	it("五个阶段的真实界面都在弧上，截图都有替代文字", () => {
		renderPage();
		const arc = screen.getByRole("list", { name: "五个阶段的真实界面" });
		expect(arc.querySelectorAll("li")).toHaveLength(5);
		for (const name of ["萌芽", "繁枝", "叶茂", "成林", "成森"]) {
			expect(
				screen.getByRole("img", { name: new RegExp(`^${name}·`) }),
			).toBeTruthy();
		}
		expect(screen.getByRole("img", { name: /逐步动画/ })).toBeTruthy();
	});
});
