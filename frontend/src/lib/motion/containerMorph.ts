/**
 * 容器变形（container transform，docs/ui-design/12 §7.2 `rise`）：表面不是“从某处淡出来”，
 * 而是触发它的那个控件自己长大成表面，关闭时再缩回去变回那个控件。
 *
 * 物理约定（每一帧都成立）：
 * - 第一帧：外壳和起点控件的位置、宽、高重合；起点控件同时隐藏——它“变成”了外壳。
 * - 过程中：尺寸按比例匀速变化（对数插值：小的时候不会一下子跳大），中心随尺寸同步移动，
 *   四条边连续地从起点推到终点；起点内容的副本跟着外壳、等比放大并在前 35% 淡出；
 *   表面自己的内容从 30% 处淡入（再早会看到被压扁的文字）。
 * - 关闭从此刻的样子出发（打开到一半就关也不跳），最后一帧外壳回到起点控件此刻的矩形，
 *   起点控件重新出现，副本和外壳一起移除——没有“飞回去再淡掉”的残影。
 *
 * 只动合成线程上的 transform 与 opacity（浏览器原生 Web Animations）：外壳用不等比的
 * scale 表达宽高变化。时长按位移和尺寸比计算，远的、差得多的变形自然更慢。
 */
import { type OriginRect, rectOf } from "./origin";

/** 慢出、慢入：起点处看得清它从哪里出来，落定时不过冲。 */
export const MORPH_EASING = "cubic-bezier(0.4, 0, 0.6, 1)";
/** MORPH_EASING 的最大斜率（单位进度内变化的峰值倍数）。 */
const EASE_PEAK = 1.67;

const FRAME_MS = 1000 / 60;
const MAX_STEP_PX = 32;
/** 单帧尺寸变化的目标（对数）；差得更多的变形按 MAX_MS 走，单帧更大。 */
const MAX_STEP_LOG = Math.log(1.08);
/** 日常操作的上限（docs/ui-design/12 §7.4）：打开约 300ms，关闭不超过 180ms。 */
const MIN_MS = 220;
const MAX_MS = 300;
/** 关闭是“放下”，不需要被看清每一帧。 */
const CLOSE_FACTOR = 0.6;
/** 关键帧数：在关键帧之间是线性插值，12 段足以让对数插值看不出折线。 */
const STEPS = 12;

const centerOf = (r: OriginRect) => ({
	x: r.x + r.width / 2,
	y: r.y + r.height / 2,
});

const logRatio = (a: number, b: number) =>
	Math.abs(Math.log(Math.max(a, 1) / Math.max(b, 1)));

/** 打开的时长（毫秒）：按中心位移和尺寸比里更“费帧”的那个算。 */
export function morphDuration(from: OriginRect, to: OriginRect): number {
	const a = centerOf(from);
	const b = centerOf(to);
	const distance = Math.hypot(b.x - a.x, b.y - a.y);
	const ratio = Math.max(
		logRatio(to.width, from.width),
		logRatio(to.height, from.height),
	);
	const frames = Math.max(distance / MAX_STEP_PX, ratio / MAX_STEP_LOG);
	return Math.min(MAX_MS, Math.max(MIN_MS, frames * EASE_PEAK * FRAME_MS));
}

/** 收回去的时长。 */
export const closeDuration = (from: OriginRect, to: OriginRect) =>
	morphDuration(from, to) * CLOSE_FACTOR;

export interface ShellPose {
	x: number;
	y: number;
	sx: number;
	sy: number;
}

const REST_POSE: ShellPose = { x: 0, y: 0, sx: 1, sy: 1 };

/** 把一个落定在 `rest` 的元素摆到 `at` 上：中心对齐，宽高各自按比例缩放。 */
export function shellPose(at: OriginRect, rest: OriginRect): ShellPose {
	const a = centerOf(at);
	const b = centerOf(rest);
	return {
		x: a.x - b.x,
		y: a.y - b.y,
		sx: rest.width > 0 ? at.width / rest.width : 1,
		sy: rest.height > 0 ? at.height / rest.height : 1,
	};
}

