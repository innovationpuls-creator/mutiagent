import { describe, expect, it } from "vitest";
import { buildLeafGenerationPrompt } from "../../pages/leaf/leafPrompt";
import { toUserFacingMessage } from "./userMessageDisplay";

describe("toUserFacingMessage", () => {
	it("keeps ordinary messages unchanged", () => {
		expect(toUserFacingMessage("帮我生成大纲")).toBe("帮我生成大纲");
	});

	it("hides the machine-readable block from the leaf generation prompt", () => {
		const prompt = buildLeafGenerationPrompt(
			{ course_node_id: "c1", course_or_chapter_theme: "算法" } as never,
			{
				section_id: "1",
				title: "第一章",
				source_textbook_id: "t1",
				source_textbook_title: "教材",
				source_section_ids: ["1.1"],
				source_section_titles: ["小节"],
				source_content_chars: 10,
			},
		);
		const visible = toUserFacingMessage(prompt);
		expect(visible).toBe("帮我生成《算法》第一章的教学内容。");
		expect(visible).not.toContain("LEAF_RESOURCE_GENERATION");
		expect(visible).not.toContain("source_section_ids");
	});
});
