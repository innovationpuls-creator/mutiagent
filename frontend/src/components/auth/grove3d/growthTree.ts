/**
 * 会生长的树：几何生成改编自 EZ-Tree（MIT，© 2024 Daniel Greenheck，见 LICENSE-ez-tree.txt，
 * https://github.com/dgreenheck/ez-tree）的 src/lib/tree.js。
 *
 * 改动：
 * - 每圈枝条顶点多记两个时刻（上一圈、这一圈长出的时间）和上一圈的中心，着色器据此让枝条逐圈抽出来；
 * - 每片叶子记下叶柄位置和展开时刻，着色器让叶片从叶柄展开；
 * - 只保留落叶树分枝，去掉棚架、贴图加载与预设读取（参数由调用方给）。
 */
import * as THREE from "three";

export type GrowthOptions = {
	seed: number;
	levels: number;
	angle: Record<number, number>;
	children: Record<number, number>;
	force: { direction: { x: number; y: number; z: number }; strength: number };
	gnarliness: Record<number, number>;
	length: Record<number, number>;
	radius: Record<number, number>;
	sections: Record<number, number>;
	segments: Record<number, number>;
	start: Record<number, number>;
	taper: Record<number, number>;
	twist: Record<number, number>;
	leaves: {
		angle: number;
		count: number;
		start: number;
		size: number;
		sizeVariance: number;
	};
};

/** 时间轴（毫秒）：每一级枝条最早什么时候开始长、长一根要多久；叶子在哪段时间里自下而上展开。 */
export type GrowthTimeline = {
	levelStart: number[];
	levelDur: number[];
	leafFrom: number;
	leafSpan: number;
	leafDur: number;
};

/** EZ-Tree 的 RNG，原样保留：同一个种子长成同一棵树。 */
class RNG {
	private w: number;
	private z: number;
	constructor(seed: number) {
		this.w = (123456789 + seed) & 0xffffffff;
		this.z = (987654321 - seed) & 0xffffffff;
	}
	random(max = 1, min = 0) {
		this.z = (36969 * (this.z & 65535) + (this.z >> 16)) & 0xffffffff;
		this.w = (18000 * (this.w & 65535) + (this.w >> 16)) & 0xffffffff;
		const result = (((this.z << 16) + (this.w & 65535)) >>> 0) / 4294967296;
		return (max - min) * result + min;
	}
}

type Branch = {
	origin: THREE.Vector3;
	orientation: THREE.Euler;
	length: number;
	radius: number;
	level: number;
	sectionCount: number;
	segmentCount: number;
	/** 这根枝条开始长的时刻 */
	birth: number;
};

type Section = {
	origin: THREE.Vector3;
	orientation: THREE.Euler;
	radius: number;
	birth: number;
};

type Buffers = {
	verts: number[];
	normals: number[];
	uvs: number[];
	indices: number[];
	/** 每个顶点：上一圈出生、这一圈出生 */
	grow: number[];
	/** 每个顶点：上一圈的中心（这圈还没长出来时缩在这里） */
	anchor: number[];
};

type LeafBuffers = {
	verts: number[];
	uvs: number[];
	indices: number[];
	/** 每个顶点：叶柄位置 + 展开时刻 */
	stem: number[];
	heights: number[];
};

export type GrowthGeometry = {
	branches: THREE.BufferGeometry;
	leaves: THREE.BufferGeometry;
	height: number;
};

const UP = new THREE.Vector3(0, 1, 0);

export function generateTree(
	options: GrowthOptions,
	timeline: GrowthTimeline,
): GrowthGeometry {
	const rng = new RNG(options.seed);
	const b: Buffers = {
		verts: [],
		normals: [],
		uvs: [],
		indices: [],
		grow: [],
		anchor: [],
	};
	const l: LeafBuffers = {
		verts: [],
		uvs: [],
		indices: [],
		stem: [],
		heights: [],
	};
	const queue: Branch[] = [
		{
			origin: new THREE.Vector3(),
			orientation: new THREE.Euler(),
			length: options.length[0],
			radius: options.radius[0],
			level: 0,
			sectionCount: options.sections[0],
			segmentCount: options.segments[0],
			birth: timeline.levelStart[0],
		},
	];
	const ctx = { options, timeline, rng, b, l, queue };
	while (queue.length > 0) generateBranch(ctx, queue.shift() as Branch);
	scheduleLeaves(l, timeline, rng);
	return {
		branches: branchGeometry(b),
		leaves: leafGeometry(l),
		height: Math.max(0, ...l.heights),
	};
}

type Ctx = {
	options: GrowthOptions;
	timeline: GrowthTimeline;
	rng: RNG;
	b: Buffers;
	l: LeafBuffers;
	queue: Branch[];
};