export const shellTransform = (p: ShellPose) =>
	`translate(${p.x}px, ${p.y}px) scale(${p.sx}, ${p.sy})`;

/** 一个轴上：尺寸按对数插值，位置跟着尺寸走同样的比例（边是被“推”过去的）。 */
function axisAt(s0: number, s1: number, t0: number, t1: number, p: number) {
	const s = s0 * (s1 / s0) ** p;
	const q = Math.abs(s1 - s0) > 1e-4 ? (s - s0) / (s1 - s0) : p;
	return { s, t: t0 + (t1 - t0) * q };
}

/** 从姿态 a 到姿态 b 的 STEPS+1 个中间姿态。 */
export function posesBetween(a: ShellPose, b: ShellPose): ShellPose[] {
	return Array.from({ length: STEPS + 1 }, (_, i) => {
		const p = i / STEPS;
		const x = axisAt(a.sx, b.sx, a.x, b.x, p);
		const y = axisAt(a.sy, b.sy, a.y, b.y, p);
		return { x: x.t, y: y.t, sx: x.s, sy: y.s };
	});
}

/** 副本（照片）在外壳的某个姿态下：中心跟着外壳，按较小的比例等比缩放（不拉伸文字）。 */
function ghostTransform(pose: ShellPose, rest: OriginRect, at: OriginRect) {
	const rc = centerOf(rest);
	const gc = centerOf(at);
	const k = Math.min(
		(pose.sx * rest.width) / Math.max(at.width, 1),
		(pose.sy * rest.height) / Math.max(at.height, 1),
	);
	return `translate(${rc.x + pose.x - gc.x}px, ${rc.y + pose.y - gc.y}px) scale(${k})`;
}

/** 分段线性的不透明度：stops 是 [进度, 不透明度]，按进度取值。 */
function opacityAt(stops: [number, number][], p: number) {
	for (let i = 1; i < stops.length; i += 1) {
		const [p1, o1] = stops[i];
		const [p0, o0] = stops[i - 1];
		if (p <= p1)
			return p1 === p0 ? o1 : o0 + ((o1 - o0) * (p - p0)) / (p1 - p0);
	}
	return stops.at(-1)?.[1] ?? 1;
}

/**
 * 起点控件的视觉副本：放在它自己的矩形上，变形时跟着外壳走。
 * 只是一张“照片”：去掉 id、焦点和读屏语义，不接收指针。
 */
export function makeGhost(
	source: HTMLElement,
	rect: OriginRect,
	host: HTMLElement,
): HTMLElement {
	const ghost = source.cloneNode(true) as HTMLElement;
	ghost.removeAttribute("id");
	ghost.removeAttribute("data-motion-origin");
	// 照片不能和原件同名参加视图过渡（同名会让整次过渡作废）。
	ghost.removeAttribute("data-travel-chrome");
	for (const attr of [
		"data-travel-key",
		"data-travel-card",
		"data-travel-part",
	]) {
		ghost.removeAttribute(attr);
		for (const node of ghost.querySelectorAll(`[${attr}]`))
			node.removeAttribute(attr);
	}
	delete ghost.dataset.morphHidden;
	// 照片不能被当成原件找到：去掉 id 和测试标识。
	for (const node of [
		ghost,
		...ghost.querySelectorAll("[id], [data-testid]"),
	]) {
		node.removeAttribute("id");
		node.removeAttribute("data-testid");
	}
	ghost.setAttribute("aria-hidden", "true");
	ghost.setAttribute("inert", "");
	ghost.setAttribute("data-morph-ghost", "");
	Object.assign(ghost.style, {
		position: "fixed",
		left: `${rect.x}px`,
		top: `${rect.y}px`,
		// 页面正缩着等表面关闭时，量到的矩形比布局略小：按布局宽度放，单行的字不会折行。
		width: `${Math.max(rect.width, source.offsetWidth)}px`,
		height: `${rect.height}px`,
		margin: "0",
		boxSizing: "border-box",
		pointerEvents: "none",
		visibility: "visible",
		opacity: "0",
		transformOrigin: "50% 50%",
		zIndex: "1",
	});
	host.appendChild(ghost);
	return ghost;
}

