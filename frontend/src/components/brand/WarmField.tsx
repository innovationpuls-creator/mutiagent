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

/**
 * 只有首页和登录页流动。学生端外壳（app）是学习的地方，背景不动：流动的着色器会让每页都有
 * 一个永不停的渲染循环（PF-4 要求空闲 rAF 为 0，6 倍降速下帧间隔也被拖慢），所以 app 不挂着色器。
 */
const FIELD_SPEED = { hero: 0.22, quiet: 0.12, app: 0 } as const;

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
 * 叠一层极轻的颗粒，像纸面上晕开的晨光。首页、登录页在 full 档缓慢流动；学生端外壳和其余档位、减少动效都停在同一帧。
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
		// 学生端外壳不挂着色器，只用样式里的静态渐变：它本来就停在一帧，WebGL 画布却仍是一个
		// 铺满视口的合成层，结果框、对话框升起时会多出一层（PF-5），每页还多一个 GL 上下文。
		if (variant !== "app" && ref.current && canUseWebGl2())
			setColors(readColors(ref.current));
	}, [variant]);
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
					speed={live ? FIELD_SPEED[variant] : 0}
					frame={4200}
					maxPixelCount={1920 * 1080}
					minPixelRatio={1}
				/>
			) : null}
			<div className="lp-field-veil" />
		</div>
	);
}
