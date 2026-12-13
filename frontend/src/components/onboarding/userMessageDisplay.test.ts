import { describe, expect, it } from "vitest";
import { toUserFacingMessage } from "./userMessageDisplay";

describe("toUserFacingMessage", () => {
	it("keeps ordinary messages unchanged", () => {
		expect(toUserFacingMessage("帮我生成大纲")).toBe("帮我生成大纲");
	});

	it("hides the machine-readable block kept in older chat history", () => {
		const legacy = [
			"帮我生成《算法》第一章的教学内容。",
			"",
			"[LEAF_RESOURCE_GENERATION]",
			"course_node_id: c1",
			"source_section_ids: 1.1",
			"[/LEAF_RESOURCE_GENERATION]",
		].join("\n");
		const visible = toUserFacingMessage(legacy);
		expect(visible).toBe("帮我生成《算法》第一章的教学内容。");
		expect(visible).not.toContain("LEAF_RESOURCE_GENERATION");
	});
});
