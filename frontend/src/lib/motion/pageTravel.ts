/**
 * 换页的物理逻辑（docs/ui-design/12 §7.4）：新页面从“把你带过去的那个东西”出来。
 *
 * - 点了页面里的卡片、链接、按钮再换页：那个控件（或它用 `data-nav-from` 指定的外层卡片）
 *   自己长成新页面——容器变形，和表面打开同一套几何（containerMorph）。
 * - 点了顶部导航的另一个标签：新页面从那个标签所在的方向滑进来（标签在右，页面从右边来），
 *   和导航高亮块的移动方向一致。
 * - 后退、前进、直接打开链接：没有按下的控件，只做普通进入。
 *
 * 按下时就要把起点拍下来：换页的同一次提交里旧页面就卸载了。拍下的是一张“照片”：
 * 计算后的样式逐个写到副本上，脱离原来的页面也还是原来的样子。
 */
import { type MorphRun, morphOpen, supportsMorph } from "./containerMorph";
import { type OriginRect, rectOf } from "./origin";

/** 按下到换页之间的有效期：超过就当作和这次换页无关（例如按钮先请求再跳转）。 */
export const NAV_PRESS_TTL_MS = 1500;
/** 照片最多复制这么多个元素的样式：再多只留外框（照片前 35% 就淡出了）。 */
const SNAPSHOT_MAX_NODES = 160;
/** 标签切换时新页面滑入的距离（px）。 */
export const TAB_SLIDE_PX = 72;
export const TAB_SLIDE_MS = 360;
/** 减速曲线：从侧面带着速度进来、在原位停稳，不过冲。 */
const TAB_SLIDE_EASING = "cubic-bezier(0.2, 0, 0, 1)";

export interface NavPress {
	rect: OriginRect;
	/** 起点控件的照片（已脱离文档）；标签切换没有照片。 */
	snapshot: HTMLElement | null;
	/** 点的是导航标签：-1 从左边来，1 从右边来，0 原地。 */
	tabDirection: number | null;
	at: number;
}

let last: NavPress | null = null;

const PRESSABLE = "a[href], button, [role='button'], [role='link']";

/**
 * 起点：按下的控件；控件写了 `data-nav-from="选择器"` 时用它外层匹配的卡片
 * （例如“查看完整路径”让整条路径卡片长成繁枝页）。
 */
function originOf(target: Element): HTMLElement | null {
	const pressed = target.closest<HTMLElement>(PRESSABLE);
	if (!pressed) return null;
	const from = pressed.dataset.navFrom;
	return (from && pressed.closest<HTMLElement>(from)) || pressed;
}

/**
 * 照片需要的样式：盒子、排版、颜色、圆角阴影。逐个复制全部计算样式（约 400 个属性）
 * 实测一张 44 个元素的卡片要 200ms，只取看得见的这些约 1/6。
 */
const SNAPSHOT_PROPS = [
	"display",
	"box-sizing",
	"width",
	"height",
	"min-width",
	"min-height",
	"padding-top",
	"padding-right",
	"padding-bottom",
	"padding-left",
	"margin-top",
	"margin-right",
	"margin-bottom",
	"margin-left",
	"border-top-width",
	"border-right-width",
	"border-bottom-width",
	"border-left-width",
	"border-top-style",
	"border-right-style",
	"border-bottom-style",
	"border-left-style",
	"border-top-color",
	"border-right-color",
	"border-bottom-color",
	"border-left-color",
	"border-top-left-radius",
	"border-top-right-radius",
	"border-bottom-right-radius",
	"border-bottom-left-radius",
	"background-color",
	"background-image",
	"background-size",
	"background-position",
	"background-repeat",
	"box-shadow",
	"opacity",
	"visibility",
	"overflow-x",
	"overflow-y",
	"color",
	"font-family",
	"font-size",
	"font-weight",
	"font-style",
	"line-height",
	"letter-spacing",
	"text-align",
	"text-decoration-line",
	"text-transform",
	"text-overflow",
	"white-space",
	"word-break",
	"vertical-align",
	"list-style-type",
	"-webkit-line-clamp",
	"-webkit-box-orient",
	"flex-direction",
	"flex-wrap",
	"flex-grow",
	"flex-shrink",
	"flex-basis",
	"align-items",
	"align-self",
	"align-content",
	"justify-content",
	"justify-items",
	"row-gap",
	"column-gap",
	"grid-template-columns",
	"grid-template-rows",
	"grid-auto-flow",
	"grid-auto-columns",
	"grid-column-start",
	"grid-column-end",
	"grid-row-start",
	"grid-row-end",
	"position",
	"top",
	"right",
	"bottom",
	"left",
	"z-index",
	"fill",
	"stroke",
	"stroke-width",
	"object-fit",
];

function copyStyles(from: Element, to: HTMLElement) {
	const cs = getComputedStyle(from);
	for (const prop of SNAPSHOT_PROPS)
		to.style.setProperty(prop, cs.getPropertyValue(prop));
}

/** 起点控件的照片：结构用 cloneNode，样式逐个元素写成内联（不再依赖原来的祖先选择器）。 */
export function snapshotElement(source: HTMLElement): HTMLElement {
	const clone = source.cloneNode(true) as HTMLElement;
	const originals = [source, ...source.querySelectorAll("*")];
	const copies = [clone, ...clone.querySelectorAll("*")];
	if (originals.length > SNAPSHOT_MAX_NODES) {
		clone.replaceChildren();
		copyStyles(source, clone);
	} else {
		originals.forEach((el, i) => {
			const copy = copies[i];
			if (copy instanceof HTMLElement || copy instanceof SVGElement)
				copyStyles(el, copy as HTMLElement);
		});
	}
	// 照片按外框摆放，自己的定位、变换、动画都不要。
	for (const prop of ["position", "inset", "transform", "translate", "scale"])
		clone.style.removeProperty(prop);
	return clone;
}

