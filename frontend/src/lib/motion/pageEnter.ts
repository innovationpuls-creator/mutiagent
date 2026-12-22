/**
 * 新页面怎么进来（docs/ui-design/12 §7.4）。动的是真的新页面，不是快照：
 * 从第一帧起就能点、能滚，中途换到别的页面也只是把它卸掉。
 */
import { motionTokens, travelMotion } from "../../styles/motion-tokens";
import { type OriginRect, rectOf } from "./origin";
import { clearPose, poseTransform, REST_TRANSFORM } from "./pose";
import type { TravelPlan } from "./travelPlan";

/** 换标签：整页从标签那一侧移进来的距离；靠后的几块再多移一点（primitives.css）。 */
export const TAB_SHIFT_PX = 28;
/** 没有来处时的上移（往里）/ 下移（往回）。 */
const PLAIN_SHIFT_PX = 10;
/** 从小控件展开时页面的起始大小：真从 44px 高的按钮放大到整屏，一帧要跳几十像素。 */
export const CONTROL_FROM_SCALE = 0.72;

export interface PagePose {
	x: number;
	y: number;
	scale: number;
}

/** 顶栏盖住页面顶上多高：卡片对齐的是看得见的那一段，照片不会爬到顶栏上。 */
export function coveredTop(stage: OriginRect): number {
	const nav = document
		.querySelector("[data-travel-chrome='nav']")
		?.getBoundingClientRect();
	return Math.max(0, (nav?.bottom ?? 0) - stage.y);
}

/**
 * 页面（落定在 `stage`）缩到来处时的姿态，变换原点在页面左上角。
 * 卡片：页面看得见的部分和卡片左上角重合、等宽；小控件：页面绕着控件的中心缩小。
 */
export function poseAtOrigin(
	origin: OriginRect,
	stage: OriginRect,
	card: boolean,
): PagePose {
	if (card) {
		const scale = origin.width / Math.max(stage.width, 1);
		return {
			x: origin.x - stage.x,
			y: origin.y - stage.y - coveredTop(stage) * scale,
			scale,
		};
	}
	const k = 1 - CONTROL_FROM_SCALE;
	return {
		x: (origin.x + origin.width / 2 - stage.x) * k,
		y: (origin.y + origin.height / 2 - stage.y) * k,
		scale: CONTROL_FROM_SCALE,
	};
}

interface Enter {
	pose: PagePose;
	timing: { duration: number; ease: readonly number[] };
	/** 不透明度从哪一段进度升到 1，起点是多少。 */
	fade: [number, number];
	from: number;
}

function enterOf(plan: TravelPlan, stage: OriginRect): Enter {
	const { fade } = travelMotion;
	const still = { x: 0, y: 0, scale: 1 };
	if (plan.kind === "grow" && plan.rect)
		return {
			pose: poseAtOrigin(plan.rect, stage, plan.card),
			timing: travelMotion.grow,
			fade: fade.grow,
			from: 0,
		};
	if (plan.kind === "shrink")
		return {
			pose: still,
			timing: travelMotion.shrink,
			fade: fade.shrink,
			from: 0,
		};
	if (plan.kind === "tab")
		return {
			pose: { ...still, x: plan.direction * TAB_SHIFT_PX },
			timing: motionTokens.routeStudent,
			fade: fade.near,
			from: travelMotion.nearFrom,
		};
	return {
		pose: {
			...still,
			y: plan.kind === "back" ? -PLAIN_SHIFT_PX : PLAIN_SHIFT_PX,
		},
		timing: motionTokens.routeStudent,
		fade: fade.near,
		from: travelMotion.nearFrom,
	};
}

/** 播放进入，返回播完的时刻。直接用 WAAPI：全程在合成线程上，播完不留内联样式。 */
export async function enterPage(
	el: HTMLElement,
	plan: TravelPlan,
): Promise<void> {
	const { pose, timing, fade, from } = enterOf(plan, rectOf(el));
	clearPose(el);
	if (typeof el.animate !== "function") return;
	const duration = timing.duration * 1000;
	const moving = el.animate(
		[
			{ transformOrigin: "0 0", transform: poseTransform(pose) },
			{ transformOrigin: "0 0", transform: REST_TRANSFORM },
		],
		{ duration, easing: `cubic-bezier(${timing.ease.join(",")})` },
	);
	el.animate(
		[
			{ opacity: from, offset: 0 },
			{ opacity: from, offset: fade[0] },
			{ opacity: 1, offset: fade[1] },
			{ opacity: 1, offset: 1 },
		],
		{ duration },
	);
	// 铺满整页的色调层跟着页面缩放会露出四条边：等页面快到位了再显出来。
	if (plan.kind === "grow")
		el.querySelector(".stage-tint")?.animate(
			[{ opacity: 0 }, { opacity: 0, offset: 0.45 }, { opacity: 1 }],
			{ duration },
		);
	// 页面中途被换掉时动画随元素一起取消。
	await moving.finished.catch(() => undefined);
}
