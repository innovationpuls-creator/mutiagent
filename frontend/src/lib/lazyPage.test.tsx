import { render, screen } from "@testing-library/react";
import { Suspense } from "react";
import { describe, expect, it, vi } from "vitest";
import { ErrorBoundary } from "../components/ui/ErrorBoundary";
import { lazyPage, PageLoadError } from "./lazyPage";

describe("lazyPage", () => {
	it("代码已经在手上时同步渲染，不经过占位", async () => {
		const Page = lazyPage<{ name: string }>(async () => ({ name }) => (
			<p>{name}</p>
		));
		expect(Page.loaded()).toBe(false);
		await Page.preload();
		expect(Page.loaded()).toBe(true);
		render(
			<Suspense fallback="加载中">
				<Page name="叶茂" />
			</Suspense>,
		);
		expect(screen.getByText("叶茂")).toBeTruthy();
	});

	it("只取一次；失败后可以重取", async () => {
		const load = vi
			.fn<() => Promise<() => null>>()
			.mockRejectedValueOnce(new Error("断网"))
			.mockResolvedValue(() => null);
		const Page = lazyPage(load);
		await expect(Page.preload()).rejects.toThrow("断网");
		await Promise.all([Page.preload(), Page.preload()]);
		expect(load).toHaveBeenCalledTimes(2);
	});

	it("打不开时抛出 PageLoadError；清掉这次失败后再打开会重新取", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		const load = vi
			.fn<() => Promise<() => JSX.Element>>()
			.mockRejectedValueOnce(new Error("断网"))
			.mockResolvedValue(() => <p>叶茂</p>);
		const Page = lazyPage(load);
		const failures: unknown[] = [];
		const page = (visit: string) => (
			<ErrorBoundary
				resetKey={visit}
				fallback={(error) => {
					failures.push(error);
					return "打不开";
				}}
			>
				<Suspense fallback="加载中">
					<Page />
				</Suspense>
			</ErrorBoundary>
		);
		const { rerender } = render(page("1"));
		expect(await screen.findByText("打不开")).toBeTruthy();
		expect(failures[0]).toBeInstanceOf(PageLoadError);
		// 停在错误页时不会自己反复重取。
		expect(load).toHaveBeenCalledTimes(1);
		rerender(page("2"));
		expect(await screen.findByText("叶茂")).toBeTruthy();
	});

	it("样式没取到时不再重取：第二次会得到没有样式的页面", async () => {
		const load = vi
			.fn<() => Promise<() => null>>()
			.mockRejectedValueOnce(
				new Error("Unable to preload CSS for /assets/a.css"),
			)
			.mockResolvedValue(() => null);
		const Page = lazyPage(load);
		await expect(Page.preload()).rejects.toThrow("CSS");
		await expect(Page.preload()).rejects.toThrow("CSS");
		expect(Page.loaded()).toBe(false);
	});
});
