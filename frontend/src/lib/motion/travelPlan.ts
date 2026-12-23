/**
 * 换页往哪走（docs/ui-design/12 §7.4）：只做判断，不碰动画。
 *
 * - 导航标签之间 `tab`：沿标签方向短横移；
 * - 按了页面里的控件 `grow`：新页面从它（或它所在的课程卡）长出来。来处不用页面标注，
 *   默认就是被按下的那个控件；
 * - 回到来时的那一页 `shrink`：缩回当初按下的控件；
 * - 其他：`forward` / `back`，没有来处时的普通进入。
 */
import { type OriginRect, rectOf } from "./origin";

export type TravelKind = "tab" | "grow" | "shrink" | "forward" | "back";

/** 按下到换页之间的有效期：按钮先请求再跳转时，超时就不算它带过去的。 */
export const PRESS_TTL_MS = 1500;

const PRESSABLE =
	"a[href], button, summary, [role='button'], [role='link'], [role='menuitem']";
export const STAGE_SELECTOR = "main [data-page-stage]";

/** 怎样在重新渲染过的页面里再找到同一个控件。 */
export interface TravelMark {
	card: string | null;
	tag: string;
	label: string;
	href: string | null;
	rect: OriginRect;
}

export interface TravelPress {
	/** 被按下的控件。 */
	control: HTMLElement;
	/** 它所在的课程卡（`data-travel-card`）：有就由整张卡长成新页面。 */
	card: HTMLElement | null;
	/** 按下那一刻的矩形：跳转时控件可能已经卸载（菜单项、浮层里的按钮）。 */
	rect: OriginRect;
	mark: TravelMark;
	/** 点的是主导航标签。 */
	tab: boolean;
	at: number;
}

export interface TravelPlan {
	kind: TravelKind;
	/** 换标签的方向：-1 往左、1 往右。 */
	direction: number;
	/** 来处的矩形（grow）。 */
	rect: OriginRect | null;
	/** 来处的元素，用来拍照（grow）；不在页面里时为 null。 */
	source: HTMLElement | null;
	/** 来处是一张卡（整张长成页面），还是一个小控件（页面从它的位置展开）。 */
	card: boolean;
	/** 要缩回哪里（shrink）。 */
	mark: TravelMark | null;
}

const PLAIN: TravelPlan = {
	kind: "forward",
	direction: 0,
	rect: null,
	source: null,
	card: false,
	mark: null,
};

let lastPress: TravelPress | null = null;
/** 每一页是从哪一页、哪个控件进来的。 */
const trail = new Map<string, { from: string; mark: TravelMark }>();

export function inViewport(el: Element) {
	const r = el.getBoundingClientRect();
	return (
		r.width > 0 &&
		r.height > 0 &&
		r.bottom > 0 &&
		r.right > 0 &&
		r.top < window.innerHeight &&
		r.left < window.innerWidth
	);
}

const labelOf = (el: Element) =>
	(el.getAttribute("aria-label") ?? el.textContent ?? "").trim();

function markOf(control: HTMLElement, card: HTMLElement | null): TravelMark {
	return {
		card: card?.dataset.travelCard ?? null,
		tag: control.tagName,
		label: labelOf(control),
		href: control.getAttribute("href"),
		rect: rectOf(card ?? control),
	};
}

/** 记下这次按下（click 捕获阶段，早于路由跳转）。 */
export function rememberPress(
	target: EventTarget | null,
	now = performance.now(),
): TravelPress | null {
	lastPress = null;
	if (!(target instanceof Element)) return null;
	const control = target.closest<HTMLElement>(PRESSABLE);
	if (!control) return null;
	const found = control.closest<HTMLElement>("[data-travel-card]");
	const card = found && inViewport(found) ? found : null;
	lastPress = {
		control,
		card,
		rect: rectOf(card ?? control),
		mark: markOf(control, card),
		tab: control.closest("[data-nav-tab]") !== null,
		at: now,
	};
	return lastPress;
}

