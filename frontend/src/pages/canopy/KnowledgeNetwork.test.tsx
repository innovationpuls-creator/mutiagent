import { cleanup, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import type { PositionedCourse } from "./canopyLayout";
import { KnowledgeNetwork } from "./KnowledgeNetwork";

afterEach(cleanup);

const node = (id: string, gradeLabel: string, x: number): PositionedCourse => ({
	id,
	title: `课程${id}`,
	grade: gradeLabel === "大一" ? "year_1" : "year_2",
	status: "completed",
	description: "",
	prerequisite_ids: [],
	gradeLabel,
	x,
	y: 100,
});

const gradeLabels = (courses: PositionedCourse[]) => {
	const { container } = render(
		<MemoryRouter>
			<KnowledgeNetwork courses={courses} />
		</MemoryRouter>,
	);
	return [...container.querySelectorAll(".node-meta")].map(
		(text) => text.textContent,
	);
};

describe("KnowledgeNetwork", () => {
	it("只有一个年级时节点下不重复写年级；跨年级时写明", () => {
		expect(
			gradeLabels([node("a", "大一", 100), node("b", "大一", 300)]),
		).toEqual([]);
		cleanup();
		expect(
			gradeLabels([node("a", "大一", 100), node("b", "大二", 300)]),
		).toEqual(["大一", "大二"]);
	});

	it("不再在课程节点上画资源质量徽标", () => {
		const { container } = render(
			<MemoryRouter>
				<KnowledgeNetwork courses={[node("a", "大一", 100)]} />
			</MemoryRouter>,
		);
		expect(
			container.querySelector(".course-node text:not(.node-text)"),
		).toBeNull();
	});
});
