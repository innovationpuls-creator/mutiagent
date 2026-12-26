/**
 * 起因：系统记住刚才是谁、在哪一点引起了变化。
 * 所有动作默认从这一点出发；过了时限就不算数，那时必须写明来处（通常是 AI 角色）。
 */
import { getMotionTier } from "../../src/lib/motion";
import { setEnterFrom } from "../../src/lib/motion/stage";

export type Point = { x: number; y: number };
export interface Cause extends Point {
	el: Element | null;
	time: number;
	/** 在一排选项里换了一项：这一排、原来选中的那一项，和猜它朝哪一侧换。 */
	row?: Element | null;
	was?: Element | null;
	guess?: Point;
}

/** 超过这么久才发生的变化，已经不是这一下引起的。 */
const CAUSE_MS = 1000;
let last: Cause | null = null;

export function centerOf(from: Element | Point): Point {
	if (!(from instanceof Element)) return from;
	const r = from.getBoundingClientRect();
	return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/** 刚才那一下在哪里；没有，或已经过了时限，返回 null。 */
export const lastCause = (within = CAUSE_MS): Cause | null =>
	last && performance.now() - last.time <= within ? last : null;

/** 一排可以切换的东西：标签、导航。 */
const ROW = "[role='tablist'], nav";
const CURRENT =
	"[aria-selected='true'], [aria-current]:not([aria-current='false'])";
const ARROWS: Record<string, Point> = {
	ArrowRight: { x: 1, y: 0 },
	ArrowLeft: { x: -1, y: 0 },
	ArrowDown: { x: 0, y: 1 },
	ArrowUp: { x: 0, y: -1 },
};

/** 从 `was` 换到 `next`，朝哪一侧：长度为 1；没换或已经不在了返回 undefined。 */
function sideOf(
	next: Element | null | undefined,
	was: Element | null | undefined,
): Point | undefined {
	if (!next || !was || next === was || !was.isConnected) return undefined;
	const [a, b] = [centerOf(next), centerOf(was)];
	const [x, y] = [a.x - b.x, a.y - b.y];
	return Math.abs(x) >= Math.abs(y)
		? { x: Math.sign(x), y: 0 }
		: { x: 0, y: Math.sign(y) };
}

/**
 * 内容跟着选中的那一项走，而不是看这一排摆在页面哪里。
 * 先看现在选中的是谁（从最后一项按右键会绕回第一项，那是往左）；还没更新就用按下时的判断。
 */
const headingOf = ({ row, was, guess }: Cause) =>
	sideOf(row?.querySelector(CURRENT), was) ?? guess;

/** 从 `el` 朝起因看过去的方向，长度为 1；正对着或没有起因时返回 null。 */
export function causeDirection(
	el: Element,
	from: Element | Point | Cause | null,
) {
	if (!from) return null;
	const heading = "time" in from ? headingOf(from) : undefined;
	if (heading) return heading;
	const a = centerOf(from);
	const r = el.getBoundingClientRect();
	// 从离起因最近的那条边看过去：上方的按钮就是上方，不会因为内容很宽就变成左边。
	const near = {
		x: Math.min(r.right, Math.max(r.left, a.x)),
		y: Math.min(r.bottom, Math.max(r.top, a.y)),
	};
	const inside = near.x === a.x && near.y === a.y;
	const b = inside ? centerOf(el) : near;
	const [x, y] = [a.x - b.x, a.y - b.y];
	const length = Math.hypot(x, y);
	return length < 8 ? null : { x: x / length, y: y / length };
}

/** 按下的光从手指落下的那一点散开，留在按钮里面。 */
function light(button: HTMLElement, at: Point) {
	if (getMotionTier() !== "full") return;
	const r = button.getBoundingClientRect();
	button.style.setProperty("--press-x", `${at.x - r.left}px`);
	button.style.setProperty("--press-y", `${at.y - r.top}px`);
	button.animate(
		[
			{ opacity: 0, backgroundSize: "0 0" },
			{ opacity: 1, offset: 0.25 },
			{ opacity: 0, backgroundSize: `${r.width * 2.4}px ${r.width * 2.4}px` },
		],
		{
			duration: 520,
			easing: "cubic-bezier(0.2, 0.7, 0.2, 1)",
			pseudoElement: "::before",
		},
	);
}

const PRESSABLE = ".button:not(:disabled, [aria-disabled='true'])";

if (typeof document !== "undefined") {
	const note = (el: Element | null, at: Point, key = "") => {
		const row = el?.closest(ROW);
		const was = row?.querySelector(CURRENT);
		const next = key ? null : el?.closest("a, button, [role='tab']");
		const guess = row && key in ARROWS ? ARROWS[key] : sideOf(next, was);
		last = { ...at, el, time: performance.now(), row, was, guess };
	};
	const press = (el: Element | null, at: Point) => {
		const button = el?.closest<HTMLElement>(PRESSABLE);
		if (button) light(button, at);
	};
	const options = { capture: true, passive: true };
	// 按回车时动效库会补发一个没有坐标的指针事件：只认真的手指和鼠标。
	const pointer = (e: PointerEvent) => {
		if (!e.isTrusted) return;
		const at = { x: e.clientX, y: e.clientY };
		note(e.target as Element, at);
		if (e.type === "pointerdown") press(e.target as Element, at);
	};
	document.addEventListener("pointerdown", pointer, options);
	// 拖动、长按：松手的那一点才是起因。
	document.addEventListener("pointerup", pointer, options);
	document.addEventListener(
		"keydown",
		(e) => {
			const el = document.activeElement;
			if (e.repeat || !el || el === document.body) return;
			const arrow = e.key in ARROWS;
			if (!arrow && !["Enter", " ", "Home", "End"].includes(e.key)) return;
			note(el, centerOf(el), e.key);
			if (e.key === "Enter" || e.key === " ") press(el, centerOf(el));
		},
		options,
	);
	// 读屏软件和脚本触发的点击没有指针，也没有按键。
	document.addEventListener(
		"click",
		(e) => {
			const el = e.target as Element;
			if (e.detail === 0 && !lastCause(80)) note(el, centerOf(el));
		},
		options,
	);
	// 换整页时从哪一侧进来，也由起因决定。
	setEnterFrom((el) => causeDirection(el, lastCause()));
}
