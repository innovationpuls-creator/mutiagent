import { describe, expect, it } from "vitest";
import type { CanopyCourseNode } from "../../types/canopy";
import { layoutCourseMap, mapSentence } from "./courseMapLayout";

function course(
	id: string,
	prerequisite_ids: string[] = [],
	status: CanopyCourseNode["status"] = "locked",
	title = id,
): CanopyCourseNode {
	return {
		id,
		title,
		grade: "year_1",
		status,
		description: "",
		prerequisite_ids,
	};
}

const sample = [
	course("math", [], "in_progress", "数学基础与复杂度分析"),
	course("array", [], "in_progress", "基于数组的结构"),
	course("linked", ["math"], "locked", "链式结构"),
	course("sort", ["math", "array"], "locked", "排序算法"),
	course("hash", ["array"], "locked", "哈希表"),
	course("stack", ["linked"], "locked", "栈、队列与接口"),
	course("tree", ["linked"], "locked", "二叉树与二叉搜索树"),
	course("graph", ["stack", "tree"], "locked", "图的表示与遍历"),
];

function completeMath(): CanopyCourseNode[] {
	return sample.map((item) =>
		item.id === "math" ? { ...item, status: "completed" } : item,
	);
}

describe("layoutCourseMap", () => {
	it("空图保留最小画布高度", () => {
		expect(layoutCourseMap([], null)).toEqual({
			width: 760,
			height: 160,
			nodes: [],
			edges: [],
			hasParallel: false,
		});
	});

	it("单门课在唯一一列水平居中，标签置于下方", () => {
		const { nodes, height } = layoutCourseMap([course("a")], null);
		expect(nodes).toMatchObject([
			{
				x: 380,
				y: 56,
				r: 9,
				anchor: "middle",
				labelX: 380,
				labelY: 89,
				subY: 111,
			},
		]);
		expect(height).toBe(160);
	});

	it("三层链按深度递增，同行先修边水平连接圆沿", () => {
		const { nodes, edges } = layoutCourseMap(
			[course("c", ["b"]), course("a", [], "in_progress"), course("b", ["a"])],
			null,
		);
		expect(
			nodes.map(({ id, x, anchor, labelX, labelY }) => [
				id,
				x,
				anchor,
				labelX,
				labelY,
			]),
		).toEqual([
			["a", 170, "end", 144, 61],
			["b", 380, "middle", 380, 89],
			["c", 590, "start", 613, 61],
		]);
		expect(edges).toEqual([
			{ id: "pre:b->c", from: "b", to: "c", kind: "pre", d: "M 389 56 H 579" },
			{ id: "pre:a->b", from: "a", to: "b", kind: "pre", d: "M 182 56 H 369" },
		]);
	});

	it("菱形依赖保留四条边，短列垂直居中，跨行边为贝塞尔曲线", () => {
		const { nodes, edges, height } = layoutCourseMap(
			[
				course("a", [], "in_progress"),
				course("b", ["a"]),
				course("c", ["a"]),
				course("d", ["b", "c"]),
			],
			null,
		);
		expect(height).toBe(222);
		expect(nodes.map(({ id, x, y }) => [id, x, y])).toEqual([
			["a", 170, 111],
			["b", 380, 56],
			["c", 380, 166],
			["d", 590, 111],
		]);
		expect(edges.map(({ id, d }) => [id, d])).toEqual([
			["pre:a->b", "M 182 111 C 276 111 276 56 369 56"],
			["pre:a->c", "M 182 111 C 276 111 276 166 369 166"],
			["pre:b->d", "M 389 56 C 484 56 484 111 579 111"],
			["pre:c->d", "M 389 166 C 484 166 484 111 579 111"],
		]);
	});

	it("八门课样例中，同列在学课程按输入顺序配对并用竖线相连", () => {
		const { edges, nodes, hasParallel } = layoutCourseMap(sample, "math");
		expect(nodes).toHaveLength(8);
		expect(hasParallel).toBe(true);
		expect(edges.filter(({ kind }) => kind === "par")).toEqual([
			{
				id: "par:math->array",
				from: "math",
				to: "array",
				kind: "par",
				d: "M 170 131 V 201",
			},
		]);
	});

	it("跨列并行边沿圆心连线缩进，仍按输入顺序定向", () => {
		const { edges } = layoutCourseMap(
			[
				course("b", ["p"], "in_progress"),
				course("a", [], "in_progress"),
				course("p", [], "completed"),
			],
			null,
		);
		expect(edges.find(({ kind }) => kind === "par")).toEqual({
			id: "par:b->a",
			from: "b",
			to: "a",
			kind: "par",
			d: "M 572 109 L 188 58",
		});
	});

	it("先修学完后，保留先修边，服务器锁定的后继课仍未解锁", () => {
		expect(layoutCourseMap(sample, "math").edges).toContainEqual(
			expect.objectContaining({ id: "pre:math->linked" }),
		);
		for (const focusId of ["math", null]) {
			const { nodes, edges } = layoutCourseMap(completeMath(), focusId);
			expect(nodes.find(({ id }) => id === "linked")?.state).toBe("locked");
			expect(
				edges.filter(({ to }) => to === "linked").map(({ id }) => id),
			).toEqual(["pre:math->linked"]);
		}
	});

	it("跳过不存在的先修并合并重复的先修", () => {
		const { edges } = layoutCourseMap(
			[course("a", [], "in_progress"), course("b", ["missing", "a", "a"])],
			null,
		);
		expect(edges.map(({ id }) => id)).toEqual(["pre:a->b"]);
	});

	it("有环时按年级排，回退后的同列先修用竖线", () => {
		const { nodes, edges } = layoutCourseMap(
			[
				{ ...course("c"), grade: "year_2" },
				course("a", ["b"]),
				course("b", ["a"]),
			],
			null,
		);
		expect(nodes.map(({ id, x, y }) => [id, x, y])).toEqual([
			["a", 170, 56],
			["b", 170, 166],
			["c", 590, 111],
		]);
		expect(edges.map(({ d }) => d)).toEqual([
			"M 170 175 V 47",
			"M 170 65 V 157",
		]);
	});

	it("四列间距小于 150 时全部使用下方标签", () => {
		const { nodes } = layoutCourseMap(sample, null);
		expect([...new Set(nodes.map(({ x }) => x))]).toEqual([170, 310, 450, 590]);
		expect(nodes.every(({ anchor }) => anchor === "middle")).toBe(true);
	});

	it("长先修链将相邻课程的标签交错放在连线上下", () => {
		const chain = Array.from({ length: 8 }, (_, index) =>
			course(`c${index}`, index > 0 ? [`c${index - 1}`] : []),
		);
		const { nodes, edges } = layoutCourseMap(chain, null);
		expect(edges).toHaveLength(7);
		expect(nodes.map((node) => node.labelY < node.y)).toEqual([
			true,
			false,
			true,
			false,
			true,
			false,
			true,
			false,
		]);
		expect(nodes[2].x - nodes[0].x).toBeGreaterThan(150);
	});

	it("显示名最多保留十个字，标题保留全名", () => {
		const title = "数学基础与复杂度分析导论";
		const { nodes } = layoutCourseMap(
			[course("long", [], "completed", title), sample[0]],
			null,
		);
		expect(nodes).toMatchObject([
			{ title, label: "数学基础与复杂度分析…" },
			{ title: "数学基础与复杂度分析", label: "数学基础与复杂度分析" },
		]);
	});

	it("按课程状态设置节点和半径，焦点覆盖半径", () => {
		const { nodes } = layoutCourseMap(completeMath(), "math");
		expect(nodes.slice(0, 4)).toMatchObject([
			{ id: "math", state: "completed", focus: true, r: 12 },
			{ id: "array", state: "in_progress", focus: false, r: 12 },
			{ id: "linked", state: "locked", focus: false, r: 9 },
			{ id: "sort", state: "locked", focus: false, r: 9 },
		]);
		expect(layoutCourseMap(sample, "math").nodes[0]).toMatchObject({
			focus: true,
			state: "in_progress",
			r: 12,
		});
	});
});

describe("mapSentence", () => {
	it("先修已完成、无先修或总览缺少先修时，仍不宣称锁定课程可以开始", () => {
		const courses = [
			course("done", [], "completed"),
			course("after", ["done"]),
			{ ...course("future"), grade: "year_2" },
			course("unknown", ["missing"]),
		];
		expect(mapSentence(courses)).toBeNull();
	});

	it("无可开始课时，说明首门符合条件的课的第一门未完成先修", () => {
		expect(mapSentence(sample)).toBe(
			"「链式结构」需要先学完「数学基础与复杂度分析」。",
		);
		const courses = [
			course("active", [], "in_progress"),
			course("target", ["missing", "blocked", "active"]),
			course("blocked", ["active"]),
		];
		expect(mapSentence(courses)).toBe("「target」需要先学完「blocked」。");
	});

	it("没有符合条件的课程时返回 null", () => {
		expect(mapSentence([])).toBeNull();
		expect(mapSentence([course("a", ["b"]), course("b", ["a"])])).toBeNull();
	});
});