/** 一根枝条：逐圈生成顶点，圈与圈之间按扭曲度、生长力扰动朝向（同 EZ-Tree）。 */
function generateBranch(ctx: Ctx, branch: Branch) {
	const { options, timeline } = ctx;
	const indexOffset = ctx.b.verts.length / 3;
	let orientation = branch.orientation.clone();
	const origin = branch.origin.clone();
	const sectionLength = branch.length / branch.sectionCount;
	const dur =
		timeline.levelDur[branch.level] ??
		timeline.levelDur[timeline.levelDur.length - 1];
	const sections: Section[] = [];
	let prevCenter = origin.clone();
	let prevBirth = branch.birth;
	for (let i = 0; i <= branch.sectionCount; i++) {
		const birth = branch.birth + (dur * i) / branch.sectionCount;
		const radius = sectionRadius(options, branch, i);
		pushRing(ctx.b, branch.segmentCount, radius, orientation, origin, i, {
			prevCenter,
			prevBirth,
			birth,
		});
		sections.push({
			origin: origin.clone(),
			orientation: orientation.clone(),
			radius,
			birth,
		});
		prevCenter = origin.clone();
		prevBirth = birth;
		origin.add(new THREE.Vector3(0, sectionLength, 0).applyEuler(orientation));
		orientation = perturb(ctx, branch, orientation, radius);
	}
	pushIndices(ctx.b, indexOffset, branch);
	const last = sections[sections.length - 1];
	if (branch.level < options.levels) {
		ctx.queue.push({
			...branch,
			origin: last.origin,
			orientation: last.orientation,
			length: options.length[branch.level + 1],
			radius: last.radius,
			level: branch.level + 1,
			birth: levelBirth(timeline, branch.level + 1, last.birth),
		});
		generateChildren(
			ctx,
			options.children[branch.level],
			branch.level + 1,
			sections,
		);
	} else {
		generateLeaf(ctx, last.origin, last.orientation, last.birth);
		generateLeaves(ctx, sections);
	}
}

function sectionRadius(options: GrowthOptions, branch: Branch, i: number) {
	if (i === branch.sectionCount && branch.level === options.levels)
		return 0.001;
	return (
		branch.radius *
		(1 - options.taper[branch.level] * (i / branch.sectionCount))
	);
}

const levelBirth = (
	timeline: GrowthTimeline,
	level: number,
	parentBirth: number,
) => Math.max(parentBirth, timeline.levelStart[level] ?? parentBirth);

function perturb(
	ctx: Ctx,
	branch: Branch,
	orientation: THREE.Euler,
	radius: number,
) {
	const { options, rng } = ctx;
	const gnarliness =
		Math.max(1, 1 / Math.sqrt(radius)) * options.gnarliness[branch.level];
	const next = orientation.clone();
	next.x += rng.random(gnarliness, -gnarliness);
	next.z += rng.random(gnarliness, -gnarliness);
	const q = new THREE.Quaternion().setFromEuler(next);
	q.multiply(
		new THREE.Quaternion().setFromAxisAngle(UP, options.twist[branch.level]),
	);
	const force = new THREE.Vector3().copy(options.force.direction);
	q.rotateTowards(
		new THREE.Quaternion().setFromUnitVectors(UP, force),
		options.force.strength / radius,
	);
	return next.setFromQuaternion(q);
}

type RingTime = { prevCenter: THREE.Vector3; prevBirth: number; birth: number };

function pushRing(
	b: Buffers,
	segments: number,
	radius: number,
	orientation: THREE.Euler,
	origin: THREE.Vector3,
	ring: number,
	time: RingTime,
) {
	const v = ring % 2 === 0 ? 0 : 1;
	for (let j = 0; j <= segments; j++) {
		const angle = (2 * Math.PI * (j % segments)) / segments;
		const dir = new THREE.Vector3(
			Math.cos(angle),
			0,
			Math.sin(angle),
		).applyEuler(orientation);
		const vertex = dir.clone().multiplyScalar(radius).add(origin);
		b.verts.push(vertex.x, vertex.y, vertex.z);
		b.normals.push(dir.x, dir.y, dir.z);
		b.uvs.push(j / segments, v);
		b.grow.push(time.prevBirth, time.birth);
		b.anchor.push(time.prevCenter.x, time.prevCenter.y, time.prevCenter.z);
	}
}

function pushIndices(b: Buffers, indexOffset: number, branch: Branch) {
	const n = branch.segmentCount + 1;
	for (let i = 0; i < branch.sectionCount; i++) {
		for (let j = 0; j < branch.segmentCount; j++) {
			const v1 = indexOffset + i * n + j;
			const v2 = v1 + 1;
			b.indices.push(v1, v1 + n, v2, v2, v1 + n, v2 + n);
		}
	}
}

/** 沿父枝在 0–1 处取位置、半径、朝向和出生时刻（同 EZ-Tree 的插值）。 */
function along(sections: Section[], at: number) {
	const index = Math.floor(at * (sections.length - 1));
	const a = sections[index];
	const b = sections[Math.min(index + 1, sections.length - 1)];
	const alpha = (at - index / (sections.length - 1)) * (sections.length - 1);
	const qA = new THREE.Quaternion().setFromEuler(a.orientation);
	const qB = new THREE.Quaternion().setFromEuler(b.orientation);
	return {
		origin: new THREE.Vector3().lerpVectors(a.origin, b.origin, alpha),
		radius: (1 - alpha) * a.radius + alpha * b.radius,
		orientation: new THREE.Euler().setFromQuaternion(qB.slerp(qA, alpha)),
		birth: (1 - alpha) * a.birth + alpha * b.birth,
	};
}

