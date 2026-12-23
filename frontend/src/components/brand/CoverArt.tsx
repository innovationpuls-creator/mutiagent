import { Dithering } from "@paper-design/shaders-react";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import type { CoverTone } from "./courseMark";
import "../../styles/cover-art.css";

/** 双色印刷的纸色与印色，取自 --cover-1 / --cover-2（OKLCH 令牌，在 cover-art.css 里按色调给）。 */
const STOPS = ["--cover-1", "--cover-2"] as const;

/**
 * 着色器只认 hex / rgb，令牌是 OKLCH：借一个 1×1 画布让浏览器换算。
 * 没有画布（测试环境）时返回 null，封面退回 CSS 渐变底。
 */
function toRgb(color: string, ctx: CanvasRenderingContext2D): string {
	ctx.clearRect(0, 0, 1, 1);
	ctx.fillStyle = color;
	ctx.fillRect(0, 0, 1, 1);
	const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
	return `rgb(${r}, ${g}, ${b})`;
}

function readStops(el: HTMLElement): string[] | null {
	let ctx: CanvasRenderingContext2D | null = null;
	try {
		ctx = document
			.createElement("canvas")
			.getContext("2d", { willReadFrequently: true });
	} catch {
		return null;
	}
	if (!ctx) return null;
	const style = getComputedStyle(el);
	const raw = STOPS.map((name) => style.getPropertyValue(name).trim());
	if (raw.some((value) => value === "")) return null;
	const context = ctx;
	return raw.map((value) => toRgb(value, context));
}

let webgl: boolean | null = null;
/** 只探测一次；没有 WebGL2 的环境（测试用的 jsdom）连画布都不去建。 */
function webglAvailable(): boolean {
	if (webgl !== null) return webgl;
	if (typeof WebGL2RenderingContext === "undefined") {
		webgl = false;
		return webgl;
	}
	try {
		webgl = Boolean(document.createElement("canvas").getContext("webgl2"));
	} catch {
		webgl = false;
	}
	return webgl;
}

/**
 * 三档：hero（课程大封面，图形放大裁切出框）、banner（横条，图形露出一截）、
 * mark（80px 以下的圆盘和小方块：平涂底 + 完整的深墨图标，不挂着色器）。
 */
export type CoverSize = "hero" | "banner" | "mark";

interface CoverArtProps {
	tone: CoverTone;
	size?: CoverSize;
	/** 同一色调的封面各不相同：按课程算一个 0～1 的种子，决定波纹的位置。 */
	seed: number;
	className?: string;
	children?: ReactNode;
}

/**
 * 课程封面：借鉴 Risograph 双色叠印。纸色 + 一种印色用 Paper Shaders 的有序抖动
 * （Dithering，Apache-2.0，只画一帧、不跑动画循环）铺网点，学科图形用同色相的深墨描线，
 * 大封面放大裁切出框。小尺寸只平涂，不建 WebGL 画布。装饰用，对读屏隐藏。
 */
export function CoverArt({
	tone,
	size = "hero",
	seed,
	className,
	children,
}: CoverArtProps) {
	const self = useRef<HTMLDivElement>(null);
	const [colors, setColors] = useState<string[] | null>(null);
	useLayoutEffect(() => {
		// 色调变了要重读令牌
		void tone;
		const el = self.current;
		if (size === "mark" || !el || !webglAvailable()) return;
		setColors(readStops(el));
	}, [tone, size]);
	return (
		<div
			ref={self}
			className={["cover-art", className].filter(Boolean).join(" ")}
			data-tone={tone}
			data-size={size}
			aria-hidden="true"
		>
			{colors && size !== "mark" ? (
				<Dithering
					className="cover-art-shader"
					colorBack={colors[0]}
					colorFront={colors[1]}
					shape="warp"
					type="4x4"
					size={3}
					scale={0.9}
					speed={0}
					frame={seed * 9000}
					maxPixelCount={640 * 480}
				/>
			) : null}
			{children ? <div className="cover-art-mark">{children}</div> : null}
		</div>
	);
}

/** 课程名 → 0～1 的稳定种子（缺了键时给 0，不让封面拖垮整页）。 */
export function coverSeed(key: string | null | undefined): number {
	let hash = 0;
	for (const char of key ?? "") hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
	return (hash % 1000) / 1000;
}
