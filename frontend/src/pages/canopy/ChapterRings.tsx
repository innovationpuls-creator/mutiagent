import { useMemo } from "react";
import type { MascotLook } from "../../components/brand/Mascot";
import { PageAiMascot } from "../../components/brand/PageAiMascot";
import type {
	ChapterProgressRow,
	CourseProgress,
} from "../../components/home/courseProgress";
import type { CanopyFocus, FocusLegendItem } from "./canopyFocus";
import {
	layoutRings,
	pointAt,
	progressOf,
	type RingBand,
	type RingChapterInput,
	type RingState,
	type RingsLayout,
} from "./ringsGeometry";

const STATE_OF: Record<ChapterProgressRow["state"], RingState> = {
	passed: "done",
	available: "current",
	locked: "future",
};
/** 学完的圈从内到外木色逐圈加深，循环使用四档。 */
const WOOD_TONES = 4;
const TICK_HALF = 4;

function ringInputs(
	progress: CourseProgress | null,
	remembered: string | null,
): RingChapterInput[] {
	return (progress?.chapters ?? []).map((chapter) => {
		const state = STATE_OF[chapter.state];
		const ids = chapter.sections.map((section) => section.id);
		return {
			id: chapter.chapterId,
			label: chapter.label,
			title: chapter.title,
			state,
			sections: chapter.sectionsTotal,
			score: state === "done" ? chapter.bestScore : null,
			progress: state === "current" ? progressOf(ids, remembered) : null,
		};
	});
}

/** 角色的眼睛看向端点（“你在这里”）；没有端点时看向左边的大字句。 */
function lookToward(band: RingBand | undefined): MascotLook {
	const point = band?.endpoint;
	if (!point || (point.x === 0 && point.y < 0)) return "left";
	const angle = (Math.atan2(point.x, -point.y) * 180) / Math.PI;
	const looks: MascotLook[] = [
		"up",
		"up-right",
		"right",
		"down-right",
		"down",
		"down-left",
		"left",
		"up-left",
	];
	return looks[Math.round(((angle + 360) % 360) / 45) % 8];
}

function DoneRing({ band, index }: { band: RingBand; index: number }) {
	return (
		<g className="cn-ring" data-state="done">
			<circle
				className={`r-done r-wood-${(index % WOOD_TONES) + 1}`}
				r={band.mid}
				strokeWidth={band.outer - band.inner}
				strokeDasharray={band.dash ?? undefined}
				transform="rotate(-90)"
			/>
			<circle className="r-late" r={band.outer} />
		</g>
	);
}

function CurrentRing({ band }: { band: RingBand }) {
	return (
		<g className="cn-ring" data-state="current">
			<circle className="r-now" r={band.outer} />
			{band.ticks.map((deg) => {
				const a = pointAt(band.outer - TICK_HALF, deg);
				const b = pointAt(band.outer + TICK_HALF, deg);
				return (
					<line
						key={deg}
						className="r-tick"
						x1={a.x}
						y1={a.y}
						x2={b.x}
						y2={b.y}
					/>
				);
			})}
			{band.progressPath && <path className="r-prog" d={band.progressPath} />}
		</g>
	);
}

function RingShape({ band, index }: { band: RingBand; index: number }) {
	if (band.state === "done") return <DoneRing band={band} index={index} />;
	if (band.state === "current") return <CurrentRing band={band} />;
	return (
		<g className="cn-ring" data-state="future">
			<circle className="r-fut" r={band.outer} />
		</g>
	);
}

function Endpoint({ band, note }: { band: RingBand; note: string | null }) {
	const point = band.endpoint;
	if (!point) return null;
	return (
		<g className="r-here-g">
			<circle className="r-here" cx={point.x} cy={point.y} r={6} />
			{note && (
				<text
					className="r-here-t"
					x={point.labelX}
					y={point.labelY + 5}
					textAnchor={point.anchor}
				>
					{note}
				</text>
			)}
		</g>
	);
}

