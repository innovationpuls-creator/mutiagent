import {
	BookOpen,
	Boxes,
	Calculator,
	ChartColumn,
	CodeXml,
	Cpu,
	Database,
	KeyRound,
	Lightbulb,
	Link2,
	ListTree,
	type LucideIcon,
	Puzzle,
	Sigma,
	Waypoints,
} from "lucide-react";

/**
 * 课程的标识：一个线条图标 + 一个封面色调。替换以前的立体表情图标（文档 15）。
 * 图标只用单色线条（lucide），颜色留给封面的网格渐变；同一类课程同一色调，
 * 看颜色就知道是数学、编程还是数据类。
 */
/** mist：没解锁的课程，灰掉的封面。 */
export type CoverTone = "sky" | "plum" | "sage" | "coral" | "sand" | "mist";

export interface CourseMark {
	icon: LucideIcon;
	tone: CoverTone;
}

/** 课程名里的关键词 → 标识；先匹配到的优先，都不中时用一本书。 */
const RULES: ReadonlyArray<[RegExp, CourseMark]> = [
	[/数学|代数|几何|微积分|复杂度|离散/, { icon: Sigma, tone: "sky" }],
	[/哈希|散列|密码|加密|安全/, { icon: KeyRound, tone: "plum" }],
	[/链表|指针|引用/, { icon: Link2, tone: "sage" }],
	[/树|堆/, { icon: ListTree, tone: "sage" }],
	[/图|网络|遍历/, { icon: Waypoints, tone: "sage" }],
	[/排序|统计|概率|分析|数据挖掘/, { icon: ChartColumn, tone: "sky" }],
	[/数组|结构|栈|队列|集合|接口/, { icon: Boxes, tone: "sage" }],
	[/计算|数值|算术/, { icon: Calculator, tone: "sky" }],
	[/数据库|存储|文件/, { icon: Database, tone: "sand" }],
	[/系统|编译|体系|操作/, { icon: Cpu, tone: "sand" }],
	[
		/程序|编程|语言|Python|Java|C\b|开发|前端|后端/,
		{ icon: CodeXml, tone: "plum" },
	],
	[/算法|设计|模式|问题/, { icon: Puzzle, tone: "coral" }],
	[/导论|概论|基础|入门/, { icon: Lightbulb, tone: "coral" }],
];

const FALLBACK: CourseMark = { icon: BookOpen, tone: "coral" };

export function courseMarkOf(courseName: string): CourseMark {
	return RULES.find(([rule]) => rule.test(courseName))?.[1] ?? FALLBACK;
}
