/**
 * 接力：上一个动作停在哪里，下一个动作就从哪里开始。
 * 请求从按下的控件飞进 AI；AI 接住，页面朝它倾一下；内容在原处写出来；结果从 AI 身上长出来，也收得回去。
 */
import { getMotionTier, motionBudget } from "../../src/lib/motion";
import { centerOf, lastCause, type Point } from "./cause";
import { hold, leaning, letGo, takeOver, transformOf } from "./live";
import { dip, isGathering } from "./wave";

const FADE = { duration: 120, easing: "linear" } as const;
const ended = (a: Animation) =>
	a.finished.then(
		() => true,
		() => false,
	);
/** 正在播的写字、送达、前倾：打印前直接播完，纸上不会缺半句。 */
const playing = new Set<Animation>();
function track(a: Animation) {
	playing.add(a);
	const off = () => playing.delete(a);
	a.finished.then(off, off);
	return a;
}
if (typeof window !== "undefined")
	addEventListener("beforeprint", () => {
		for (const a of playing) a.finish();
	});
const still = () => getMotionTier() === "minimal";
const rich = () => getMotionTier() === "full";

/** 弹簧在 `t` 秒时走到哪里：0 出发，1 停下。和令牌里的 land、gaze 是同一条公式。 */
function springAt(t: number, omega: number, zeta: number) {
	if (zeta >= 1) return 1 - Math.exp(-omega * t) * (1 + omega * t);
	const w = omega * Math.sqrt(1 - zeta * zeta);
	return (
		1 -
		Math.exp(-zeta * omega * t) *
			(Math.cos(w * t) + ((zeta * omega) / w) * Math.sin(w * t))
	);
}
const samples = (n: number) => Array.from({ length: n + 1 }, (_, i) => i / n);

/** AI 被碰到：压扁一下再弹回。 */
export function nudge(ai: Element) {
	if (still()) return;
	ai.animate(
		samples(24).map((p) => {
			const k = 1 - springAt(p * 0.62, 15, 0.42);
			return { scale: `${1 + 0.15 * k} ${1 - 0.13 * k}` };
		}),
		{ duration: 620 },
	);
}

/**
 * 页面朝一个点倾一下再回平，从那个点荡开一圈光。一次 AI 动作最多两次：接到请求、送出结果。
 * 光在内容底下走，不盖住字。`stage` 自己不要带整页的背景，否则倾的时候会露出边。
 */
export function leanTo(
	stage: HTMLElement,
	to: Element | Point,
	strength = 0.5,
) {
	if (!rich() || isGathering()) return;
	leaning.get(stage)?.stop();
	const at = centerOf(to);
	const box = stage.getBoundingClientRect();
	const zoom = stage.offsetWidth ? box.width / stage.offsetWidth : 1;
	const pool = document.createElement("span");
	pool.className = "ot-ripple";
	pool.setAttribute("aria-hidden", "true");
	const ring = document.createElement("i");
	ring.style.left = `${(at.x - box.left) / zoom}px`;
	ring.style.top = `${(at.y - box.top) / zoom}px`;
	pool.append(ring);
	stage.append(pool);
	const duration = 900;
	ring.animate(
		[
			{ scale: 0.12, opacity: 0 },
			{ opacity: 0.4 + 0.6 * strength, offset: 0.2 },
			{ scale: 0.6 + 0.6 * strength, opacity: 0 },
		],
		{
			duration,
			easing: "cubic-bezier(0.2, 0.65, 0.3, 1)",
			fill: "forwards",
		},
	);
	const { origin, flat, down } = dip(stage, at, strength);
	const own = stage.style.transformOrigin;
	stage.style.transformOrigin = origin;
	const lean = track(
		stage.animate(
			[
				{ transform: flat, easing: "cubic-bezier(0.33, 0, 0.3, 1)" },
				{
					transform: down,
					offset: 0.32,
					easing: "cubic-bezier(0.35, 0, 0.15, 1)",
				},
				{ transform: flat },
			],
			{ duration },
		),
	);
	const stop = () => {
		if (leaning.get(stage) !== entry) return;
		leaning.delete(stage);
		lean.cancel();
		pool.remove();
		stage.style.transformOrigin = own;
	};
	const entry = { stop };
	leaning.set(stage, entry);
	void ended(lean).then(stop);
}

