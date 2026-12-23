import { cleanup, render, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import type { CanopyCourseNode } from "../../types/canopy";
import { KnowledgeNetwork } from "./KnowledgeNetwork";

afterEach(cleanup);

const node = (id: string, gradeLabel: string): CanopyCourseNode => ({
	id,
	title: `课程${id}`,
	grade: gradeLabel === "大一" ? "year_1" : "year_2",
	status: "completed",
	description: "",
	prerequisite_ids: [],
});

const gradeLabels = (courses: CanopyCourseNode[]) => {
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
		expect(gradeLabels([node("a", "大一"), node("b", "大一")])).toEqual([]);
		cleanup();
		expect(gradeLabels([node("a", "大一"), node("b", "大二")])).toEqual([
			"大一",
			"大二",
		]);
	});

	it("不再在课程节点上画资源质量徽标", () => {
		const { container } = render(
			<MemoryRouter>
				<KnowledgeNetwork courses={[node("a", "大一")]} />
			</MemoryRouter>,
		);
		expect(
			container.querySelector(".cn-map-node text:not(:first-of-type)"),
		).toBeNull();
	});
});

it("图谱与列表按总览展示状态，锁定课程保留先修信息", () => {
	const courses: CanopyCourseNode[] = [
		node("a", "大一"),
		{
			...node("b", "大一"),
			status: "in_progress",
			prerequisite_ids: ["missing"],
		},
		{ ...node("c", "大二"), status: "locked" },
		{
			...node("d", "大一"),
			status: "locked",
			prerequisite_ids: ["missing", "a"],
		},
	];
	const { getByLabelText, getByRole } = render(
		<MemoryRouter>
			<KnowledgeNetwork courses={courses} />
		</MemoryRouter>,
	);
	const graph = within(getByLabelText("课程先修关系图"));
	expect(
		graph.getByRole("link", { name: "课程a，已学完" }).getAttribute("href"),
	).toBe("/leaf/a");
	expect(
		graph.getByRole("link", { name: "课程b，在学" }).getAttribute("href"),
	).toBe("/leaf/b");
	expect(graph.getByRole("img", { name: "课程c，未解锁" })).toBeTruthy();
	expect(graph.getByRole("img", { name: "课程d，未解锁" })).toBeTruthy();
	expect(graph.getAllByRole("link")).toHaveLength(2);

	const list = within(getByRole("list"));
	expect(list.getAllByRole("listitem").map((row) => row.textContent)).toEqual([
		"课程a已学完 · 大一",
		"课程b在学 · 大一",
		"课程c未解锁 · 大二",
		"课程d未解锁 · 大一先修：课程a",
	]);
	expect(list.getAllByRole("link").map((link) => link.textContent)).toEqual([
		"课程a",
		"课程b",
	]);
});
