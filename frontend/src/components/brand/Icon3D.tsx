import type { CSSProperties } from "react";
import "../../styles/icon3d.css";

/**
 * Fluent Emoji 3D 图标（微软开源，MIT，许可证见 assets/fluent3d/LICENSE）。
 * 全站同一套立体小图标：课程按名字里的关键词挑一个，步骤按类型挑一个，
 * 不再每页自己画 SVG（文档 15）。
 */
const files = import.meta.glob<string>("../../assets/fluent3d/*.webp", {
	eager: true,
	import: "default",
	query: "?url",
});

export type Icon3DName =
	| "abacus"
	| "bar_chart"
	| "books"
	| "brick"
	| "check_mark_button"
	| "deciduous_tree"
	| "file_cabinet"
	| "gear"
	| "globe_with_meridians"
	| "key"
	| "laptop"
	| "light_bulb"
	| "link"
	| "locked"
	| "memo"
	| "open_book"
	| "puzzle_piece"
	| "seedling"
	| "sparkles"
	| "triangular_ruler"
	| "trophy"
	| "unlocked";

/** 图标的图片地址：SVG 里画图标（如成森图谱）时用 <image> 引用。 */
export function iconUrl(name: Icon3DName): string {
	return files[`../../assets/fluent3d/${name}.webp`] ?? "";
}

/** 课程名里的关键词 → 图标；先匹配到的优先，都不中时用一摞书。 */
const COURSE_RULES: ReadonlyArray<[RegExp, Icon3DName]> = [
	[/数学|代数|几何|微积分|复杂度|离散/, "triangular_ruler"],
	[/哈希|散列|密码|加密|安全/, "key"],
	[/链表|指针|引用/, "link"],
	[/树|堆/, "deciduous_tree"],
	[/图|网络|遍历/, "globe_with_meridians"],
	[/排序|统计|概率|分析|数据挖掘/, "bar_chart"],
	[/数组|结构|栈|队列|集合|接口/, "brick"],
	[/计算|数值|算术/, "abacus"],
	[/数据库|存储|文件/, "file_cabinet"],
	[/系统|编译|体系|操作/, "gear"],
	[/程序|编程|语言|Python|Java|C\b|开发|前端|后端/, "laptop"],
	[/算法|设计|模式|问题/, "puzzle_piece"],
	[/导论|概论|基础|入门/, "light_bulb"],
];

export function courseIconName(courseName: string): Icon3DName {
	return COURSE_RULES.find(([rule]) => rule.test(courseName))?.[1] ?? "books";
}

interface Icon3DProps {
	name: Icon3DName;
	/** 显示尺寸（CSS 长度）；图片本身是 160px，最大用到 80px 左右仍清晰。 */
	size?: string;
	className?: string;
}

/** 装饰用的立体图标：信息都在旁边的文字里，所以对读屏隐藏。 */
export function Icon3D({ name, size = "3rem", className }: Icon3DProps) {
	return (
		<img
			className={["icon3d", className].filter(Boolean).join(" ")}
			src={iconUrl(name)}
			alt=""
			aria-hidden="true"
			width={160}
			height={160}
			loading="lazy"
			decoding="async"
			// 尺寸给成变量：外层可以用 --icon3d-size 改大小，不必和内联样式抢优先级
			style={{ "--icon3d-default": size } as CSSProperties}
		/>
	);
}