/** 眼睛跟着一串点看过去：从此刻的朝向出发，看完回到它自己要看的地方，两头都不跳。 */
function follow(ai: Element, path: Point[], duration: number) {
	const eyes = ai.querySelector<HTMLElement>(".lp-mascot-eyes");
	if (!eyes) return null;
	const { x, y } = centerOf(ai);
	const reach = ai.getBoundingClientRect().width * 0.09;
	const total = duration + 260;
	const seen = path.map((p, i) => {
		const [dx, dy] = [p.x - x, p.y - y];
		const far = Math.hypot(dx, dy) || 1;
		const k = (reach * Math.min(1, far / 160)) / far;
		return {
			offset: ((i / (path.length - 1)) * duration) / total,
			transform: `translate(${dx * k}px, ${dy * k}px)`,
		};
	});
	return eyes.animate(
		[{}, ...seen.filter((f) => f.offset > 0.12), { easing: "ease-out" }],
		{ duration: total },
	);
}

export interface SendOptions {
	/** 从哪里出发；默认是刚才按下的那一点。 */
	from?: Element | Point;
	/** 接到时朝 AI 倾一下的页面。 */
	stage?: HTMLElement;
	/** 中途撤回：光掉头飞回按钮，AI 不接，页面不动。 */
	signal?: AbortSignal;
}

/** 光离画面上边至少这么远。 */
const EDGE = 20;

/** 光点一路上的位置：起步慢、进门快，像被 AI 吸过去。 */
function arc(start: Point, end: Point, steps: number[]): Point[] {
	const far = Math.hypot(end.x - start.x, end.y - start.y);
	const line = steps.map((p) => {
		const k = p * p * (2.2 - 1.2 * p);
		return {
			x: start.x + (end.x - start.x) * k,
			y: start.y + (end.y - start.y) * k,
			up: Math.sin(Math.PI * k),
		};
	});
	// 最高处也留在画面里：飞出去再掉回来，就看不出是谁交给了谁。
	const room = line.flatMap(({ y, up }) =>
		up > 0.05 ? [(y - EDGE) / up] : [],
	);
	const lift = Math.max(0, Math.min(120, far * 0.28, ...room));
	return line.map(({ x, y, up }) => ({ x, y: y - up * lift }));
}

/** 一滴光沿路飞：越快越长；进到 AI 身体里就被吸收，不停在脸上（`body` 是身体的半径）。 */
function dropFrames(
	path: Point[],
	steps: number[],
	size: number,
	opacity: number,
	body: number,
) {
	const end = path[path.length - 1];
	return steps.map((p, i) => {
		const a = path[Math.max(0, i - 1)];
		const b = path[Math.min(steps.length - 1, i + 1)];
		const pull = Math.min(0.7, Math.hypot(b.x - a.x, b.y - a.y) / 60);
		const deep = Math.hypot(end.x - path[i].x, end.y - path[i].y) / body;
		const taken = Math.min(1, Math.max(0, deep - 0.15));
		const s = size * (p < 0.14 ? 0.3 + 5 * p : 1 - 0.35 * p) * taken;
		const turn = Math.atan2(b.y - a.y, b.x - a.x);
		return {
			transform: `translate(${path[i].x}px, ${path[i].y}px) rotate(${turn}rad) scale(${s * (1 + pull)}, ${s * (1 - pull * 0.45)})`,
			opacity: opacity * Math.min(1, taken * 1.6),
		};
	});
}

/**
 * 把请求交给 AI：一滴光从按下的地方飞进 AI，它的眼睛跟着看，接住时动一下。
 * 接住了返回 true；中途用 `signal` 撤回，当场返回 false，光飞回出发的地方。
 */
