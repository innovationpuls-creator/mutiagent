import { describe, expect, it } from "vitest";
import {
	extractDisplayFormula,
	extractFirstParagraph,
	removeParagraph,
} from "./leafMarkdownScan";

describe("自然段边界", () => {
	it("标题、列表能打断自然段，标题后的正文自成一段", () => {
		expect(extractFirstParagraph("正文。\n### 例子\n例题。")).toBe("正文。");
		expect(extractFirstParagraph("第一段\n- 列表项")).toBe("第一段");
		expect(extractFirstParagraph("- 定义\n### 解释\n正文。")).toBe("正文。");
	});

	it("删除时只删那一段，不连带标题或列表", () => {
		expect(removeParagraph("正文。\n### 例子\n例题。", "正文。")).toBe(
			"### 例子\n例题。",
		);
		expect(removeParagraph("第一段\n- 列表项", "第一段")).toBe("- 列表项");
	});

	it("# 后没有空格的是正文，info 里含反引号的不是围栏", () => {
		expect(extractFirstParagraph("## 核心概念\n\n#话题是标签。")).toBe(
			"#话题是标签。",
		);
		expect(extractFirstParagraph("```bad`info\n\n正文。")).toBe("```bad`info");
	});
});

describe("拿掉首段后正文要读得通", () => {
	it("紧跟粗体小标题的段不删，免得留下空的小标题", () => {
		const markdown =
			"## 核心概念\n\n**2. 对数的定义**\n\n定义句。\n\n**3. 下一条**";
		expect(extractFirstParagraph(markdown)).toBe("定义句。");
		expect(removeParagraph(markdown, "定义句。")).toBe(markdown);
	});

	it("以粗体编号开头的段不删，免得编号缺一项", () => {
		const markdown =
			"## 核心概念\n\n**1. 定义。** 正文。\n\n**2. 性质。** 正文。";
		expect(removeParagraph(markdown, "**1. 定义。** 正文。")).toBe(markdown);
	});
});

describe("引出列表的段", () => {
	it("以冒号结尾的段不放首屏，取下一个自然段", () => {
		expect(
			extractFirstParagraph("## 核心概念\n\n有三件事：\n\n- 一\n\n后文。"),
		).toBe("后文。");
	});
});

describe("核心概念范围", () => {
	it("三级标题也算，标题必须正好是核心概念", () => {
		expect(
			extractFirstParagraph("## 概览\n\n导读。\n\n### 核心概念\n\n正文。"),
		).toBe("正文。");
		expect(
			extractFirstParagraph(
				"## 核心概念拓展\n\n拓展内容。\n\n## 核心概念：\n\n定义。",
			),
		).toBe("定义。");
	});

	it("导读和核心概念里有同一句时，删的是核心概念里那一句", () => {
		const markdown = "同一句。\n\n## 核心概念\n\n同一句。\n\n后文。";
		expect(extractFirstParagraph(markdown)).toBe("同一句。");
		expect(removeParagraph(markdown, "同一句。")).toBe(
			"同一句。\n\n## 核心概念\n\n后文。",
		);
	});
});

describe("展示公式", () => {
	it("未闭合的公式不吞后面的内容", () => {
		const markdown = "导读。\n\n$$\n坏公式\n\n## 核心概念\n\n正文。";
		expect(extractFirstParagraph(markdown)).toBe("正文。");
	});

	it("跳过空公式，取下一个", () => {
		expect(extractDisplayFormula("$$\n$$\n\n$$x$$")).toBe("x");
		expect(extractDisplayFormula("$$ 2^5 = 32 $$")).toBe("2^5 = 32");
	});
});