function spread(parent: THREE.Euler, tilt: number, radial: number) {
	const q1 = new THREE.Quaternion().setFromAxisAngle(
		new THREE.Vector3(1, 0, 0),
		(tilt * Math.PI) / 180,
	);
	const q2 = new THREE.Quaternion().setFromAxisAngle(UP, radial);
	const q3 = new THREE.Quaternion().setFromEuler(parent);
	return new THREE.Euler().setFromQuaternion(q3.multiply(q2.multiply(q1)));
}

function generateChildren(
	ctx: Ctx,
	count: number,
	level: number,
	sections: Section[],
) {
	const { options, rng, timeline } = ctx;
	const radialOffset = rng.random();
	for (let i = 0; i < count; i++) {
		const at = along(sections, rng.random(1, options.start[level]));
		ctx.queue.push({
			origin: at.origin,
			orientation: spread(
				at.orientation,
				options.angle[level],
				2 * Math.PI * (radialOffset + i / count),
			),
			length: options.length[level],
			radius: options.radius[level] * at.radius,
			level,
			sectionCount: options.sections[level],
			segmentCount: options.segments[level],
			birth: levelBirth(timeline, level, at.birth),
		});
	}
}

function generateLeaves(ctx: Ctx, sections: Section[]) {
	const { options, rng } = ctx;
	const radialOffset = rng.random();
	for (let i = 0; i < options.leaves.count; i++) {
		const at = along(sections, rng.random(1, options.leaves.start));
		const radial = 2 * Math.PI * (radialOffset + i / options.leaves.count);
		generateLeaf(
			ctx,
			at.origin,
			spread(at.orientation, options.leaves.angle, radial),
			at.birth,
		);
	}
}

/** 一片叶子：两张交叉的方片（EZ-Tree 的 double billboard）。展开时刻稍后统一排。 */
function generateLeaf(
	ctx: Ctx,
	origin: THREE.Vector3,
	orientation: THREE.Euler,
	_birth: number,
) {
	const { options, rng, l } = ctx;
	const size =
		options.leaves.size *
		(1 + rng.random(options.leaves.sizeVariance, -options.leaves.sizeVariance));
	const order = rng.random();
	for (const rotation of [0, Math.PI / 2]) {
		const i = l.verts.length / 3;
		const quad = [
			[-size / 2, size],
			[-size / 2, 0],
			[size / 2, 0],
			[size / 2, size],
		].map(([x, y]) =>
			new THREE.Vector3(x, y, 0)
				.applyEuler(new THREE.Euler(0, rotation, 0))
				.applyEuler(orientation)
				.add(origin),
		);
		for (const v of quad) {
			l.verts.push(v.x, v.y, v.z);
			l.stem.push(origin.x, origin.y, origin.z, order);
		}
		l.uvs.push(0, 1, 0, 0, 1, 0, 1, 1);
		l.indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
	}
	l.heights.push(origin.y);
}

/** 叶子自下而上展开：按叶柄高度排进 leafFrom～leafFrom+leafSpan，带一点随机。 */
function scheduleLeaves(l: LeafBuffers, timeline: GrowthTimeline, rng: RNG) {
	const min = Math.min(...l.heights);
	const max = Math.max(...l.heights);
	for (let i = 0; i < l.stem.length; i += 4) {
		const height = (l.stem[i + 1] - min) / Math.max(1e-3, max - min);
		const jitter = l.stem[i + 3] * 0.25 + rng.random(0.02);
		l.stem[i + 3] =
			timeline.leafFrom +
			Math.min(1, height * 0.8 + jitter) * timeline.leafSpan;
	}
	// 一片叶子的 8 个顶点共用同一个时刻
	for (let i = 0; i < l.stem.length; i += 32) {
		for (let k = 1; k < 8; k++) l.stem[i + k * 4 + 3] = l.stem[i + 3];
	}
}

function attribute(values: number[], size: number) {
	return new THREE.BufferAttribute(new Float32Array(values), size);
}

function branchGeometry(b: Buffers) {
	const g = new THREE.BufferGeometry();
	g.setAttribute("position", attribute(b.verts, 3));
	g.setAttribute("normal", attribute(b.normals, 3));
	g.setAttribute("uv", attribute(b.uvs, 2));
	g.setAttribute("aGrow", attribute(b.grow, 2));
	g.setAttribute("aAnchor", attribute(b.anchor, 3));
	g.setIndex(new THREE.BufferAttribute(new Uint32Array(b.indices), 1));
	g.computeBoundingSphere();
	return g;
}

function leafGeometry(l: LeafBuffers) {
	const g = new THREE.BufferGeometry();
	g.setAttribute("position", attribute(l.verts, 3));
	g.setAttribute("uv", attribute(l.uvs, 2));
	g.setAttribute("aStem", attribute(l.stem, 4));
	g.setIndex(new THREE.BufferAttribute(new Uint32Array(l.indices), 1));
	g.computeVertexNormals();
	g.computeBoundingSphere();
	return g;
}
