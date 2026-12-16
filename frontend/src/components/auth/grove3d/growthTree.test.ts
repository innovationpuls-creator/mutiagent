import { describe, expect, it } from "vitest";
import { generateTree } from "./growthTree";
import { FAR_TREES, MAIN_TREE } from "./presets";

const build = () => generateTree(MAIN_TREE.options, MAIN_TREE.timeline);

describe("会生长的树（改编自 EZ-Tree）", () => {
	it("同一个种子每次长成同一棵树", () => {
		const a = build().branches.getAttribute("position").array;
		const b = build().branches.getAttribute("position").array;
		expect(a.length).toBeGreaterThan(1000);
		expect(Array.from(a.slice(0, 300))).toEqual(Array.from(b.slice(0, 300)));
	});

	it("枝条逐圈长出：每圈晚于上一圈，每一级不早于它的起点", () => {
		const { branches } = build();
		const grow = branches.getAttribute("aGrow");
		const { levelStart } = MAIN_TREE.timeline;
		let latest = 0;
		for (let i = 0; i < grow.count; i++) {
			expect(grow.getX(i)).toBeLessThanOrEqual(grow.getY(i));
			expect(grow.getX(i)).toBeGreaterThanOrEqual(levelStart[0]);
			latest = Math.max(latest, grow.getY(i));
		}
		// 繁枝结束前所有枝条都长完
		expect(latest).toBeLessThanOrEqual(3300 + 1);
	});

	it("叶子在叶茂阶段自下而上展开，一片叶子的顶点共用一个时刻", () => {
		const { leaves } = build();
		const stem = leaves.getAttribute("aStem");
		const { leafFrom, leafSpan } = MAIN_TREE.timeline;
		const births: { y: number; t: number }[] = [];
		for (let i = 0; i < stem.count; i += 8) {
			for (let k = 1; k < 8; k++) expect(stem.getW(i + k)).toBe(stem.getW(i));
			expect(stem.getW(i)).toBeGreaterThanOrEqual(leafFrom);
			expect(stem.getW(i)).toBeLessThanOrEqual(leafFrom + leafSpan);
			births.push({ y: stem.getY(i), t: stem.getW(i) });
		}
		const sorted = [...births].sort((a, b) => a.y - b.y);
		const low = sorted.slice(0, 50).reduce((s, b) => s + b.t, 0) / 50;
		const high = sorted.slice(-50).reduce((s, b) => s + b.t, 0) / 50;
		expect(low).toBeLessThan(high);
	});

	it("远处的小树也能长成，且比大树矮", () => {
		const main = build().height;
		for (const far of FAR_TREES) {
			const tree = generateTree(far.options, MAIN_TREE.timeline);
			expect(tree.leaves.getAttribute("aStem").count).toBeGreaterThan(0);
			expect(tree.height * far.scale).toBeLessThan(main);
		}
	});
});
