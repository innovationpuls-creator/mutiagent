import { render, screen } from "@testing-library/react";
import { Suspense } from "react";
import { describe, expect, it, vi } from "vitest";
import { lazyPage } from "./lazyPage";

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
});