function tabDirection(origin: Element): number | null {
	const tab = origin.closest<HTMLElement>("[data-nav-tab]");
	if (!tab) return null;
	const bar = tab.parentElement;
	if (!bar) return null;
	const tabs = [...bar.querySelectorAll<HTMLElement>("[data-nav-tab]")];
	const to = tabs.indexOf(tab);
	const from = tabs.findIndex((t) => t.getAttribute("aria-current") === "page");
	if (from === -1 || to === -1) return 0;
	return Math.sign(to - from);
}

/** 记下这次按下（click 捕获阶段调用，早于路由跳转）。 */
export function rememberNavPress(
	target: EventTarget | null,
	now = performance.now(),
) {
	if (!(target instanceof Element)) return;
	const origin = originOf(target);
	if (!origin || origin.closest("[data-morph-ghost]")) return;
	const direction = tabDirection(origin);
	// 在别的导航区（头像菜单、标志）里按下：没有空间上的来处，交给普通进入。
	if (direction === null && origin.closest("nav[aria-label='主导航']")) {
		last = null;
		return;
	}
	last = {
		rect: rectOf(origin),
		snapshot: direction === null ? snapshotElement(origin) : null,
		tabDirection: direction,
		at: now,
	};
}

/** 取走按下记录：有效期内返回并清除，否则返回 null。 */
export function takeNavPress(now = performance.now()): NavPress | null {
	const hit = last;
	last = null;
	if (!hit || now - hit.at > NAV_PRESS_TTL_MS) return null;
	return hit;
}

export function forgetNavPress() {
	last = null;
}

/** 在文档上监听按下（捕获阶段）；后退、前进作废已有的记录。返回卸载函数。 */
export function installNavPressCapture(): () => void {
	const onClick = (event: MouseEvent) => rememberNavPress(event.target);
	document.addEventListener("click", onClick, true);
	window.addEventListener("popstate", forgetNavPress);
	return () => {
		document.removeEventListener("click", onClick, true);
		window.removeEventListener("popstate", forgetNavPress);
	};
}

/** 新页面可见的那一块（页面可能比视口高）：变形长到这里。 */
function visibleRect(el: HTMLElement): OriginRect {
	const r = el.getBoundingClientRect();
	const top = Math.max(r.top, 0);
	const bottom = Math.max(top + 1, Math.min(r.bottom, window.innerHeight));
	return { x: r.left, y: top, width: r.width, height: bottom - top };
}

/**
 * 新页面不在外壳里：外壳几乎长满（70%）才淡入，不会露在外壳边界之外；
 * 外壳最后 20% 化开，留下新页面本身。
 */
const PAGE_STOPS: {
	contentStops: [number, number][];
	shellStops: [number, number][];
} = {
	contentStops: [
		[0, 0],
		[0.7, 0],
		[1, 1],
	],
	shellStops: [
		[0, 0],
		[0.12, 1],
		[0.8, 1],
		[1, 0],
	],
};

/** 外壳挂在新页面前面（导航之下）、按页面可见区域摆好；新页面临时提到外壳之上。 */
function mountShell(el: HTMLElement) {
	const host = document.createElement("div");
	host.setAttribute("aria-hidden", "true");
	host.dataset.pageTravel = "";
	const shell = document.createElement("div");
	shell.className = "page-travel-shell";
	host.appendChild(shell);
	el.before(host);
	const rest = visibleRect(el);
	Object.assign(shell.style, {
		left: `${rest.x}px`,
		top: `${rest.y}px`,
		width: `${rest.width}px`,
		height: `${rest.height}px`,
	});
	const { zIndex, position } = el.style;
	el.style.position = position || "relative";
	el.style.zIndex = "1";
	const cleanup = () => {
		host.remove();
		el.style.zIndex = zIndex;
		el.style.position = position;
	};
	return { host, shell, rest, cleanup };
}

/**
 * 起点控件长成新页面：外壳（页面底色的大卡片）从控件的矩形长到页面可见区域，
 * 照片跟着放大并淡出，外壳几乎长满时新页面淡入，外壳在最后 20% 化开，留下新页面本身。
 */
export function playPageMorph(
	el: HTMLElement,
	press: NavPress,
): MorphRun | null {
	if (!supportsMorph() || !press.snapshot) return null;
	const { host, shell, rest, cleanup } = mountShell(el);
	const run = morphOpen(
		{
			shell,
			content: [el],
			source: null,
			ghostHost: host,
			sourceSnapshot: press.snapshot,
		},
		press.rect,
		rest,
		PAGE_STOPS,
	);
	return {
		finished: run.finished.then(cleanup),
		stop: () => {
			run.stop();
			cleanup();
		},
	};
}

/** 换到另一个导航标签：新页面从那个方向滑进来。 */
export function playTabSlide(
	el: HTMLElement,
	direction: number,
): MorphRun | null {
	if (!supportsMorph() || direction === 0) return null;
	const animation = el.animate(
		[
			{ transform: `translateX(${direction * TAB_SLIDE_PX}px)`, opacity: 0 },
			{ opacity: 1, offset: 0.5 },
			{ transform: "translateX(0px)", opacity: 1 },
		],
		{ duration: TAB_SLIDE_MS, easing: TAB_SLIDE_EASING },
	);
	return {
		finished: animation.finished.then(
			() => undefined,
			() => undefined,
		),
		stop: () => animation.cancel(),
	};
}