export async function sendTo(
	ai: Element,
	{ from, stage, signal }: SendOptions = {},
): Promise<boolean> {
	if (signal?.aborted) return false;
	const start = from ? centerOf(from) : lastCause();
	if (!start || !rich()) return true;
	const end = centerOf(ai);
	const far = Math.hypot(end.x - start.x, end.y - start.y);
	const duration = Math.min(760, 420 + far * 0.35);
	const steps = samples(28);
	const path = arc(start, end, steps);
	const body = ai.getBoundingClientRect().width / 2;
	const sky = document.createElement("span");
	sky.className = "ot-flight";
	sky.setAttribute("aria-hidden", "true");
	const drops = [
		{ size: 1, late: 0, opacity: 1 },
		{ size: 0.55, late: 45, opacity: 0.55 },
		{ size: 0.32, late: 85, opacity: 0.55 },
	].map(({ size, late, opacity }) => {
		const drop = document.createElement("i");
		sky.append(drop);
		return drop.animate(dropFrames(path, steps, size, opacity, body), {
			duration,
			delay: late,
			fill: "both",
		});
	});
	document.body.append(sky);
	// 飞的时候页面滚动了：AI 去了哪里，光就跟到哪里。
	const keepUp = () => {
		const now = centerOf(ai);
		sky.style.translate = `${now.x - end.x}px ${now.y - end.y}px`;
	};
	const watch = { capture: true, passive: true };
	addEventListener("scroll", keepUp, watch);
	addEventListener("resize", keepUp, watch);
	const eyes = follow(ai, path, duration);
	void Promise.all(drops.map(ended)).then(() => {
		sky.remove();
		removeEventListener("scroll", keepUp, watch);
		removeEventListener("resize", keepUp, watch);
	});
	const caught = await new Promise<boolean>((resolve) => {
		const recall = () => {
			for (const a of [...drops, eyes]) a?.updatePlaybackRate(-1.6);
			resolve(false);
		};
		signal?.addEventListener("abort", recall, { once: true });
		void ended(drops[0]).then(() => {
			signal?.removeEventListener("abort", recall);
			resolve(true);
		});
	});
	if (!caught) return false;
	nudge(ai);
	if (stage) leanTo(stage, ai, 0.4);
	return true;
}

/** 刚出来时是原大的几成；其余靠柔边从 AI 身上铺开，字不会挤成一团。 */
const SMALL = 0.55;
/** 柔边占铺开半径的比例。 */
const SOLID = 0.7;

/** 结果从 AI 身上的哪一点长出来：它朝着落点的那条边，不从脸上长。 */
function rootOf(el: HTMLElement, from: Element | Point) {
	const own = el.style.transform;
	el.style.transform = "none";
	const r = el.getBoundingClientRect();
	el.style.transform = own;
	const zoom = el.offsetWidth ? r.width / el.offsetWidth : 1;
	const to = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
	let at = centerOf(from);
	if (from instanceof Element) {
		const b = from.getBoundingClientRect();
		at = {
			x: Math.min(b.right, Math.max(b.left, to.x)),
			y: Math.min(b.bottom, Math.max(b.top, to.y)),
		};
	}
	const x = (at.x - r.left) / zoom;
	const y = (at.y - r.top) / zoom;
	const [w, h] = [r.width / zoom, r.height / zoom];
	// 再远一点，把影子也露全。
	const far = Math.hypot(Math.max(x, w - x), Math.max(y, h - y)) + 72;
	return { x, y, far: far / SOLID };
}
type Root = ReturnType<typeof rootOf>;

/** 长到 `k` 时的样子：0 还在 AI 身上，1 到位。 */
function grownAt(k: number, { x, y, far }: Root): Keyframe {
	const r = Math.max(0, far * k);
	return {
		transform: `scale(${SMALL + (1 - SMALL) * k})`,
		maskSize: `${2 * r}px ${2 * r}px`,
		maskPosition: `${x - r}px ${y - r}px`,
	};
}

/** 正在长或正在收的结果：从哪一点长，此刻长到几成。 */
const grown = new WeakMap<HTMLElement, { root: Root; at: () => number }>();
const measure = (el: HTMLElement, root: Root) =>
	grown.set(el, {
		root,
		at: () => {
			const { a } = new DOMMatrixReadOnly(getComputedStyle(el).transform);
			return Math.min(1, (a - SMALL) / (1 - SMALL));
		},
	});

/** 收回去的东西不再接收操作；又长出来就恢复。 */
const folded = new WeakSet<HTMLElement>();
export function wake(el: HTMLElement) {
	if (folded.delete(el)) el.inert = false;
}

function dress(el: HTMLElement, root: Root) {
	el.style.transformOrigin = `${root.x}px ${root.y}px`;
	el.style.maskImage = `radial-gradient(closest-side, #000 ${SOLID * 100}%, rgb(0 0 0 / 0))`;
	el.style.maskRepeat = "no-repeat";
	el.style.maskClip = "no-clip";
}
function undress(el: HTMLElement) {
	for (const name of [
		"transform-origin",
		"mask-image",
		"mask-repeat",
		"mask-clip",
	])
		el.style.removeProperty(name);
	grown.delete(el);
}

/** 结果的一段动作：登记、播、收尾；被接手时返回 false。 */
async function runOn(el: HTMLElement, a: Animation, release = () => {}) {
	const stop = () => {
		a.cancel();
		undress(el);
		release();
	};
	hold(el, stop);
	const done = await ended(track(a));
	if (!letGo(el, stop)) return false;
	undress(el);
	release();
	return done;
}