function RingLabels({ bands }: { bands: RingBand[] }) {
	return (
		<g className="r-label">
			{bands.map((band) =>
				band.label ? (
					<text key={band.id} dy={5} data-state={band.state}>
						<title>{band.label.full}</title>
						<textPath href={`#${band.label.pathId}`} startOffset="50%">
							{band.label.text}
						</textPath>
					</text>
				) : null,
			)}
		</g>
	);
}

/** 窄屏年轮下的图例：和圈同一种读法（实心、珊瑚弧、虚线）。 */
function RingsKey({ legend }: { legend: FocusLegendItem[] }) {
	if (legend.length === 0) return null;
	return (
		<ul className="cn-key" aria-hidden="true">
			{legend.map((item) => (
				<li key={item.state} data-state={item.state}>
					<i aria-hidden="true" />
					{item.label}
				</li>
			))}
		</ul>
	);
}

function RingsSvg({
	title,
	layout,
	done,
	note,
}: {
	title: string;
	layout: RingsLayout;
	done: boolean;
	note: string | null;
}) {
	const current = layout.bands.find((band) => band.state === "current");
	return (
		<svg
			viewBox="-320 -320 640 640"
			role="img"
			aria-labelledby="cn-rings-title"
		>
			<title id="cn-rings-title">{title || "这门课的章节"}</title>
			<defs>
				{layout.bands.map((band) =>
					band.label ? (
						<path key={band.id} id={band.label.pathId} d={band.label.d} />
					) : null,
				)}
			</defs>
			{layout.bands.map((band, index) => (
				<RingShape key={band.id} band={band} index={index} />
			))}
			{done && <circle className="r-bark" r={layout.outer} />}
			<circle className="r-pith" r={layout.pith} />
			{current && <Endpoint band={current} note={note} />}
			<RingLabels bands={layout.bands} />
		</svg>
	);
}

/** 当前那门课的同心年轮：每章一圈，学完实心、在学珊瑚弧、未学虚线；角色坐在中心。 */
export function ChapterRings({
	focus,
	progress,
	remembered,
}: {
	focus: CanopyFocus;
	progress: CourseProgress | null;
	remembered: string | null;
}) {
	const layout = useMemo(
		() =>
			layoutRings(ringInputs(progress, remembered), { idPrefix: "cn-ring" }),
		[progress, remembered],
	);
	const current = layout.bands.find((band) => band.state === "current");
	const currentLegend = focus.legend.find((item) => item.state === "current");
	const note =
		current?.progressPath && currentLegend ? currentLegend.label : null;
	const done = focus.kind === "done";
	return (
		<figure className="cn-rings" data-dense={layout.dense ? "" : undefined}>
			<div className="cn-tree">
				<RingsSvg
					title={focus.ringsTitle}
					layout={layout}
					done={done}
					note={note}
				/>
				<PageAiMascot
					size="stage"
					className="cn-mascot"
					mode={done ? "happy" : "follow"}
					look={done ? undefined : lookToward(current)}
				/>
			</div>
			<RingsKey legend={focus.legend} />
		</figure>
	);
}

function chapterNote(
	chapter: ChapterProgressRow,
	remembered: string | null,
): string {
	if (chapter.state === "passed")
		return `已通过 · 最高 ${chapter.bestScore} 分`;
	if (chapter.state === "locked") return "未开始";
	if (chapter.attempted) return "测验未通过";
	const section = chapter.sections.find((item) => item.id === remembered);
	return section ? `读到 ${section.label}` : "在学";
}

/** 章节列表：窄屏在年轮下面逐章写清状态；章数多到年轮不写圈名时宽屏也显示。 */
export function ChapterList({
	progress,
	remembered,
}: {
	progress: CourseProgress | null;
	remembered: string | null;
}) {
	const chapters = progress?.chapters ?? [];
	if (chapters.length === 0) return null;
	return (
		<ol className="cn-chapters" aria-label="章节">
			{chapters.map((chapter) => (
				<li key={chapter.chapterId} data-state={STATE_OF[chapter.state]}>
					<i aria-hidden="true" />
					<span>
						{chapter.label} {chapter.title}
					</span>
					<em>{chapterNote(chapter, remembered)}</em>
				</li>
			))}
		</ol>
	);
}
