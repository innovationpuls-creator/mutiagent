// 验证圈带、弧线和文字在 SVG 坐标系中的几何。
import { describe, expect, it } from "vitest";
import {
	arcPath,
	layoutRings,
	MAX_LABELED_RINGS,
	pointAt,
	progressOf,
	type RingChapterInput,
	truncateToArc,
} from "./ringsGeometry";

function chapter(
	state: RingChapterInput["state"],
	patch: Partial<RingChapterInput> = {},
): RingChapterInput {
	return {
		id: state,
		label: "第一章",
		title: "计算模型",
		state,
		sections: 8,
		score: null,
		progress: null,
		...patch,
	};
}

it("四章按权重排布，相邻圈相接", () => {
	const { bands, pith, outer, dense } = layoutRings([
		chapter("done"),
		chapter("current"),
		chapter("future"),
		chapter("future"),
	]);
	expect({ pith, outer, dense }).toEqual({
		pith: 92,
		outer: 292,
		dense: false,
	});
	expect(bands[0].inner).toBe(pith);
	expect(bands[3].outer).toBe(outer);
	const bandwidth = 200 / 4.9;
	for (const [index, band] of bands.entries()) {
		expect(
			Math.abs(band.outer - band.inner - bandwidth * (index < 2 ? 1.45 : 1)),
		).toBeLessThan(0.01);
		expect(Math.abs(band.mid - (band.inner + band.outer) / 2)).toBeLessThan(
			0.01,
		);
		if (index) expect(band.inner).toBe(bands[index - 1].outer);
	}
});

it("单章占满空间并生成上半圆名称", () => {
	const { bands } = layoutRings([chapter("done", { score: 84 })], {
		idPrefix: "canopy",
	});
	expect(bands[0]).toMatchObject({
		inner: 92,
		outer: 292,
		mid: 192,
		endpoint: null,
		progressPath: null,
		ticks: [],
		label: {
			pathId: "canopy-0",
			text: "第一章 计算模型 · 最高 84 分",
			full: "第一章 计算模型 · 最高 84 分",
			d: "M -192 0 A 192 192 0 0 1 192 0",
		},
	});
});

it("空章节列表没有圈带", () => {
	expect(layoutRings([])).toEqual({
		bands: [],
		dense: false,
		pith: 92,
		outer: 292,
	});
});

it.each([
	MAX_LABELED_RINGS,
	MAX_LABELED_RINGS + 1,
])("%i 章按密度处理标签", (count) => {
	const { dense, bands } = layoutRings(
		Array.from({ length: count }, (_, i) => chapter(i ? "future" : "current")),
	);
	expect(dense).toBe(count > MAX_LABELED_RINGS);
	for (const band of bands) {
		if (dense) {
			expect(band.label).toBeNull();
			expect(Math.abs(band.outer - band.inner - 200 / count)).toBeLessThan(
				0.01,
			);
		} else expect(band.label).not.toBeNull();
	}
});

it.each([0, 1])("%i 节时没有分段缝和刻度", (sections) => {
	const { bands } = layoutRings([
		chapter("done", { sections }),
		chapter("current", { sections }),
	]);
	expect(bands[0]).toMatchObject({ dash: null, segments: sections });
	expect(bands[1]).toMatchObject({
		dash: null,
		ticks: [],
		segments: sections,
	});
});

it("八节已通过圈按周长分段，在学圈等角标记", () => {
	const {
		bands: [done, current],
	} = layoutRings([chapter("done"), chapter("current")]);
	expect(done.dash).toBe(
		`${Number(((2 * Math.PI * done.mid) / 8 - 1.5).toFixed(2))} 1.5`,
	);
	expect(current.ticks).toEqual([0, 45, 90, 135, 180, 225, 270, 315]);
});

it.each([
	[0.25, 292, 0, 308, 0, "start"],
	[0.75, -292, 0, -308, 0, "end"],
	[null, 0, -292, 0, -308, "start"],
	[0, 0, -292, 0, -308, "start"],
] as const)("进度 %s 的旁注在端点外侧", (progress, x, y, labelX, labelY, anchor) => {
	const {
		bands: [band],
	} = layoutRings([chapter("current", { progress })]);
	expect(band.endpoint).toEqual({ x, y, labelX, labelY, anchor });
	if (!progress) expect(band.progressPath).toBeNull();
});

it("超过半圈使用大弧标志，满进度留出尾端", () => {
	const path = (progress: number) =>
		layoutRings([chapter("current", { progress })]).bands[0].progressPath;
	expect(path(0.5)).toBe("M 0 -292 A 292 292 0 0 1 0 292");
	expect(path(0.75)).toBe("M 0 -292 A 292 292 0 1 1 -292 0");
	expect(path(1)).toBe(arcPath(292, 0, 359.9));
	expect(path(2)).toBe(path(1));
});

it("沿弧截断长标题并保留原文", () => {
	const title = "计算模型".repeat(100);
	const {
		bands: [band],
	} = layoutRings([chapter("future", { title })]);
	expect(band.label?.full).toBe(`第一章 ${title}`);
	expect(band.label?.text).toMatch(/^第一章 .*…$/);
	expect(band.label?.text.length).toBeLessThan(title.length);
});

it("学完的圈章名放不下时保留编号和最高分", () => {
	const title = "计算模型".repeat(100);
	const chapters = Array.from({ length: 6 }, () =>
		chapter("done", { title, score: 81 }),
	);
	const [inner] = layoutRings(chapters).bands;
	expect(inner.label?.text).toBe("第一章 · 最高 81 分");
	expect(inner.label?.full).toBe(`第一章 ${title} · 最高 81 分`);
});

describe("几何辅助函数", () => {
	it("计算小节中点的进度", () => {
		expect(progressOf(["a", "b"], "a")).toBe(0.25);
		expect(progressOf(["a", "b"], "b")).toBe(0.75);
		expect(progressOf(["a"], "a")).toBe(0.5);
		expect(progressOf(["a"], null)).toBeNull();
		expect(progressOf(["a"], "b")).toBeNull();
		expect(progressOf([], "a")).toBeNull();
	});

	it("ASCII 按 0.55 字宽计入弧长", () => {
		expect(truncateToArc("abc", 17, 10)).toBe("abc");
		expect(truncateToArc("a中文", 16, 10)).toBe("a…");
	});

	it("坐标和 SVG 路径避免科学计数法并保留最多两位小数", () => {
		expect(pointAt(92, 90)).toEqual({ x: 92, y: 0 });
		expect(pointAt(92, 45)).toEqual({ x: 65.05, y: -65.05 });
		expect(arcPath(92, 180, 270)).toBe("M 0 92 A 92 92 0 0 1 -92 0");
		expect(
			JSON.stringify(layoutRings([chapter("current", { progress: 0.5 })])),
		).not.toMatch(/\d[eE][+-]\d/);
	});
});
