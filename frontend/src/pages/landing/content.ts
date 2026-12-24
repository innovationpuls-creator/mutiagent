/**
 * 首页素材（docs/ui-design/14）。截图拍自生产构建的真实界面，数据是 e2e/support 的离线夹具，不是模型输出。
 * 画面讲产品，文字只留一句：每屏一个短标题，每张卡只标阶段名。不编数字、不编评价。
 */
import branchShot from "./shots/branch.webp";
import canopyShot from "./shots/canopy.webp";
import forestShot from "./shots/forest.webp";
import leafShot from "./shots/leaf.webp";
import lesson1 from "./shots/lesson-1.webp";
import lesson2 from "./shots/lesson-2.webp";
import lesson3 from "./shots/lesson-3.webp";
import lesson4 from "./shots/lesson-4.webp";
import lesson5 from "./shots/lesson-5.webp";
import sproutShot from "./shots/sprout.webp";

export const SHOTS = {
	sprout: sproutShot,
	branch: branchShot,
	leaf: leafShot,
	forest: forestShot,
	canopy: canopyShot,
} as const;

export interface Stage {
	id: "sprout" | "branch" | "leaf" | "forest" | "canopy";
	name: string;
	role: string;
}

/** 五个阶段，沿弧线排开的五张真实界面。 */
export const STAGES: readonly Stage[] = [
	{ id: "sprout", name: "萌芽", role: "学习首页" },
	{ id: "branch", name: "繁枝", role: "学习路径" },
	{ id: "leaf", name: "叶茂", role: "课程学习" },
	{ id: "forest", name: "成林", role: "章节测验" },
	{ id: "canopy", name: "成森", role: "学习成长" },
];

/** 叶茂里的一段逐步动画（n! 与 2^n），五步各截一张。 */
export const LESSON_STEPS: readonly string[] = [
	lesson1,
	lesson2,
	lesson3,
	lesson4,
	lesson5,
];
