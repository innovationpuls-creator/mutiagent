import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MarkdownRenderer } from "./MarkdownRenderer";

afterEach(cleanup);

const labels = () =>
	[...document.querySelectorAll(".code-block-lang")].map(
		(node) => node.textContent,
	);

describe("MarkdownRenderer code blocks", () => {
	it('代码块标题和复制按钮用中文，纯文本块写"文本"', () => {
		render(
			<MarkdownRenderer
				content={
					"```text\na -> b\n```\n\n```python\nprint(1)\n```\n\n```\nx\n```"
				}
			/>,
		);
		expect(labels()).toEqual(["文本", "python", "代码"]);
		expect(screen.getAllByRole("button", { name: "复制代码" })).toHaveLength(3);
		expect(screen.queryByText("COPY")).toBeNull();
	});
});
