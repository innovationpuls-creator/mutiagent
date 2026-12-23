import {
	cleanup,
	render,
	renderHook,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const initialize = vi.fn();
const renderSvg = vi.fn(async () => ({
	svg: "<svg data-testid='diagram'></svg>",
}));
const factory = vi.fn(() => ({ default: { initialize, render: renderSvg } }));
vi.mock("mermaid", () => factory());

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

describe("mermaid 按需加载", () => {
	it("没有图的正文不加载 mermaid；有图时加载一次并画出来", async () => {
		const { MarkdownRenderer } = await import("../MarkdownRenderer");
		render(<MarkdownRenderer content={"# 标题\n\n正文"} enableMermaid />);
		await new Promise((r) => setTimeout(r, 0));
		expect(initialize).not.toHaveBeenCalled();

		render(
			<MarkdownRenderer
				content={"```mermaid\ngraph TD; A-->B\n```"}
				enableMermaid
			/>,
		);
		await waitFor(() => expect(renderSvg).toHaveBeenCalledTimes(1));
		await waitFor(() =>
			expect(
				document.querySelector("svg[data-testid='diagram']"),
			).not.toBeNull(),
		);
		render(
			<MarkdownRenderer
				content={"```mermaid\ngraph TD; C-->D\n```"}
				enableMermaid
			/>,
		);
		await waitFor(() => expect(renderSvg).toHaveBeenCalledTimes(2));
		expect(initialize).toHaveBeenCalledTimes(1);
		expect(screen.queryByText("Loading diagram...")).toBeNull();
	});

	it("第一次没加载成功：先显示源码，之后再画图会重新加载", async () => {
		vi.resetModules();
		vi.spyOn(console, "warn").mockImplementation(() => undefined);
		initialize.mockClear();
		// 初始化抛错和代码块取不到走的是同一个被拒绝的 Promise。
		initialize.mockImplementationOnce(() => {
			throw new Error("断网");
		});
		const { useMermaid } = await import("./useMermaid");
		const { result } = renderHook(() => useMermaid());
		expect(await result.current.renderDiagram("graph TD")).toContain(
			"mermaid-error",
		);
		expect(await result.current.renderDiagram("graph TD")).toContain("<svg");
	});
});
