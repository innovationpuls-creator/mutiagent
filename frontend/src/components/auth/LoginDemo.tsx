import { Check } from "lucide-react";
import { type CSSProperties, useEffect, useState } from "react";
import { useMotionTier } from "../../lib/motion";

/** 三个智能体各做一步；示例学生的说法和产出，只用来说明流程。 */
const STEPS = [
	{
		name: "画像",
		caption: "画像智能体从对话里整理你的目标和基础",
		results: ["目标：后端开发", "基础：C 语言一般", "节奏：每晚 1.5 小时"],
	},
	{
		name: "检索",
		caption: "检索智能体在培养方案和教材里找依据",
		results: ["软件工程培养方案", "对应教材章节", "前置知识点"],
	},
	{
		name: "路径",
		caption: "路径智能体按学期排好课程顺序",
		results: [
			"大一上 · 程序设计基础",
			"大一下 · 数据结构",
			"大二上 · 数据库系统",
		],
	},
] as const;

/** 每一步亮多久、全部完成后停多久再重来（毫秒）。 */
export const STEP_MS = 2400;
export const HOLD_MS = 3600;
const DONE = STEPS.length;

/**
 * 循环演示：一次只有一个焦点（正在做的那一步），做完的一步摆出产出，还没轮到的变淡。
 * 只在完整档播放；减少动效、精简档直接摆出全部做完的终态。页面不可见时暂停。
 */
function usePhase(live: boolean): number {
	const [phase, setPhase] = useState(live ? 0 : DONE);
	useEffect(() => {
		if (!live) {
			setPhase(DONE);
			return;
		}
		let timer = 0;
		const schedule = (next: number) => {
			timer = window.setTimeout(
				() => {
					if (document.hidden) return schedule(next);
					setPhase(next);
					schedule(next >= DONE ? 0 : next + 1);
				},
				next === 0 ? HOLD_MS : STEP_MS,
			);
		};
		setPhase(0);
		schedule(1);
		return () => window.clearTimeout(timer);
	}, [live]);
	return phase;
}

function stepState(index: number, phase: number) {
	if (index < phase) return "done";
	return index === phase ? "active" : "pending";
}

export function LoginDemo() {
	const live = useMotionTier() === "full";
	const phase = usePhase(live);
	return (
		<figure className="login-demo" aria-label="示例：一次对话之后会发生什么">
			<figcaption className="login-demo-head">
				<span>一次对话之后</span>
				<span className="login-demo-tag">示例</span>
			</figcaption>
			<p className="login-demo-ask">
				我是大一软件工程学生，C 语言基础一般，以后想做后端开发。
			</p>
			<ol className="login-steps">
				{STEPS.map((step, index) => {
					const state = stepState(index, phase);
					return (
						<li
							key={step.name}
							className="login-step"
							data-state={state}
							aria-current={state === "active" ? "step" : undefined}
						>
							<span className="login-step-mark" aria-hidden="true">
								{state === "done" ? <Check /> : index + 1}
							</span>
							<div className="login-step-body">
								<p className="login-step-title">
									<strong>{step.name}</strong>
									<span>{step.caption}</span>
								</p>
								<ul
									className={`login-step-results${index === DONE - 1 ? " is-path" : ""}`}
								>
									{step.results.map((result, i) => (
										<li key={result} style={{ "--i": i } as CSSProperties}>
											<span>{result}</span>
										</li>
									))}
								</ul>
								{state === "active" && live ? (
									<span
										key={phase}
										className="login-step-progress"
										style={{ "--step-ms": `${STEP_MS}ms` } as CSSProperties}
										aria-hidden="true"
									/>
								) : null}
							</div>
						</li>
					);
				})}
			</ol>
		</figure>
	);
}
