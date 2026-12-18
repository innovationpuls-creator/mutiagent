import { MeshGradient } from "@paper-design/shaders-react";
import { useLayoutEffect, useRef, useState } from "react";
import { useMotionTier } from "../../lib/motion";
import "../../styles/warm-field.css";

const FIELD_VARS = [
	"--lp-field-1",
	"--lp-field-2",
	"--lp-field-3",
	"--lp-field-4",
	"--lp-field-5",
];

/**
 * 把 CSS 里定义的 OKLCH 颜色换算成着色器认得的 rgba() 字符串：交给 canvas 解析，读回像素。
 * 颜色只在样式里定义一次，脚本里不写颜色。
 */
function readColors(el: HTMLElement): string[] {
	const canvas = document.createElement("canvas");
	canvas.width = 1;
	canvas.height = 1;
	const ctx = canvas.getContext("2d", { willReadFrequently: true });
	if (!ctx) return [];
	const style = getComputedStyle(el);
	return FIELD_VARS.map((name) => {
		ctx.clearRect(0, 0, 1, 1);
		ctx.fillStyle = style.getPropertyValue(name).trim();
		ctx.fillRect(0, 0, 1, 1);
		const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
		return `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(3)})`;
	});
}

/** 只有在支持 WebGL2 的浏览器里才挂着色器，其余直接用样式里的静态渐变。 */
function canUseWebGl2() {
	if (typeof WebGL2RenderingContext === "undefined") return false;
	try {
		return !!document.createElement("canvas").getContext("webgl2");
	} catch {
		return false;
	}
}

/**
 * 首页、登录页与学生端外壳的招牌背景：满屏缓慢流动的暖色网格渐变（Paper Shaders · MeshGradient，Apache-2.0），
 * 叠一层极轻的颗粒，像纸面上晕开的晨光。full 档缓慢流动；其余档位与减少动效停在同一帧。
 * 着色器挂不上时，底下的 CSS 渐变就是静态版本。
 */
export function WarmField({
	variant = "hero",
}: {
	variant?: "hero" | "quiet" | "app";
}) {
	const ref = useRef<HTMLDivElement>(null);
	const [colors, setColors] = useState<string[] | null>(null);
	const live = useMotionTier() === "full";
	useLayoutEffect(() => {
		if (ref.current && canUseWebGl2()) setColors(readColors(ref.current));
	}, []);
	return (
		<div
			ref={ref}
			className={`lp-field lp-field--${variant}`}
			aria-hidden="true"
		>
			{colors ? (
				<MeshGradient
					className="lp-field-canvas"
					colors={colors}
					distortion={0.85}
					swirl={variant === "hero" ? 0.55 : 0.3}
					grainMixer={0.18}
					grainOverlay={0.12}
					speed={live ? (variant === "hero" ? 0.22 : 0.12) : 0}
					frame={4200}
					maxPixelCount={1920 * 1080}
					minPixelRatio={1}
				/>
			) : null}
			<div className="lp-field-veil" />
		</div>
	);
}
