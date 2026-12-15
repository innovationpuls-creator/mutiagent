import { describe, expect, it } from "vitest";
import type { CanopyCourseNode } from "../../types/canopy";
import { mapCoursesToSlots, NETWORK_VIEWBOX } from "./canopyLayout";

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