/** 取走元素此刻的样子，清掉上一个动作留下的行内样式。 */
function take(el: HTMLElement) {
	const k = grown.get(el)?.at();
	const held = takeOver(el);
	el.style.opacity = "";
	el.style.transform = "";
	return { k, held };
}

/** 还没长完就来了别的动作：从此刻的大小很快长完。没有在长就返回 null。 */
export function catchUp(el: HTMLElement): Promise<void> | null {
	const root = grown.get(el)?.root;
	if (!root) return null;
	const { k = 1, held } = take(el);
	dress(el, root);
	const a = el.animate(
		samples(12).map((p) => ({
			...grownAt(k + (1 - k) * (1 - (1 - p) ** 3), root),
			opacity: (held?.opacity ?? 1) * (1 - p) + p,
		})),
		{ duration: 240 },
	);
	measure(el, root);
	return runOn(el, a).then(() => undefined);
}

/** 还没长完就要退场：停在此刻的大小淡掉，没露出来的部分不会冒出来。没有在长就返回 null。 */
export function fadeGrown(el: HTMLElement): Promise<void> | null {
	const root = grown.get(el)?.root;
	if (!root) return null;
	const { k = 1, held } = take(el);
	dress(el, root);
	const shape = grownAt(k, root);
	const a = el.animate(
		[
			{ ...shape, opacity: held?.opacity ?? 1 },
			{ ...shape, opacity: 0 },
		],
		FADE,
	);
	measure(el, root);
	return runOn(el, a).then((done) => {
		if (done) el.style.opacity = "0";
	});
}

