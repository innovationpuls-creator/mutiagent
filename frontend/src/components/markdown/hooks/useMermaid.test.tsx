import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const initialize = vi.fn();
const renderSvg = vi.fn(async () => ({
	svg: "<svg data-testid='diagram'></svg>",
}));
const factory = vi.fn(() => ({ default: { initialize, render: renderSvg } }));
vi.mock("mermaid", () => factory());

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
});