/**
 * 起点控件“变成”了表面，打开期间不显示。用不透明度而不是 visibility：
 * 隐藏期间它仍可聚焦，关闭时焦点能回到它（visibility: hidden 会让 focus() 无效）。
 */
export function hideSource(el: HTMLElement) {
	if (el.dataset.morphHidden === undefined)
		el.dataset.morphHidden = el.style.opacity;
	el.style.opacity = "0";
}

/**
 * 表面开始关闭：从这一刻起不再接收指针，点得到身后的页面（样式见 primitives.css）。
 * 返回撤销函数：同一个元素还要继续用时（AI 对话框变回角色）调用。
 */
export function letPointerThrough(el: HTMLElement): () => void {
	el.dataset.leaving = "";
	return () => {
		delete el.dataset.leaving;
	};
}

export function showSource(el: HTMLElement) {
	const previous = el.dataset.morphHidden;
	if (previous === undefined) return;
	el.style.opacity = previous;
	delete el.dataset.morphHidden;
}

export interface MorphParts {
	/** 长大/缩回的那个元素（带背景、圆角、阴影）。 */
	shell: HTMLElement;
	/** 表面自己的内容：从 30% 处淡入、关闭时先淡出。 */
	content: HTMLElement[];
	/** 起点控件本身：变形期间和打开期间隐藏。 */
	source: HTMLElement | null;
	/** 副本挂在哪里（要在外壳之上、且不随外壳变换）。 */
	ghostHost: HTMLElement;
	/** 遮罩：跟着进度变暗、变亮。 */
	backdrop?: HTMLElement | null;
	/** 副本的模板：起点控件在变形时已换成别的样子（例如对话框收回 AI 角色）时传入。 */
	sourceSnapshot?: HTMLElement | null;
}

export interface MorphRun {
	finished: Promise<void>;
	stop: () => void;
}

/** 此刻屏幕上的样子：关闭从这里出发（打开到一半就关，也不跳）。 */
export interface MorphSnapshot {
	shellRect: OriginRect;
	shellOpacity: number;
	contentOpacity: number[];
	backdropOpacity: number;
}

export function snapshotMorph(parts: MorphParts): MorphSnapshot {
	const op = (el: Element) => Number(getComputedStyle(el).opacity);
	return {
		shellRect: rectOf(parts.shell),
		shellOpacity: op(parts.shell),
		contentOpacity: parts.content.map(op),
		backdropOpacity: parts.backdrop ? op(parts.backdrop) : 1,
	};
}

interface Track {
	el: HTMLElement;
	frames: Keyframe[];
	timing: KeyframeAnimationOptions;
}

/** 外壳和副本共用同一串姿态，逐帧严格同步。 */
function morphTracks(
	parts: MorphParts,
	poses: ShellPose[],
	rest: OriginRect,
	ghost: { el: HTMLElement; at: OriginRect; stops: [number, number][] } | null,
	shellStops: [number, number][],
	duration: number,
): Track[] {
	const timing = { duration, easing: MORPH_EASING, fill: "forwards" as const };
	const at = (i: number) => i / (poses.length - 1);
	const tracks: Track[] = [
		{
			el: parts.shell,
			frames: poses.map((pose, i) => ({
				offset: at(i),
				transform: shellTransform(pose),
				opacity: opacityAt(shellStops, at(i)),
			})),
			timing,
		},
	];
	if (ghost)
		tracks.push({
			el: ghost.el,
			frames: poses.map((pose, i) => ({
				offset: at(i),
				transform: ghostTransform(pose, rest, ghost.at),
				opacity: opacityAt(ghost.stops, at(i)),
			})),
			timing,
		});
	return tracks;
}