/** AI 把结果送出来：结果从它身上长到落点，AI 动一下，页面朝它倾一下。中途收回去，从当时的大小接着走。 */
export async function deliver(
	el: HTMLElement,
	from: Element,
	stage?: HTMLElement,
) {
	wake(el);
	const { k, held } = take(el);
	const release = still() ? null : motionBudget.acquireMajor("arrive");
	if (!release) {
		await runOn(el, el.animate([{ opacity: held?.opacity ?? 0 }, {}], FADE));
		return;
	}
	nudge(from);
	if (stage) leanTo(stage, from, 0.8);
	const seconds = 0.68;
	const reach = samples(34).map((p) => springAt(p * seconds, 13, 0.74));
	if (held && k === undefined) {
		// 别的动作还没播完：从它停下的样子接着走到位。
		const [start, rest] = [transformOf(el, held), "matrix(1, 0, 0, 1, 0, 0)"];
		const a = el.animate(
			[{ transform: start, opacity: held.opacity }, { transform: rest }],
			{ duration: 320, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" },
		);
		await runOn(el, a, release);
		return;
	}
	const k0 = k ?? 0;
	const root = rootOf(el, from);
	dress(el, root);
	const grow = el.animate(
		reach.map((s, i) =>
			grownAt(i === reach.length - 1 ? 1 : k0 + (1 - k0) * s, root),
		),
		{
			duration: seconds * 1000,
			delay: held ? 0 : 90,
			fill: "backwards",
		},
	);
	measure(el, root);
	await runOn(el, grow, release);
}

/** 收回去：沿来时的路缩回 AI 身上，比出来快。播完由调用方移除。 */
export async function takeBack(el: HTMLElement, to: Element) {
	const seen = Number(getComputedStyle(el).opacity);
	const { k, held } = take(el);
	const opacity = held?.opacity ?? 1;
	folded.add(el);
	el.inert = true;
	if (!held && seen === 0) {
		// 已经收好、已经退场的，没有东西可收，不再冒出来。
		el.style.opacity = "0";
		return;
	}
	if (still()) {
		const fade = el.animate([{ opacity }, { opacity: 0 }], FADE);
		if (await runOn(el, fade)) el.style.opacity = "0";
		return;
	}
	const k0 = Math.min(1, k ?? 1);
	const root = rootOf(el, to);
	dress(el, root);
	// 别的动作还没播完：剩下的那点位移边收边消。
	const off =
		held && k === undefined ? new DOMMatrix(transformOf(el, held)) : null;
	const back = el.animate(
		samples(12).map((p) => ({
			...grownAt(k0 * (1 - p * p), root),
			translate: off ? `${off.e * (1 - p)}px ${off.f * (1 - p)}px` : "none",
			opacity: opacity * (p < 0.7 ? 1 : (1 - p) / 0.3),
		})),
		{ duration: 220 },
	);
	measure(el, root);
	if (await runOn(el, back)) {
		// 停在收好的样子，等调用方移除，不在最后一帧又冒出来。
		el.style.opacity = "0";
		nudge(to);
	}
}

/** 正在写的段落：停下来，把文字恢复成平常的样子。 */
const writing = new WeakMap<HTMLElement, () => void>();

/** 一段文字实际折成了哪几行：每行的上沿、高和右端，相对元素自己。 */
function linesOf(el: HTMLElement) {
	const box = el.getBoundingClientRect();
	const range = document.createRange();
	range.selectNodeContents(el);
	const lines: { top: number; bottom: number; right: number }[] = [];
	for (const r of range.getClientRects()) {
		if (!r.width) continue;
		const top = r.top - box.top;
		const bottom = r.bottom - box.top;
		const line = lines.find((l) => top < l.bottom - 4 && bottom > l.top + 4);
		if (!line) lines.push({ top, bottom, right: r.right - box.left });
		else {
			line.top = Math.min(line.top, top);
			line.bottom = Math.max(line.bottom, bottom);
			line.right = Math.max(line.right, r.right - box.left);
		}
	}
	return { lines, width: box.width, height: box.height };
}

/** 每秒写多少像素；一行最少、最多写多久。 */
const INK_SPEED = 900;
const SOFT = 56;

/**
 * 在原处写出来：一行接一行，笔尖是柔的，刚写下的字带一点珊瑚色，写完变回墨色。不改动文字本身。
 * 给了 `signal`，暂停时把这一句直接写完，不停在半个字上。
 */
export async function writeText(
	el: HTMLElement,
	{ delay = 0, signal }: { delay?: number; signal?: AbortSignal } = {},
) {
	writing.get(el)?.();
	writing.delete(el);
	const { lines, width, height } = linesOf(el);
	if (still() || signal?.aborted || !lines.length || lines.length > 12) {
		await ended(el.animate([{ opacity: 0 }, {}], FADE));
		return;
	}
	const edge = `linear-gradient(90deg, #000 calc(100% - ${SOFT}px), rgb(0 0 0 / 0))`;
	let clock = 0;
	const spans = lines.map((l) => {
		const run = Math.min(700, Math.max(240, (l.right / INK_SPEED) * 1000));
		const from = clock;
		// 下一行在这一行快写完时起笔，不断气。
		clock += run * 0.82;
		return { from, to: from + run, reach: l.right + SOFT };
	});
	const total = Math.max(...spans.map((s) => s.to));
	const stops = [...new Set(spans.flatMap((s) => [s.from, s.to]))].sort(
		(a, b) => a - b,
	);
	const at = (t: number) => ({
		offset: t / total,
		maskSize: spans
			.map((s, i) => {
				const k = Math.min(1, Math.max(0, (t - s.from) / (s.to - s.from)));
				const top = i ? lines[i - 1].bottom : 0;
				const bottom = i === lines.length - 1 ? height : lines[i].bottom;
				return `${(s.reach * k).toFixed(1)}px ${(bottom - top).toFixed(1)}px`;
			})
			.join(", "),
	});
	el.style.maskImage = lines.map(() => edge).join(", ");
	el.style.maskRepeat = "no-repeat";
	el.style.maskPosition = lines
		.map((_, i) => `0 ${i ? lines[i - 1].bottom.toFixed(1) : 0}px`)
		.join(", ");
	const ink = track(
		el.animate(
			stops.map((t) => at(t)),
			{ duration: total, delay, fill: "backwards" },
		),
	);
	const dry = track(
		el.animate(
			[
				{ color: "var(--color-primary-text)" },
				{ color: "var(--color-primary-text)", offset: 0.35 },
				{},
			],
			{ duration: total + 420, delay, fill: "backwards" },
		),
	);
	const finish = () => ink.finish();
	// 写到一半折行变了：量好的行已经不对，直接写完。
	const watch = new ResizeObserver(() => {
		if (Math.abs(el.getBoundingClientRect().width - width) > 1) finish();
	});
	watch.observe(el);
	signal?.addEventListener("abort", finish, { once: true });
	const clean = () => {
		watch.disconnect();
		signal?.removeEventListener("abort", finish);
		for (const name of ["mask-image", "mask-repeat", "mask-position"])
			el.style.removeProperty(name);
	};
	const quit = () => {
		clean();
		ink.cancel();
		dry.cancel();
	};
	writing.set(el, quit);
	await ended(ink);
	if (writing.get(el) !== quit) return;
	writing.delete(el);
	clean();
}
