/**
 * 树的参数：从 EZ-Tree 自带预设（ash_medium、ash_small、aspen_small、oak_small）出发调整，
 * 让大树树冠更圆、更舒展，远处的小树更矮更疏。
 */
import { STAGE_ENDS } from "../grove";
import type { GrowthOptions, GrowthTimeline } from "./growthTree";

const levels = <T>(values: T[]): Record<number, T> =>
	Object.fromEntries(values.map((v, i) => [i, v]));

/** 主树：萌芽长主干，繁枝逐级抽枝，叶茂自下而上展叶。 */
const MAIN_TIMELINE: GrowthTimeline = {
	levelStart: [200, STAGE_ENDS[0], 1900, 2500],
	levelDur: [1100, 650, 520, 420],
	leafFrom: STAGE_ENDS[1],
	leafSpan: STAGE_ENDS[2] - STAGE_ENDS[1] - 520,
	leafDur: 520,
};

/** 一棵树从发芽到叶子全部展开要多久（时间轴上的毫秒） */
export const TREE_SPAN =
	MAIN_TIMELINE.leafFrom + MAIN_TIMELINE.leafSpan + MAIN_TIMELINE.leafDur;

export const MAIN_TREE: { options: GrowthOptions; timeline: GrowthTimeline } = {
	timeline: MAIN_TIMELINE,
	options: {
		seed: 36330,
		levels: 3,
		angle: { 1: 46, 2: 62, 3: 56 },
		children: { 0: 7, 1: 4, 2: 3 },
		force: { direction: { x: 0, y: 1, z: 0 }, strength: -0.03 },
		gnarliness: levels([0.03, 0.22, 0.2, 0.09]),
		length: levels([40, 24, 10, 4.6]),
		radius: levels([2.1, 0.62, 0.74, 0.7]),
		sections: levels([12, 8, 6, 4]),
		segments: levels([10, 6, 4, 3]),
		start: { 1: 0.3, 2: 0.33, 3: 0 },
		taper: levels([0.72, 0.7, 0.7, 0.7]),
		twist: levels([0.09, -0.07, 0, 0]),
		leaves: { angle: 55, count: 14, start: 0, size: 3.1, sizeVariance: 0.6 },
	},
};

type Far = {
	options: GrowthOptions;
	x: number;
	z: number;
	scale: number;
	turn: number;
};

const small = (
	seed: number,
	children: number,
	size: number,
): GrowthOptions => ({
	seed,
	levels: 2,
	angle: { 1: 55, 2: 50 },
	children: { 0: children, 1: 3 },
	force: { direction: { x: 0, y: 1, z: 0 }, strength: 0.01 },
	gnarliness: levels([0.04, 0.12, 0.12]),
	length: levels([24, 12, 5.6]),
	radius: levels([1.1, 0.6, 0.7]),
	sections: levels([8, 6, 4]),
	segments: levels([6, 4, 3]),
	start: { 1: 0.4, 2: 0.3 },
	taper: levels([0.6, 0.7, 0.7]),
	twist: levels([0, 0, 0]),
	leaves: { angle: 50, count: 18, start: 0, size, sizeVariance: 0.6 },
});

/** 远处四棵：左右各两棵，越远越小；出场顺序从左到右。 */
export const FAR_TREES: Far[] = [
	{ options: small(1201, 8, 2.6), x: -78, z: -70, scale: 1.05, turn: 0.4 },
	{ options: small(2203, 6, 2.4), x: -40, z: -130, scale: 0.95, turn: 1.3 },
	{ options: small(3307, 7, 2.6), x: 46, z: -120, scale: 1, turn: 2.1 },
	{ options: small(4409, 8, 2.5), x: 84, z: -62, scale: 1.08, turn: 2.9 },
];
