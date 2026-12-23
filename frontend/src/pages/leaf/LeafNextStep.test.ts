import { describe, expect, it } from "vitest";
import type { LeafSection } from "../../types/leaf";
import { nextSectionInChapter } from "./LeafNextStep";

const section = (
	section_id: string,
	parent_section_id: string | null,
	order_index: number,
): LeafSection => ({
	section_id,
	parent_section_id,
	depth: parent_section_id ? 2 : 1,
	title: section_id,
	order_index,
	description: "",
	key_knowledge_points: [],
	source_textbook_id: "",
	source_textbook_title: "",
	source_section_ids: [],
	source_section_titles: [],
	source_content_chars: 0,
});

const sections = [
	section("1", null, 1),
	section("1.2", "1", 2),
	section("1.1", "1", 1),
	section("2", null, 2),
	section("2.1", "2", 1),
];

describe("nextSectionInChapter", () => {
	it("按顺序取同一章里的下一节", () => {
		expect(nextSectionInChapter(sections, sections[2])?.section_id).toBe("1.2");
	});
	it("一章的最后一节没有下一节（去做章节测验），不跨到下一章", () => {
		expect(nextSectionInChapter(sections, sections[1])).toBeNull();
	});
});
