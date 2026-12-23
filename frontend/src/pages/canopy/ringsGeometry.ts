// 在以 12 点钟为零度的 SVG 坐标系中计算课程年轮。
export type RingState = "done" | "current" | "future";
export interface RingChapterInput {
	id: string;
	label: string;
	title: string;
	state: RingState;
	sections: number;
	score: number | null;
	progress: number | null;
}
export interface RingBand {
	id: string;
	state: RingState;
	inner: number;
	outer: number;
	mid: number;
	segments: number;
	dash: string | null;
	ticks: number[];
	progressPath: string | null;
	endpoint: {
		x: number;
		y: number;
		labelX: number;
		labelY: number;
		anchor: "start" | "end";
	} | null;
	label: { pathId: string; d: string; text: string; full: string } | null;
}
export interface RingsLayout {
	bands: RingBand[];
	dense: boolean;
	pith: number;
	outer: number;
}

export const MAX_LABELED_RINGS = 6;
const PITH = 92;
const OUTER = 292;
const GAP = 1.5;
const FULL_CIRCLE = 360;
const LABEL_OFFSET = 16;
const LABEL_ARC_RATIO = 0.72;
const CHAR_WIDTH = 13 * 1.14;
const round = (value: number) => Math.round(value * 100) / 100 || 0;

export function pointAt(r: number, deg: number): { x: number; y: number } {
	const radians = (deg * Math.PI) / 180;
	return { x: round(r * Math.sin(radians)), y: round(-r * Math.cos(radians)) };
}

/** 生成顺时针圆弧，长弧通过 SVG 大弧标志区分。 */
export function arcPath(r: number, fromDeg: number, toDeg: number): string {
	const start = pointAt(r, fromDeg);
	const end = pointAt(r, toDeg);
	const sweep = toDeg - fromDeg;
	const clockwise =
		sweep >= 0 ? sweep : ((sweep % FULL_CIRCLE) + FULL_CIRCLE) % FULL_CIRCLE;
	return `M ${start.x} ${start.y} A ${round(r)} ${round(r)} 0 ${clockwise > 180 ? 1 : 0} 1 ${end.x} ${end.y}`;
}

export function truncateToArc(
	text: string,
	arcLength: number,
	charWidth = CHAR_WIDTH,
): string {
	const glyphs = [...text];
	const widths = glyphs.map((glyph) =>
		glyph.charCodeAt(0) <= 127 ? 0.55 * charWidth : charWidth,
	);
	if (widths.reduce((sum, width) => sum + width, 0) <= arcLength) return text;
	let available = arcLength - charWidth;
	if (available < 0) return "";
	let end = 0;
	for (const width of widths) {
		if (width > available) break;
		available -= width;
		end++;
	}
	return `${glyphs.slice(0, end).join("")}…`;
}

export function progressOf(
	sectionIds: string[],
	rememberedId: string | null,
): number | null {
	const index = rememberedId === null ? -1 : sectionIds.indexOf(rememberedId);
	return index < 0 ? null : (index + 0.5) / sectionIds.length;
}

function currentMark(
	chapter: RingChapterInput,
	outer: number,
): Pick<RingBand, "ticks" | "progressPath" | "endpoint"> {
	if (chapter.state !== "current")
		return { ticks: [], progressPath: null, endpoint: null };
	const progress = chapter.progress ?? 0;
	const angle = progress >= 1 ? 359.9 : Math.max(0, progress) * FULL_CIRCLE;
	const point = pointAt(outer, angle);
	const label = pointAt(outer + LABEL_OFFSET, angle);
	return {
		ticks:
			chapter.sections <= 1
				? []
				: Array.from({ length: chapter.sections }, (_, index) =>
						round((index * FULL_CIRCLE) / chapter.sections),
					),
		progressPath: angle > 0 ? arcPath(outer, 0, angle) : null,
		endpoint: {
			...point,
			labelX: label.x,
			labelY: label.y,
			anchor: angle <= 180 ? "start" : "end",
		},
	};
}

function ringLabel(
	chapter: RingChapterInput,
	mid: number,
	pathId: string,
): NonNullable<RingBand["label"]> {
	const score =
		chapter.state === "done" && chapter.score !== null
			? ` · 最高 ${round(chapter.score)} 分`
			: "";
	const full = `${chapter.label} ${chapter.title}${score}`;
	const arc = Math.PI * mid * LABEL_ARC_RATIO;
	// 章名放不下时先保留编号和分数（“第一章 · 最高 81 分”），全名留在 title 里
	const short = score ? `${chapter.label}${score}` : full;
	const text =
		truncateToArc(full, arc) === full ? full : truncateToArc(short, arc);
	return { pathId, d: arcPath(mid, 270, 450), text, full };
}

function ringDash(chapter: RingChapterInput, mid: number): string | null {
	if (chapter.state !== "done" || chapter.sections <= 1) return null;
	const length = (2 * Math.PI * mid) / chapter.sections;
	return `${round(Math.max(0, length - GAP))} ${GAP}`;
}

/** 先按权重分配边界，再从相接的边界计算各圈几何。 */
export function layoutRings(
	chapters: RingChapterInput[],
	opts?: { idPrefix?: string },
): RingsLayout {
	const dense = chapters.length > MAX_LABELED_RINGS;
	const weights = chapters.map(({ state }) =>
		dense || state === "future" ? 1 : 1.45,
	);
	const total = weights.reduce((sum, weight) => sum + weight, 0);
	let sum = 0;
	let outer = PITH;
	const bands = chapters.map((chapter, index): RingBand => {
		const inner = outer;
		sum += weights[index];
		outer = round(PITH + ((OUTER - PITH) * sum) / total);
		const mid = round((inner + outer) / 2);
		return {
			id: chapter.id,
			state: chapter.state,
			inner,
			outer,
			mid,
			segments: chapter.sections,
			dash: ringDash(chapter, mid),
			...currentMark(chapter, outer),
			label: dense
				? null
				: ringLabel(chapter, mid, `${opts?.idPrefix ?? "ring"}-${index}`),
		};
	});
	return { bands, dense, pith: PITH, outer: OUTER };
}
