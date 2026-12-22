/**
 * 换页时旧页面的照片（浏览器原生视图过渡的伪元素）：只拍要走的东西——旧页面、按下的那张卡、
 * 两页共有的课程标题。新页面、导航、AI 角色、背景都是活的，照片不接收指针，所以全程可点。
 */
import { travelMotion } from "../../styles/motion-tokens";
import { type OriginRect, rectOf } from "./origin";
import { coveredTop, type PagePose, poseAtOrigin } from "./pageEnter";
import {
	findMark,
	inViewport,
	STAGE_SELECTOR,
	type TravelPlan,
} from "./travelPlan";

const HERO = "travel-hero";
const CARD = "travel-card";
const PAGE = "travel-page";

/** 找不到要缩回的控件时：旧页面原地略微退远、淡掉。 */
const RECEDE = 0.96;

const mainOf = (): ParentNode => document.querySelector("main") ?? document;
const stageOf = () => document.querySelector<HTMLElement>(STAGE_SELECTOR);

const keyedIn = (root: ParentNode) =>
	[...root.querySelectorAll<HTMLElement>("[data-travel-key]")].filter(
		inViewport,
	);

/**
 * 旧页面上飞过去的那一个元素（同一时刻只有一个焦点，多了就是满屏乱飞）：起点里（含起点自己）
 * 带标记、在视口里的；起点里没有或没有起点时取这一页讲的那门课。有好几个时取标了“当前”的，
 * 否则取第一个。
 */
export function heroSource(
	origin: HTMLElement | null,
	main: ParentNode,
): HTMLElement | null {
	const near = origin
		? [
				origin,
				...origin.querySelectorAll<HTMLElement>("[data-travel-key]"),
			].filter((el) => el.dataset.travelKey && inViewport(el))
		: [];
	const pool = near.length > 0 ? near : keyedIn(main);
	return pool.find((el) => el.hasAttribute("aria-current")) ?? pool[0] ?? null;
}

/**
 * 照片露出的范围（写在照片自己身上）：照片画在最上层，滚到顶栏底下、手机底部标签栏底下的
 * 部分本来看不见，裁掉。没滚动时顶栏底下只有色调层，不裁，免得留一条色界。
 */
function visiblePart(rect: OriginRect) {
	const edge = (name: string) =>
		document
			.querySelector(`[data-travel-chrome="${name}"]`)
			?.getBoundingClientRect();
	const scrolled =
		window.scrollY > 0 || (document.querySelector("main")?.scrollTop ?? 0) > 0;
	const top = scrolled ? Math.max(0, (edge("nav")?.bottom ?? 0) - rect.y) : 0;
	const tabs = edge("tabs");
	const floor =
		tabs && tabs.top > window.innerHeight / 2 ? tabs.top : window.innerHeight;
	const bottom = Math.max(0, rect.y + rect.height - floor);
	return `inset(${top}px 0 ${bottom}px 0)`;
}

export class TravelPhoto {
	private readonly named: HTMLElement[] = [];
	private key: string | null = null;
	private page: OriginRect | null = null;
	/** 照片最后停在哪里（grow 的卡片、shrink 的整页）。 */
	private target: { name: string; pose: PagePose } | null = null;

	constructor(private readonly plan: TravelPlan) {}

	private name(el: HTMLElement | null, name: string) {
		if (!el) return;
		el.style.setProperty("view-transition-name", name);
		el.dataset.travelNamed = "";
		this.named.push(el);
	}

	clear() {
		for (const el of this.named.splice(0)) {
			el.style.removeProperty("view-transition-name");
			delete el.dataset.travelNamed;
		}
	}

	/** 旧画面。 */
	takeOld() {
		const { plan } = this;
		const root = document.documentElement;
		root.dataset.travel = plan.kind;
		const stage = stageOf();
		if (stage) this.page = rectOf(stage);
		if (this.page)
			root.style.setProperty("--travel-page-clip", visiblePart(this.page));
		this.name(stage, PAGE);
		const card =
			plan.card && plan.source && stage?.contains(plan.source)
				? plan.source
				: null;
		if (card)
			root.style.setProperty("--travel-card-clip", visiblePart(rectOf(card)));
		const hero = heroSource(card, mainOf());
		this.key = hero?.dataset.travelKey ?? null;
		if (hero !== card) this.name(hero, HERO);
		this.name(card, CARD);
	}

	/** 新画面就绪：接住标题，算好照片要去哪里。此时新页面还在落定的位置上。 */
	takeNew() {
		this.clear();
		const title = keyedIn(mainOf()).find(
			(el) => el.dataset.travelKey === this.key,
		);
		this.name(title ?? null, HERO);
		const stage = stageOf();
		const { plan, page } = this;
		if (!stage || !page) return;
		const now = rectOf(stage);
		if (plan.kind === "grow" && plan.card && plan.rect) {
			const { rect } = plan;
			this.target = {
				name: CARD,
				pose: {
					x: now.x - rect.x,
					y: now.y + coveredTop(now) - rect.y,
					scale: now.width / Math.max(rect.width, 1),
				},
			};
			return;
		}
		if (plan.kind !== "shrink") return;
		const back = plan.mark && findMark(stage, plan.mark);
		this.target = {
			name: PAGE,
			pose: back
				? poseAtOrigin(rectOf(back), page, plan.mark?.card !== null)
				: {
						x: (page.width * (1 - RECEDE)) / 2,
						y: (window.innerHeight * (1 - RECEDE)) / 2,
						scale: RECEDE,
					},
		};
	}

	/** 过渡开始：照片和新页面同一条曲线、同样长。 */
	play() {
		if (!this.target) return;
		const { name, pose } = this.target;
		const root = document.documentElement;
		const pseudoElement = `::view-transition-group(${name})`;
		// 浏览器把组放在自己的坐标系里（手机上地址栏会带来偏移），从它此刻的矩阵接着算。
		const at = new DOMMatrix(getComputedStyle(root, pseudoElement).transform);
		const { duration, ease } =
			this.plan.kind === "grow" ? travelMotion.grow : travelMotion.shrink;
		root.animate(
			[
				{ transform: `translate(${at.e}px, ${at.f}px) scale(1)` },
				{
					transform: `translate(${at.e + pose.x}px, ${at.f + pose.y}px) scale(${pose.scale})`,
				},
			],
			{
				pseudoElement,
				duration: duration * 1000,
				easing: `cubic-bezier(${ease.join(",")})`,
				fill: "both",
			},
		);
	}

	/** 过渡结束或被顶掉：撤掉所有名字和标记。 */
	dispose() {
		this.clear();
		const root = document.documentElement;
		delete root.dataset.travel;
		root.style.removeProperty("--travel-page-clip");
		root.style.removeProperty("--travel-card-clip");
	}
}
