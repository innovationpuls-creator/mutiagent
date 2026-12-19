import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { Mascot } from "../../components/brand/Mascot";
import { useMotionTier, useVerb } from "../../lib/motion";
import { LESSON_STEPS } from "./content";

/** 每一步停留的时间（毫秒），和样式里进度条的 --lesson-ms 一致。 */
const STEP_MS = 2800;

type CSSVars = React.CSSProperties & Record<`--${string}`, number | string>;

/** 窗口滚进视口时才自动播放；减少动效时不自动播放，只能点下面的刻度。 */
function useAutoStep(enabled: boolean) {
	const ref = useRef<HTMLElement>(null);
	const [step, setStep] = useState(0);
	const [visible, setVisible] = useState(false);
	useEffect(() => {
		const el = ref.current;
		if (!el || typeof IntersectionObserver === "undefined") return;
		const io = new IntersectionObserver(
			([entry]) => setVisible(entry.isIntersecting),
			{ threshold: 0.35 },
		);
		io.observe(el);
		return () => io.disconnect();
	}, []);
	useEffect(() => {
		if (!enabled || !visible) return;
		const timer = window.setInterval(
			() => setStep((current) => (current + 1) % LESSON_STEPS.length),
			STEP_MS,
		);
		return () => window.clearInterval(timer);
	}, [enabled, visible]);
	return { ref, step, setStep, playing: enabled && visible };
}

/**
 * 第二屏：一扇大窗口里播放叶茂真实生成的逐步动画（n! 与 2^n 的五步截图依次淡入），
 * AI 角色趴在窗口右上角看着。下面五个刻度跟着走，也可以点。
 */
export function LessonShowcase() {
	const reveal = useVerb("reveal");
	const tier = useMotionTier();
	const auto = useAutoStep(tier !== "minimal");
	return (
		<section
			className="lp-lesson"
			aria-labelledby="lp-lesson-title"
			ref={auto.ref}
		>
			<h2 id="lp-lesson-title" className="lp-section-title">
				每一节，
				<br />
				都一步一步讲清楚。
			</h2>
			<motion.figure
				className="lp-lesson-window"
				initial={reveal.pose({ opacity: 0, y: 48 })}
				whileInView={{ opacity: 1, y: 0, transition: reveal.enter }}
				viewport={{ once: true, amount: 0.2 }}
			>
				<Mascot size="md" className="lp-lesson-mascot" />
				<div className="lp-window-bar" aria-hidden="true">
					<i />
					<i />
					<i />
					<span>叶茂 · 逐步动画</span>
				</div>
				<div className="lp-lesson-frames">
					{LESSON_STEPS.map((src, index) => (
						<img
							key={src}
							src={src}
							alt={
								index === auto.step
									? `叶茂里真实生成的逐步动画：n! 与 2^n 的增长对比，第 ${index + 1} 步`
									: ""
							}
							aria-hidden={index === auto.step ? undefined : true}
							data-active={index === auto.step ? "" : undefined}
							loading="lazy"
							decoding="async"
						/>
					))}
				</div>
			</motion.figure>
			<StepTicks auto={auto} />
		</section>
	);
}

function StepTicks({ auto }: { auto: ReturnType<typeof useAutoStep> }) {
	return (
		<fieldset
			className="lp-lesson-ticks"
			style={{ "--lesson-ms": `${STEP_MS}ms` } as CSSVars}
		>
			<legend className="sr-only">动画步骤</legend>
			{LESSON_STEPS.map((src, index) => (
				<button
					key={src}
					type="button"
					aria-label={`第 ${index + 1} 步`}
					aria-pressed={index === auto.step}
					data-done={index < auto.step ? "" : undefined}
					data-playing={index === auto.step && auto.playing ? "" : undefined}
					onClick={() => auto.setStep(index)}
				>
					<span />
				</button>
			))}
		</fieldset>
	);
}