/** 取走按下记录，只用一次：不清掉会被紧接着的程序跳转误用。 */
export function takePress(now = performance.now()): TravelPress | null {
	const hit = lastPress;
	lastPress = null;
	return hit && now - hit.at <= PRESS_TTL_MS ? hit : null;
}

/** 路径是第几个主导航标签；课程页、测验页这样的下级页面不算。 */
function tabIndex(path: string): number {
	return [...document.querySelectorAll("[data-nav-tab]")].findIndex(
		(tab) => tab.getAttribute("href") === path,
	);
}

/** 标签所属的一级页面：/leaf/某课 属于 /leaf。 */
const section = (path: string) => `/${path.split("/")[1] ?? ""}`;

function tabPlan(from: string, to: string): TravelPlan | null {
	const target = tabIndex(to);
	const current = tabIndex(section(from));
	if (target < 0 || current < 0 || target === current) return null;
	return { ...PLAIN, kind: "tab", direction: Math.sign(target - current) };
}

const growPlan = (press: TravelPress): TravelPlan => ({
	...PLAIN,
	kind: "grow",
	rect: press.rect,
	source: press.card ?? press.control,
	card: press.card !== null,
});

/**
 * 这次换页怎么走。回到“来时的那一页”自动认出来：控件不用标“返回”，点哪里回去都一样；
 * 去上一级页面（测验页 → 测验列表）也算往回。
 */
export function planTravel(
	press: TravelPress | null,
	from: string,
	to: string,
	isPop = false,
): TravelPlan {
	if (press?.tab || isPop) {
		const tab = tabPlan(from, to);
		if (tab && (press?.tab || tabIndex(from) >= 0)) return tab;
	}
	const cameFrom = trail.get(from);
	if (cameFrom?.from === to)
		return { ...PLAIN, kind: "shrink", mark: cameFrom.mark };
	const again = trail.get(to);
	if (isPop && again?.from === from) {
		const source = findMark(document, again.mark);
		if (source)
			return {
				...PLAIN,
				kind: "grow",
				rect: rectOf(source),
				source,
				card: again.mark.card !== null,
			};
	}
	if (
		isPop ||
		from.startsWith(`${to}/`) ||
		press?.control.closest("[data-travel-kind='back']")
	)
		return backPlan();
	if (!press) return PLAIN;
	trail.set(to, { from, mark: press.mark });
	return growPlan(press);
}

/** 往回但没有来时的记录（直接打开的课程页）：这一页讲的那门课在上一页有卡片，就缩回那张卡。 */
function backPlan(): TravelPlan {
	const key = document.querySelector<HTMLElement>(
		`${STAGE_SELECTOR} [data-travel-key]`,
	)?.dataset.travelKey;
	if (!key) return { ...PLAIN, kind: "back" };
	const rect = { x: 0, y: 0, width: 0, height: 0 };
	const mark = { card: key, tag: "", label: "", href: null, rect };
	return { ...PLAIN, kind: "shrink", mark };
}

/** 在（重新渲染过的）页面里找回同一个控件：同一张卡，或字样、去向都相同、离原处最近的那个。 */
export function findMark(
	root: ParentNode,
	mark: TravelMark,
): HTMLElement | null {
	if (mark.card !== null)
		return (
			[...root.querySelectorAll<HTMLElement>("[data-travel-card]")].find(
				(el) => el.dataset.travelCard === mark.card && inViewport(el),
			) ?? null
		);
	const away = (el: HTMLElement) => {
		const r = rectOf(el);
		return Math.hypot(r.x - mark.rect.x, r.y - mark.rect.y);
	};
	return (
		[...root.querySelectorAll<HTMLElement>(PRESSABLE)]
			.filter(
				(el) =>
					el.tagName === mark.tag &&
					el.getAttribute("href") === mark.href &&
					labelOf(el) === mark.label &&
					inViewport(el),
			)
			.sort((a, b) => away(a) - away(b))[0] ?? null
	);
}

export function resetTravelPlanForTest() {
	lastPress = null;
	trail.clear();
}