function play(tracks: Track[]): Animation[] {
	return tracks.map((t) => t.el.animate(t.frames, t.timing));
}

const done = (animations: Animation[]) =>
	Promise.all(animations.map((a) => a.finished.catch(() => a))).then(
		() => undefined,
	);

function cancelAll(animations: Animation[]) {
	for (const a of animations) a.cancel();
}

/** 浏览器支持 Web Animations（测试环境 jsdom 不支持：那里只切换状态，不播放变形）。 */
export const supportsMorph = () =>
	typeof Element !== "undefined" &&
	typeof Element.prototype.animate === "function";

type Stops = [number, number][];

/** 打开时：外壳在头 12% 显出来（副本圆角外不露出外壳被压扁的角）；副本前 35% 淡出。 */
const OPEN_SHELL: Stops = [
	[0, 0],
	[0.12, 1],
	[1, 1],
];
const OPEN_GHOST: Stops = [
	[0, 1],
	[0.08, 1],
	[0.35, 0],
	[1, 0],
];
/** 内容从 30% 处淡入，落定前就看得清；更早会看到被压扁的文字。 */
const OPEN_CONTENT: Stops = [
	[0, 0],
	[0.3, 0],
	[0.85, 1],
	[1, 1],
];
/** 关闭时：副本后半程淡入，最后 10% 外壳淡出、副本接住。 */
const CLOSE_GHOST: Stops = [
	[0, 0],
	[0.55, 0],
	[0.92, 1],
	[1, 1],
];
const steady = (o: number): Stops => [
	[0, o],
	[1, o],
];

function fadeTrack(
	el: HTMLElement,
	frames: Keyframe[],
	duration: number,
	easing = "linear",
): Animation {
	return el.animate(frames, { duration, easing, fill: "forwards" });
}

interface MorphPlan {
	from: ShellPose;
	to: ShellPose;
	rest: OriginRect;
	ghostAt: OriginRect;
	shellStops: Stops;
	ghostStops: Stops;
	duration: number;
}

/** 外壳、副本按同一串姿态同步变形；返回动画和副本（没有模板时为 null）。 */
function playMorph(parts: MorphParts, plan: MorphPlan) {
	const template = parts.sourceSnapshot ?? parts.source;
	const ghostEl = template
		? makeGhost(template, plan.ghostAt, parts.ghostHost)
		: null;
	const tracks = morphTracks(
		parts,
		posesBetween(plan.from, plan.to),
		plan.rest,
		ghostEl && { el: ghostEl, at: plan.ghostAt, stops: plan.ghostStops },
		ghostEl ? plan.shellStops : steady(plan.shellStops[0][1]),
		plan.duration,
	);
	return { animations: play(tracks), ghostEl };
}

function runOf(
	animations: Animation[],
	ghostEl: HTMLElement | null,
	onDone: (stopped: boolean) => void,
): MorphRun {
	let stopped = false;
	return {
		finished: done(animations).then(() => {
			ghostEl?.remove();
			onDone(stopped);
		}),
		stop: () => {
			stopped = true;
			cancelAll(animations);
			ghostEl?.remove();
		},
	};
}

/**
 * 打开：外壳从起点矩形 `from` 长到 `rest`（外壳落定时的矩形，不含 transform）。
 * `shellStops`、`contentStops` 改写外壳和内容的不透明度（换页时内容不在外壳里，要等外壳
 * 几乎长满才出现；外壳最后化开，留下新页面本身）。
 */
