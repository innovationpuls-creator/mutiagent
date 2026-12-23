export interface Point {
	x: number;
	y: number;
}

export function bezierPoint(
	p0: Point,
	p1: Point,
	p2: Point,
	p3: Point,
	t: number,
): Point {
	const oneMinusT = 1 - t;
	const mt2 = oneMinusT * oneMinusT;
	const mt3 = mt2 * oneMinusT;
	const t2 = t * t;
	const t3 = t2 * t;
	return {
		x: mt3 * p0.x + 3 * mt2 * t * p1.x + 3 * oneMinusT * t2 * p2.x + t3 * p3.x,
		y: mt3 * p0.y + 3 * mt2 * t * p1.y + 3 * oneMinusT * t2 * p2.y + t3 * p3.y,
	};
}

export function getBezierTangent(
	p0: Point,
	p1: Point,
	p2: Point,
	p3: Point,
	t: number,
): Point {
	const oneMinusT = 1 - t;
	const mt2 = oneMinusT * oneMinusT;
	const t2 = t * t;
	const dx =
		3 * mt2 * (p1.x - p0.x) +
		6 * oneMinusT * t * (p2.x - p1.x) +
		3 * t2 * (p3.x - p2.x);
	const dy =
		3 * mt2 * (p1.y - p0.y) +
		6 * oneMinusT * t * (p2.y - p1.y) +
		3 * t2 * (p3.y - p2.y);
	return { x: dx, y: dy };
}

export function generateWigglySegment(
	p0: Point,
	p1: Point,
	p2: Point,
	p3: Point,
	steps = 50,
	offsetAmp = 8,
	freq1 = 4,
	freq2 = 10,
): Point[] {
	const points: Point[] = [];
	for (let i = 0; i <= steps; i++) {
		const t = i / steps;
		const pt = bezierPoint(p0, p1, p2, p3, t);

		if (t > 0.02 && t < 0.98) {
			const tangent = getBezierTangent(p0, p1, p2, p3, t);
			const len = Math.sqrt(tangent.x * tangent.x + tangent.y * tangent.y);
			if (len > 0) {
				const nx = -tangent.y / len;
				const ny = tangent.x / len;
				const wiggle =
					Math.sin(t * Math.PI * freq1) * Math.cos(t * Math.PI * freq2);
				const fade = Math.sin(t * Math.PI);
				const offset = wiggle * offsetAmp * fade;
				pt.x += nx * offset;
				pt.y += ny * offset;
			}
		}
		points.push(pt);
	}
	return points;
}

export function pointsToPath(points: Point[]): string {
	if (points.length === 0) return "";
	let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
	for (let i = 1; i < points.length; i++) {
		d += ` L ${points[i].x.toFixed(1)} ${points[i].y.toFixed(1)}`;
	}
	return d;
}

export function generateTendrilPath(
	startPt: Point,
	normal: Point,
	length = 50,
	dir = 1,
): string {
	const p0 = startPt;
	const p1 = {
		x: startPt.x + normal.x * length * 0.4,
		y: startPt.y + normal.y * length * 0.4,
	};
	const p2 = {
		x: p1.x + normal.y * dir * length * 0.4,
		y: p1.y - normal.x * dir * length * 0.4,
	};
	const p3 = {
		x: p2.x - normal.x * length * 0.2,
		y: p2.y - normal.y * length * 0.2,
	};

	const points: Point[] = [];
	for (let i = 0; i <= 15; i++) {
		const t = i / 15;
		points.push(bezierPoint(p0, p1, p2, p3, t));
	}
	return pointsToPath(points);
}

export const seg1_p0 = { x: 0, y: 200 };
export const seg1_p1 = { x: 250, y: 200 };
export const seg1_p2 = { x: 300, y: 250 };
export const seg1_p3 = { x: 500, y: 250 };

export const seg2_p0 = { x: 500, y: 250 };
export const seg2_p1 = { x: 700, y: 250 };
export const seg2_p2 = { x: 750, y: 300 };
export const seg2_p3 = { x: 1000, y: 300 };

export const points1 = generateWigglySegment(
	seg1_p0,
	seg1_p1,
	seg1_p2,
	seg1_p3,
	50,
	7,
	3.5,
	9,
);
export const points2 = generateWigglySegment(
	seg2_p0,
	seg2_p1,
	seg2_p2,
	seg2_p3,
	50,
	7,
	3.5,
	9,
);

const mainVinePoints = [...points1, ...points2.slice(1)];
export const mainVinePath = pointsToPath(mainVinePoints);

const tangent1 = getBezierTangent(seg1_p0, seg1_p1, seg1_p2, seg1_p3, 0.35);
const len1 = Math.sqrt(tangent1.x * tangent1.x + tangent1.y * tangent1.y);
const normal1 =
	len1 > 0 ? { x: -tangent1.y / len1, y: tangent1.x / len1 } : { x: 0, y: 0 };
export const tendril1Path = generateTendrilPath(points1[18], normal1, 40, 1);

const tangent2 = getBezierTangent(seg2_p0, seg2_p1, seg2_p2, seg2_p3, 0.65);
const len2 = Math.sqrt(tangent2.x * tangent2.x + tangent2.y * tangent2.y);
const normal2 =
	len2 > 0 ? { x: -tangent2.y / len2, y: tangent2.x / len2 } : { x: 0, y: 0 };
export const tendril2Path = generateTendrilPath(
	points2[32],
	{ x: -normal2.x, y: -normal2.y },
	35,
	-1,
);

/** 新路径生成后，课程卡在原位长出一次（grow）；首屏和普通切换不播放。 */
