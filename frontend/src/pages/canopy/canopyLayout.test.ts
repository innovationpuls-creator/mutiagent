import { describe, expect, it } from "vitest";
import type { CanopyCourseNode } from "../../types/canopy";
import {
	depthColumns,
	mapCoursesToSlots,
	NETWORK_VIEWBOX,
	nextAvailableIds,
	parallelPairs,
	prerequisiteDepths,
	prerequisiteText,
	statusLabel,
} from "./canopyLayout";

function course(id: string, grade: string): CanopyCourseNode {
	return {
		id,
		title: `课程 ${id}`,
		grade,
		status: "locked",
		description: "",
		prerequisite_ids: [],
	};
}

function coursesFor(counts: Record<string, number>) {
	return Object.entries(counts).flatMap(([grade, count]) =>
		Array.from({ length: count }, (_, index) =>
			course(`${grade}-${index}`, grade),
		),
	);
}

describe("mapCoursesToSlots", () => {
	it("一个年级十门课、四个年级共二十门课都全部摆进画布且互不重叠", () => {
		for (const counts of [
			{ year_1: 10 },
			{ year_1: 6, year_2: 5, year_3: 5, year_4: 4 },
		]) {
			const input = coursesFor(counts);
			const placed = mapCoursesToSlots(input);
			expect(placed).toHaveLength(input.length);
			for (const node of placed) {
				expect(node.x).toBeGreaterThan(0);
				expect(node.x).toBeLessThan(NETWORK_VIEWBOX.width);
				expect(node.y).toBeGreaterThan(0);
				expect(node.y).toBeLessThan(NETWORK_VIEWBOX.height);
			}
			for (const [index, a] of placed.entries()) {
				for (const b of placed.slice(index + 1)) {
					expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(80);
				}
			}
		}
	});

	it("年级从左到右排开", () => {
		const placed = mapCoursesToSlots(
			coursesFor({ year_2: 2, year_1: 2, year_4: 1 }),
		);
		const maxX = (grade: string) =>
			Math.max(...placed.filter((n) => n.grade === grade).map((n) => n.x));
		const minX = (grade: string) =>
			Math.min(...placed.filter((n) => n.grade === grade).map((n) => n.x));
		expect(maxX("year_1")).toBeLessThan(minX("year_2"));
		expect(maxX("year_2")).toBeLessThan(minX("year_4"));
		expect(placed.find((n) => n.grade === "year_4")?.gradeLabel).toBe("大四");
	});

	it("只有一门课时放在画布中央", () => {
		const [only] = mapCoursesToSlots([course("a", "year_1")]);
		expect(only.x).toBe(NETWORK_VIEWBOX.width / 2);
		expect(Math.abs(only.y - NETWORK_VIEWBOX.height / 2)).toBeLessThan(20);
	});
});

describe("先修关系", () => {
	const node = (
		id: string,
		deps: string[] = [],
		grade = "year_1",
		status: CanopyCourseNode["status"] = "locked",
	) => ({ ...course(id, grade), prerequisite_ids: deps, status });
	it("单门及无先修课程同列，忽略不存在的先修", () => {
		const a = node("a", ["missing"]),
			b = node("b");
		expect(prerequisiteDepths([a])).toEqual(new Map([["a", 0]]));
		expect(depthColumns([a, b])).toEqual([[a, b]]);
	});
	it("链式、菱形和跨年级按深度排列", () => {
		const a = node("a", [], "year_4"),
			b = node("b", ["a"], "year_1"),
			c = node("c", ["a"]),
			d = node("d", ["b", "c"]);
		expect(depthColumns([d, b, a, c])).toEqual([[a], [b, c], [d]]);
	});
	it("有环按年级退回，未知年级排最后", () => {
		const a = node("a", ["b"], "year_2"),
			b = node("b", ["a"], "year_1"),
			c = node("c", [], "other");
		expect(prerequisiteDepths([a, b])).toBeNull();
		expect(depthColumns([a, c, b])).toEqual([[b], [a], [c]]);
	});
	it("只选先修已学完且未开始的课程", () => {
		const a = node("a", [], "year_1", "completed"),
			b = node("b", ["a"]),
			c = node("c", ["b"]),
			d = node("d", ["a"], "year_1", "in_progress");
		expect(nextAvailableIds([a, b, c, d])).toEqual(new Set(["b"]));
	});
	it("并行课程排除传递依赖，三门两两配对", () => {
		const a = node("a", [], "year_1", "in_progress"),
			b = node("b", ["x"], "year_1", "in_progress"),
			x = node("x", ["a"]),
			c = node("c", [], "year_1", "in_progress");
		expect(parallelPairs([a, b, x, c])).toEqual([
			["a", "c"],
			["b", "c"],
		]);
		expect(
			parallelPairs([a, node("b", [], "year_1", "in_progress"), c]),
		).toEqual([
			["a", "b"],
			["a", "c"],
			["b", "c"],
		]);
	});
	it("展示零、一至两门及更多先修", () => {
		const a = node("a"),
			b = node("b"),
			c = node("c");
		expect(prerequisiteText(node("x"), [a, b, c])).toBeNull();
		expect(prerequisiteText(node("x", ["a", "b"]), [a, b, c])).toBe(
			"先修：课程 a、课程 b",
		);
		expect(prerequisiteText(node("x", ["a", "b", "c"]), [a, b, c])).toBe(
			"先修：课程 a 等 3 门",
		);
		expect(prerequisiteText(node("x", ["a", "a", "b"]), [a, b, c])).toBe(
			"先修：课程 a、课程 b",
		);
	});
	it("显示课程状态文案", () => {
		expect([
			statusLabel("completed"),
			statusLabel("in_progress"),
			statusLabel("locked"),
		]).toEqual(["已学完", "在学", "未开始"]);
	});
});