export function morphOpen(
	parts: MorphParts,
	from: OriginRect,
	rest: OriginRect,
	options: { shellStops?: Stops; contentStops?: Stops } = {},
): MorphRun {
	const duration = morphDuration(from, rest);
	const morph = playMorph(parts, {
		from: shellPose(from, rest),
		to: REST_POSE,
		rest,
		ghostAt: from,
		shellStops:
			options.shellStops ??
			(parts.sourceSnapshot || parts.source ? OPEN_SHELL : steady(1)),
		ghostStops: OPEN_GHOST,
		duration,
	});
	if (parts.source) hideSource(parts.source);
	const animations = [
		...morph.animations,
		...parts.content.map((el) =>
			fadeTrack(
				el,
				(options.contentStops ?? OPEN_CONTENT).map(([offset, opacity]) => ({
					offset,
					opacity,
				})),
				duration,
			),
		),
		...(parts.backdrop
			? [
					fadeTrack(
						parts.backdrop,
						[{ opacity: 0 }, { opacity: 1 }],
						duration,
						MORPH_EASING,
					),
				]
			: []),
	];
	// 落定姿态就是元素自己的样式（单位变换、不透明），撤掉动画不会有任何跳变。
	return runOf(animations, morph.ghostEl, (stopped) => {
		if (!stopped) cancelAll(animations);
	});
}

/**
 * 关到一半又打开：外壳从 `now`（此刻的样子）接着长回 `rest`，不从起点控件重来。
 * 起点控件仍在隐藏，不需要照片。
 */
export function morphResume(
	parts: MorphParts,
	rest: OriginRect,
	now: MorphSnapshot,
): MorphRun {
	const duration = morphDuration(now.shellRect, rest);
	if (parts.source) hideSource(parts.source);
	const { animations } = playMorph(
		{ ...parts, source: null, sourceSnapshot: null },
		{
			from: shellPose(now.shellRect, rest),
			to: REST_POSE,
			rest,
			ghostAt: now.shellRect,
			shellStops: steady(1),
			ghostStops: OPEN_GHOST,
			duration,
		},
	);
	const back = (el: HTMLElement, opacity: number) =>
		fadeTrack(el, [{ opacity }, { opacity: 1 }], duration, MORPH_EASING);
	animations.push(
		...parts.content.map((el, i) => back(el, now.contentOpacity[i] ?? 0)),
		...(parts.backdrop ? [back(parts.backdrop, now.backdropOpacity)] : []),
	);
	return runOf(animations, null, (stopped) => {
		if (!stopped) cancelAll(animations);
	});
}

/**
 * 关闭：外壳从 `now`（此刻的样子）缩到起点控件此刻的矩形 `to`，最后一帧起点控件重新出现。
 * `rest` 是外壳落定时的矩形。调用前先 snapshotMorph，再停掉打开的动画。
 */
export function morphClose(
	parts: MorphParts,
	rest: OriginRect,
	to: OriginRect,
	now: MorphSnapshot,
): MorphRun {
	const duration = closeDuration(to, now.shellRect);
	const o = now.shellOpacity;
	const morph = playMorph(parts, {
		from: shellPose(now.shellRect, rest),
		to: shellPose(to, rest),
		rest,
		ghostAt: to,
		shellStops: [
			[0, o],
			[0.9, o],
			[1, 0],
		],
		ghostStops: CLOSE_GHOST,
		duration,
	});
	const animations = [
		...morph.animations,
		...parts.content.map((el, i) =>
			fadeTrack(
				el,
				[{ opacity: now.contentOpacity[i] ?? 1 }, { opacity: 0 }],
				duration * 0.3,
			),
		),
		...(parts.backdrop
			? [
					fadeTrack(
						parts.backdrop,
						[{ opacity: now.backdropOpacity }, { opacity: 0 }],
						duration,
						MORPH_EASING,
					),
				]
			: []),
	];
	return runOf(animations, morph.ghostEl, (stopped) => {
		// 被打断（又要打开）时起点控件继续隐藏，由接手的一方负责。
		if (!stopped && parts.source) showSource(parts.source);
	});
}
