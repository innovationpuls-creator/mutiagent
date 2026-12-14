import { getMotionTier } from "./environment";

/**
 * 学生自己点了按钮、要看的内容在视口外时，把它带进视口。
 * 这是框架里唯一的页面滚动入口：只用于学生主动的导航；AI 动作的结果一律原位出现、
 * 不滚动页面（MQ-10）。full 档平滑滚动，其余档位（减少动效、设备吃力）直接到位。
 */
export function bringIntoView(element: Element | null) {
	if (!element) return;
	element.scrollIntoView({
		block: "start",
		behavior: getMotionTier() === "full" ? "smooth" : "auto",
	});
}
