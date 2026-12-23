import { describe, expect, it } from "vitest";
import { cleanLeafMarkdown } from "./leafMarkdownClean";

describe("cleanLeafMarkdown", () => {
	it("去掉一级标题和重复的小标题，步骤行和整行粗体按原规则整理", () => {
		const cleaned = cleanLeafMarkdown(
			[
				"# 1.1 小节",
				"",
				"## 核心概念",
				"**核心概念**",
				"正文",
				"### 第一步：### 看作者",
				"**2. 对数的定义**",
			].join("\n"),
		);
		expect(cleaned).toBe(
			["## 核心概念", "正文", "第一步：看作者", "### 2. 对数的定义"].join("\n"),
		);
	});

	it.each(["```", "~~~", "````"])("%s 代码块里的内容原样保留", (fence) => {
		const code = [
			"先看代码。",
			"",
			`${fence}python`,
			"# 关键：这里开始循环",
			"## 初始化",
			"## 初始化",
			"# 第一步：读入",
			"**kwargs**",
			"```".length < fence.length ? "```" : "",
			"# 收尾",
			fence,
		].join("\n");
		expect(cleanLeafMarkdown(code)).toBe(code);
	});

	it("代码块后面的一级标题仍会去掉", () => {
		expect(cleanLeafMarkdown("```\n# 注释\n```\n# 标题\n正文")).toBe(
			"```\n# 注释\n```\n正文",
		);
	});
});
