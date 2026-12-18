/**
 * 首页文案与素材（docs/ui-design/14）。截图是真实产品界面（测试账号、真实生成的内容），
 * 文案只写产品真正做的事，不编数字、不编用户评价。
 */
import branchShot from "./shots/branch.webp";
import canopyShot from "./shots/canopy.webp";
import forestShot from "./shots/forest.webp";
import leafShot from "./shots/leaf.webp";
import sproutShot from "./shots/sprout.webp";

export const SHOTS = {
	sprout: sproutShot,
	branch: branchShot,
	leaf: leafShot,
	forest: forestShot,
	canopy: canopyShot,
} as const;

export interface Stage {
	id: keyof typeof SHOTS;
	name: string;
	role: string;
	summary: string;
	points: readonly string[];
}

export const STAGES: readonly Stage[] = [
	{
		id: "sprout",
		name: "萌芽",
		role: "学习首页",
		summary: "每天打开就知道今天学什么。",
		points: [
			"今日推荐写明学到哪一章、下一步做什么",
			"画像随对话补全，随时可以改",
		],
	},
	{
		id: "branch",
		name: "繁枝",
		role: "学习路径",
		summary: "一整年的课，按学期排好。",
		points: [
			"培养方案的课和为你加的课分开标注",
			"课程按先后解锁，学完一门才开下一门",
		],
	},
	{
		id: "leaf",
		name: "叶茂",
		role: "课程学习",
		summary: "每一节都对照教材讲清楚。",
		points: [
			"讲解引用教材原文，附例题和代码",
			"可以一步步播放的动画，帮你看懂过程",
		],
	},
	{
		id: "forest",
		name: "成林",
		role: "章节测验",
		summary: "学完一章就测，过了才往下走。",
		points: ["题目从这一章的内容里出", "批改指出错在哪，可以接着追问"],
	},
	{
		id: "canopy",
		name: "成森",
		role: "学习成长",
		summary: "看得见自己一点点长起来。",
		points: ["知识图谱随着通过的章节被点亮", "成长报告引用你真实的作答"],
	},
];

export interface Agent {
	name: string;
	does: string;
	output: string;
}

export const AGENTS: readonly Agent[] = [
	{
		name: "画像智能体",
		does: "在对话里了解你的专业、年级、基础和目标",
		output: "一份可以随时修改的学习画像",
	},
	{
		name: "检索智能体",
		does: "对照你所在班级的培养方案和课程教材",
		output: "该学的课，以及每门课的教材原文",
	},
	{
		name: "路径智能体",
		does: "按学期排课，安排课程之间的先后",
		output: "一条按顺序解锁的学年路径",
	},
];

export const FACTS: readonly string[] = [
	"对照真实培养方案",
	"讲解来自教材原文",
	"每章都有测验",
];
