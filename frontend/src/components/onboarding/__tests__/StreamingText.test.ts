import { describe, expect, test } from "vitest";
import { splitMarkdownBlocks } from "../StreamingText";

describe("splitMarkdownBlocks", () => {
	test("splits paragraphs on blank lines", () => {
		expect(splitMarkdownBlocks("a\n\nb\n\n\nc")).toEqual(["a", "b", "c"]);
	});

	test("keeps blank lines inside a fenced code block", () => {
		const text =
			"前言\n\n```python\nimport os\n\n\ndef f():\n    pass\n```\n\n结尾";
		const blocks = splitMarkdownBlocks(text);
		expect(blocks).toHaveLength(3);
		expect(blocks[1]).toBe("```python\nimport os\n\n\ndef f():\n    pass\n```");
	});

	test("an unclosed fence stays one trailing block while streaming", () => {
		const blocks = splitMarkdownBlocks("```py\na = 1\n\nb = 2");
		expect(blocks).toEqual(["```py\na = 1\n\nb = 2"]);
	});
});
