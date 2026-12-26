import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useLayoutEffect } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { LeafComposedSection, LeafSection } from "../../types/leaf";
import { LeafContent } from "./LeafContent";

afterEach(cleanup);

const TITLE = "LCEL 表达式基础";
const FIRST_COVER = "https://img.example.test/first.jpg";
const SECOND_COVER = "https://img.example.test/second.jpg";
const FALLBACK_PREFIX = "data:image/svg+xml;utf8,";

const section: LeafSection = {
	section_id: "1.1",
	parent_section_id: "1",
	depth: 2,
	title: "学习目标",
	order_index: 1,
	description: "",
	key_knowledge_points: [],
	source_textbook_id: "",
	source_textbook_title: "",
	source_section_ids: [],
	source_section_titles: [],
	source_content_chars: 0,
};

function composed(coverUrl: string): LeafComposedSection {
	return {
		section_id: "1.1",
		parent_section_id: "1",
		title: "学习目标",
		markdown: "",
		generated_at: "2026-06-06T00:00:00Z",
		blocks: [
			{
				type: "video",
				brief_id: "video_1",
				title: "导入视频",
				purpose: "建立直觉",
				status: "available",
				videos: [
					{
						title: TITLE,
						url: "https://video.example.test/watch",
						cover_url: coverUrl,
						cover_status: "provided",
						source: "youtube",
					},
				],
			},
		],
	};
}

function content(coverUrl: string) {
	return (
		<LeafContent
			section={section}
			composedSection={composed(coverUrl)}
			sectionResourceError={null}
		/>
	);
}

/** 布局效果在提交内执行，早于任何挂载后的 useEffect：固定“图片先报错”的顺序。 */
function FailCoverOnMount() {
	useLayoutEffect(() => {
		document.querySelector("img")?.dispatchEvent(new Event("error"));
	}, []);
	return null;
}

function coverSrc() {
	return screen.getByAltText(TITLE).getAttribute("src") ?? "";
}

describe("LeafContent 视频封面", () => {
	it("挂载效果执行前图片就加载失败，仍保留本地封面", () => {
		render(
			<>
				{content(FIRST_COVER)}
				<FailCoverOnMount />
			</>,
		);

		expect(coverSrc().startsWith(FALLBACK_PREFIX)).toBe(true);
	});

	it("失败后换了新的封面地址会重新尝试", () => {
		const view = render(content(FIRST_COVER));
		fireEvent.error(screen.getByAltText(TITLE));

		view.rerender(content(SECOND_COVER));

		expect(coverSrc()).toBe(SECOND_COVER);
		fireEvent.error(screen.getByAltText(TITLE));
		expect(coverSrc().startsWith(FALLBACK_PREFIX)).toBe(true);
	});

	it("本地封面也加载失败时不再换回远程地址", () => {
		render(content(FIRST_COVER));
		fireEvent.error(screen.getByAltText(TITLE));
		const fallback = coverSrc();

		fireEvent.error(screen.getByAltText(TITLE));

		expect(coverSrc()).toBe(fallback);
	});
});
