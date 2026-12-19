import { StaticMeshGradient } from "@paper-design/shaders-react";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import type { CoverTone } from "./courseMark";
import "../../styles/cover-art.css";

/** 网格渐变的四个色点，取自 --cover-1..4（OKLCH 令牌，在 cover-art.css 里按色调给）。 */
const STOPS = ["--cover-1", "--cover-2", "--cover-3", "--cover-4"] as const;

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

interface CoverArtProps {
	tone: CoverTone;
	/** 同一色调的封面各不相同：按课程算一个 0～1 的种子，决定波纹的位置。 */
	seed: number;
	className?: string;
	children?: ReactNode;
}

/**
 * 课程封面：Paper Shaders 的静态网格渐变（Apache-2.0，只画一帧、不跑动画循环），
 * 上面叠一个白色线条图标。装饰用，对读屏隐藏。
 */
export function CoverArt({ tone, seed, className, children }: CoverArtProps) {
	const self = useRef<HTMLDivElement>(null);
	const [colors, setColors] = useState<string[] | null>(null);
	useLayoutEffect(() => {
		// 色调变了要重读令牌
		void tone;
		const el = self.current;
		if (!el || !webglAvailable()) return;
		setColors(readStops(el));
	}, [tone]);
	return (
		<div
			ref={self}
			className={["cover-art", className].filter(Boolean).join(" ")}
			data-tone={tone}
			aria-hidden="true"
		>
			{colors ? (
				<StaticMeshGradient
					className="cover-art-shader"
					colors={colors}
					positions={Math.round(seed * 40)}
					waveX={0.6}
					waveXShift={seed}
					waveY={0.8}
					waveYShift={1 - seed}
					mixing={0.75}
					grainMixer={0}
					grainOverlay={0.12}
					rotation={200 + seed * 60}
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
