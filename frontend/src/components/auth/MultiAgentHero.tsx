import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";

import { INSTANT, useMotionTier } from "../../lib/motion";
import { storyMotion } from "../../styles/motion-tokens";
import { AgentSandtable } from "./AgentSandtable";

const STAGES = [
	{
		title: "读懂你",
		subtitle: "画像智能体从对话里整理你的目标和基础",
		icon: "〇",
	},
	{
		title: "对照教材",
		subtitle: "检索智能体在培养方案和教材里找依据",
		icon: "✦",
	},
	{ title: "排出路径", subtitle: "路径智能体按学期排好课程顺序", icon: "⎔" },
];

export function MultiAgentHero() {
	// 登录页叙事是装饰：只在 full 档播放，其他档位直接呈现终态（只改透明度和位移，不动 filter）。
	// 档位会在页面显示途中下降（连续长帧）：animate 始终保留终态，档位只决定挂载时从哪起、
	// 过渡是否瞬间完成。若降档时把 animate 撤掉，framer 会把透明度退回 initial 的 0，叙事就消失了。
	const reduceMotion = useMotionTier() !== "full";
	const [stageIndex, setStageIndex] = useState(0);

	return (
		<aside className="auth-art-canvas">
			{/* 巨大的呼吸光晕 */}
			{reduceMotion ? (
				<div className="ambient-sun" aria-hidden="true" />
			) : (
				<motion.div
					className="ambient-sun"
					aria-hidden="true"
					animate={{ scale: [0.96, 1.04], opacity: [0.66, 0.86] }}
					transition={storyMotion.sunBreath}
				/>
			)}

			<div
				className="canvas-hero"
				style={{
					display: "flex",
					flexDirection: "column",
					justifyContent: "flex-start",
					width: "100%",
					maxWidth: "none",
					flex: 1,
					minHeight: 0,
				}}
			>
				{/* Top Area: Prelude and Branding */}
				<div
					style={{
						display: "flex",
						flexDirection: "column",
						justifyContent: "flex-start",
						alignItems: "flex-start",
						width: "100%",
						maxWidth: "none",
					}}
				>
					{/* Brand Header — Logo + 品牌名 + 系统定义 */}
					<motion.div
						className="hero-brand-header"
						initial={reduceMotion ? false : { opacity: 0 }}
						animate={{ opacity: 1 }}
						transition={reduceMotion ? INSTANT : storyMotion.brandIn}
						style={{
							display: "flex",
							alignItems: "center",
							gap: "var(--space-12)",
							marginBottom: "var(--hero-brand-gap, var(--space-24))",
						}}
					>
						<div className="logo-pebble">
							<img src="/logo.png" alt="one-tree logo" className="hero-logo" />
						</div>
						<div
							style={{
								display: "flex",
								flexDirection: "column",
								gap: "var(--space-4)",
							}}
						>
							<div className="hero-brand-text">one-tree</div>
							<div
								className="hero-shoulder"
								style={{
									fontFamily: "var(--font-body)",
									fontSize: "var(--text-body-sm)",
									fontWeight: "var(--font-weight-regular)",
									color: "var(--color-text-secondary)",
									letterSpacing: "0.02em",
								}}
							>
								多智能体协同学习系统
							</div>
						</div>
					</motion.div>

					{/* Prelude — 主标题 */}
					<motion.h2
						className="hero-prelude"
						initial={reduceMotion ? false : { opacity: 0, y: 20 }}
						animate={{ opacity: 1, y: 0 }}
						transition={reduceMotion ? INSTANT : storyMotion.preludeIn}
						style={{ fontFamily: "var(--font-heading)" }}
					>
						从一句轻声的提问，到一张
						<motion.span
							initial={reduceMotion ? false : { opacity: 0 }}
							animate={{ opacity: 1 }}
							transition={reduceMotion ? INSTANT : storyMotion.accentIn}
							style={{ color: "oklch(70% 0.08 60)" }}
						>
							自然舒展
						</motion.span>
						的学习地图。
					</motion.h2>
				</div>

				{/* Bottom Area: Dynamic Choreography for Multi-Agent Features */}
				{/* 窄屏隐藏：手机上第一屏留给登录表单，演示动画只在宽屏放。 */}
				<motion.div
					className="hero-story"
					initial={reduceMotion ? false : { opacity: 0 }}
					animate={{ opacity: 1 }}
					transition={reduceMotion ? INSTANT : storyMotion.sandtableIn}
				>
					<div
						style={{
							minHeight: "var(--hero-stage-header-height, var(--space-64))",
							flexShrink: 0,
							display: "flex",
							alignItems: "center",
						}}
					>
						<AnimatePresence mode="wait">
							<motion.div
								key={stageIndex}
								initial={reduceMotion ? false : { opacity: 0, y: 15 }}
								animate={{ opacity: 1, y: 0 }}
								exit={{ opacity: 0, y: -15 }}
								transition={reduceMotion ? INSTANT : storyMotion.stageSwap}
								style={{
									display: "flex",
									alignItems: "center",
									gap: "var(--space-16)",
								}}
							>
								<div
									style={{
										fontFamily: "var(--font-mono)",
										fontSize: "var(--text-h2)",
										color: "var(--color-intent-active)",
										opacity: 0.8,
									}}
								>
									{STAGES[stageIndex].icon}
								</div>
								<div>
									<div
										style={{
											fontFamily: "var(--font-heading)",
											fontSize: "var(--text-h3)",
											fontWeight: "var(--font-weight-medium)",
											color: "var(--color-text-primary)",
											letterSpacing: "1px",
											marginBottom: "var(--space-4)",
										}}
									>
										{STAGES[stageIndex].title}
									</div>
									<div
										style={{
											fontFamily: "var(--font-body)",
											fontSize: "var(--text-body-sm)",
											color: "var(--color-text-whisper)",
											letterSpacing: "0.5px",
										}}
									>
										{STAGES[stageIndex].subtitle}
									</div>
								</div>
							</motion.div>
						</AnimatePresence>
					</div>

					<AgentSandtable setStageIndex={setStageIndex} />
				</motion.div>
			</div>
		</aside>
	);
}
