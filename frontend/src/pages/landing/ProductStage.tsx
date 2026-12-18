import { motion, useScroll, useSpring, useTransform } from "framer-motion";
import { useRef } from "react";
import { useMotionTier } from "../../lib/motion";
import { SHOTS } from "./content";

/**
 * 首页第一屏的产品展示：真实的萌芽首页放在浏览器框里，先向后仰着，随页面滚动慢慢放平、靠近；
 * 两侧悬浮着叶茂讲解和成森成长的局部，景深不同，滚动时各走各的速度。
 * 只在 full 档跟随滚动；其余档位与减少动效直接是放平的样子。
 */
export function ProductStage() {
	const ref = useRef<HTMLDivElement>(null);
	const live = useMotionTier() === "full";
	const { scrollYProgress } = useScroll({
		target: ref,
		offset: ["start end", "center center"],
	});
	const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 30 });
	const rotateX = useTransform(progress, [0, 1], [24, 0]);
	const scale = useTransform(progress, [0, 1], [0.88, 1]);
	const nearY = useTransform(progress, [0, 1], [120, -24]);
	const farY = useTransform(progress, [0, 1], [60, 12]);

	return (
		<div className="lp-stage" ref={ref}>
			<div className="lp-stage-glow" aria-hidden="true" />
			<motion.figure
				className="lp-frame"
				style={live ? { rotateX, scale } : undefined}
			>
				<div className="lp-frame-beam" aria-hidden="true" />
				<div className="lp-frame-inner">
					<div className="lp-frame-bar" aria-hidden="true">
						<span className="lp-frame-dots">
							<i />
							<i />
							<i />
						</span>
						<span className="lp-frame-url">one-tree · 萌芽 学习首页</span>
					</div>
					<img
						className="lp-frame-shot"
						decoding="async"
						src={SHOTS.sprout}
						alt="萌芽学习首页：今日推荐的课程与本课进度，右侧是学习画像"
						width={2200}
						height={1375}
						fetchPriority="high"
					/>
				</div>
			</motion.figure>

			<motion.div
				className="lp-float lp-float--left"
				style={live ? { y: nearY } : undefined}
				aria-hidden="true"
			>
				<div className="lp-float-card">
					<span className="lp-float-label">叶茂 · 对照教材的讲解</span>
					<div className="lp-float-crop lp-float-crop--leaf">
						<img src={SHOTS.leaf} alt="" loading="lazy" decoding="async" />
					</div>
				</div>
			</motion.div>
			<motion.div
				className="lp-float lp-float--right"
				style={live ? { y: farY } : undefined}
				aria-hidden="true"
			>
				<div className="lp-float-card">
					<span className="lp-float-label">成森 · 通过的章节被点亮</span>
					<div className="lp-float-crop lp-float-crop--canopy">
						<img src={SHOTS.canopy} alt="" loading="lazy" decoding="async" />
					</div>
				</div>
			</motion.div>
		</div>
	);
}
