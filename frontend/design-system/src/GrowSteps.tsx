/**
 * AI 内容在原位生长的步骤面板：叶茂页“生成本章内容”的那一块（样式同 leaf-generation.css），
 * 去掉了和课程数据的绑定，任何分步生成都能用。
 */
import { AlertCircle, Check, MinusCircle } from "lucide-react";
import type { ReactNode } from "react";
import type { UnitState } from "../../src/lib/ai-action/types";
import { Grow } from "../../src/lib/motion";

export interface GrowStep {
	id: string;
	/** 步骤名称，例如“讲解”“视频”。 */
	label: string;
	state: UnitState;
	/** 右边的说明：正在做什么，或者为什么没完成。不给时用默认说法。 */
	text?: string;
	icon?: ReactNode;
	/** 这一步的按钮，出错时放“重试”。 */
	action?: ReactNode;
}

export interface GrowStepsProps {
	title: string;
	steps: readonly GrowStep[];
	paused?: boolean;
}

const DEFAULT_TEXT: Record<UnitState, string> = {
	seed: "排队中",
	growing: "正在生成",
	ready: "完成",
	failed: "没有完成，可以重试",
	skipped: "已跳过",
};

const MARK: Partial<Record<UnitState, ReactNode>> = {
	ready: <Check aria-hidden="true" />,
	failed: <AlertCircle aria-hidden="true" />,
	skipped: <MinusCircle aria-hidden="true" />,
};

export function GrowSteps({ title, steps, paused = false }: GrowStepsProps) {
	return (
		<Grow className="leaf-grow">
			<p className="leaf-grow-title" role="status">
				{title}
			</p>
			<ol className="leaf-grow-steps" aria-label="生成步骤">
				{steps.map((step) => (
					<li key={step.id} className="leaf-grow-step" data-state={step.state}>
						<span className="leaf-grow-step-icon">{step.icon}</span>
						<span className="leaf-grow-step-label">{step.label}</span>
						<span className="leaf-grow-step-text" title={step.text}>
							{step.text ??
								(paused && step.state === "seed"
									? "等待继续"
									: DEFAULT_TEXT[step.state])}
						</span>
						{step.action ? (
							<span className="leaf-grow-step-action">{step.action}</span>
						) : null}
						<span className="leaf-grow-step-mark">{MARK[step.state]}</span>
					</li>
				))}
			</ol>
		</Grow>
	);
}
