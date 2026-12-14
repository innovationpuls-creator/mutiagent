import { act, render, screen } from "@testing-library/react";
import { lazy, Suspense, startTransition } from "react";
import {
	MemoryRouter,
	type NavigateFunction,
	Route,
	Routes,
	useNavigate,
} from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { MainLayout } from "./MainLayout";

vi.mock("../ui/Navbar", () => ({ Navbar: () => <nav aria-label="主导航" /> }));
vi.mock("./IcpFilingLink", () => ({ IcpFilingLink: () => null }));

function page(name: string) {
	return <h1>{name}</h1>;
}

/** 像按需加载的页面那样：第一次渲染时挂起，200ms 后模块到达。 */
const LazyB = lazy(
	() =>
		new Promise<{ default: () => JSX.Element }>((resolve) =>
			setTimeout(() => resolve({ default: () => page("页面 B") }), 200),
		),
);

describe("MainLayout 路由切换", () => {
	it("按需加载的页面还没到就再次跳转，最终显示最后一次跳转的页面", async () => {
		let navigate: NavigateFunction = () => undefined;
		function Capture() {
			navigate = useNavigate();
			return null;
		}
		render(
			<MemoryRouter initialEntries={["/a"]}>
				<Capture />
				<Suspense fallback={<p>加载中</p>}>
					<Routes>
						<Route element={<MainLayout />}>
							<Route path="/a" element={page("页面 A")} />
							<Route path="/b" element={<LazyB />} />
							<Route path="/c" element={page("页面 C")} />
						</Route>
					</Routes>
				</Suspense>
			</MemoryRouter>,
		);
		expect(screen.getByRole("heading", { name: "页面 A" })).toBeTruthy();

		// 第一次跳转后旧页面开始退场；退场还没结束就第二次跳转。
		// 与应用一致：路由更新走 transition（v7_startTransition）。
		act(() => startTransition(() => navigate("/b")));
		await act(async () => {
			await new Promise((r) => setTimeout(r, 20));
		});
		act(() => startTransition(() => navigate("/c")));
		await act(async () => {
			await new Promise((r) => setTimeout(r, 1500));
		});

		expect(screen.getByRole("heading", { name: "页面 C" })).toBeTruthy();
		expect(screen.queryByRole("heading", { name: "页面 B" })).toBeNull();
		expect(screen.queryByRole("heading", { name: "页面 A" })).toBeNull();
	});
});
