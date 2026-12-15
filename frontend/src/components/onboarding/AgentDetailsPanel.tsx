import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";
import styled from "styled-components";
import type { SessionAgentEvent } from "../../api/orchestration";
import { useVerb } from "../../lib/motion";
import { motionTokens } from "../../styles/motion-tokens";
import {
	type AgentStepStatus,
	currentProgressLabel,
	statusLabel,
} from "./agentSteps";

interface AgentDetailsPanelProps {
	id: string;
	agentSteps: AgentStepStatus[];
	agentEvents: SessionAgentEvent[];
	isPending: boolean;
}

/**
 * “执行详情”的开合。`present` 在滑出途中仍为真：这期间保留右侧那一栏，
 * 面板不会在退场时被挤到对话下面去。
 */
export function useDetailsPanel() {
	const [open, setOpen] = useState(false);
	const [present, setPresent] = useState(false);
	return {
		open,
		present: open || present,
		toggle: () => {
			if (!open) setPresent(true);
			setOpen(!open);
		},
		onExitComplete: () => setPresent(false),
	};
}

/** “执行详情”：本轮每个智能体的状态与原始事件。默认收起，由对话头部的按钮打开。 */
export function AgentDetailsPanel({
	id,
	agentSteps,
	agentEvents,
	isPending,
}: AgentDetailsPanelProps) {
	const [showEventLog, setShowEventLog] = useState(false);
	const reveal = useVerb("reveal");
	return (
		<PanelShell
			id={id}
			className="codex-agent-panel"
			aria-label="多智能体调用状态"
			// 从右侧（“执行详情”按钮所在的一侧）滑入，关闭时沿原路滑回去。
			initial={reveal.pose({ opacity: 0, x: 24 })}
			animate={{ opacity: 1, x: 0, transition: reveal.enter }}
			exit={{ ...reveal.pose({ opacity: 0, x: 24 }), transition: reveal.exit }}
		>
			<section className="agent-panel-section agent-panel-progress">
				{agentEvents.length > 0 ? (
					<button
						type="button"
						className="agent-panel-heading"
						onClick={() => setShowEventLog((value) => !value)}
						aria-expanded={showEventLog}
					>
						<span>进度</span>
						<span aria-hidden="true">
							{showEventLog ? (
								<ChevronUp size={16} />
							) : (
								<ChevronDown size={16} />
							)}
						</span>
					</button>
				) : (
					<div className="agent-panel-heading static">
						<span>进度</span>
					</div>
				)}
				<p>{currentProgressLabel(agentSteps)}</p>
			</section>

			<section className="agent-panel-section">
				<div className="agent-panel-heading static">
					<span>Agent 步骤</span>
					{agentSteps.some((s) => s.status !== "pending") && (
						<strong>{isPending ? "运行中" : "待命"}</strong>
					)}
				</div>
				<div className="agent-step-list">
					{(() => {
						const activeSteps = agentSteps.filter(
							(s) =>
								s.status === "running" ||
								s.status === "routed" ||
								s.status === "error",
						);
						if (activeSteps.length === 0) {
							const label = isPending
								? "等待调用..."
								: agentSteps.some((s) => s.status === "completed")
									? "本轮调用已完成"
									: "等待本轮调用开始...";
							return <p className="agent-step-placeholder">{label}</p>;
						}
						return (
							<AnimatePresence mode="popLayout">
								{activeSteps.map((step) => (
									<motion.div
										className="agent-step-row"
										data-status={step.status}
										data-agent-type={step.agentType || "default"}
										key={step.id}
										initial={{ opacity: 0, x: -16, scale: 0.96 }}
										animate={{ opacity: 1, x: 0, scale: 1 }}
										exit={{ opacity: 0, scale: 0.94, y: -4 }}
										transition={motionTokens.lazy}
									>
										<span className="agent-step-dot" aria-hidden="true" />
										<div>
											<strong>{step.title}</strong>
											<p>{step.detail}</p>
										</div>
										<span>{statusLabel(step.status)}</span>
									</motion.div>
								))}
							</AnimatePresence>
						);
					})()}
				</div>
			</section>

			{agentEvents.length > 0 && showEventLog && (
				<section className="agent-panel-section">
					<div className="agent-event-log">
						{agentEvents.map((event, index) => (
							<p
								key={[
									event.event,
									event.stepId,
									event.agent,
									event.label,
									event.summary,
									index,
								]
									.filter((part) => part !== undefined)
									.join("-")}
							>
								<strong>{event.label || event.agent || event.event}</strong>
								<span>
									{event.message ||
										event.summary ||
										event.reason ||
										event.intent ||
										event.event}
								</span>
							</p>
						))}
					</div>
				</section>
			)}
		</PanelShell>
	);
}

const PanelShell = styled(motion.aside)`
  & {
    align-self: stretch;
    max-block-size: 100%;
    overflow: auto;
    border: 1px solid oklch(92% 0.025 75 / 0.12);
    border-radius: var(--radius-lg);
    padding: var(--space-16);
    background: var(--gradient-night);
    color: var(--color-text-inverse);
    box-shadow: var(--shadow-lg);
  }

  .agent-panel-section {
    display: grid;
    gap: var(--space-12);
    padding-block: var(--space-16);
    border-block-end: 1px solid oklch(92% 0.025 75 / 0.10);
  }

  .agent-panel-section:first-child { padding-block-start: 0; }
  .agent-panel-section:last-child { border-block-end: none; padding-block-end: 0; }

  .agent-panel-heading {
    inline-size: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--gap-sm);
    border: none;
    background: transparent;
    color: oklch(92% 0.025 75 / 0.72);
    font-family: var(--font-body);
    font-size: var(--text-body-sm);
    font-weight: var(--font-weight-medium);
    line-height: 1.4;
    padding: 0;
    cursor: pointer;
  }

  .agent-panel-heading.static { cursor: default; }

  .agent-panel-heading strong {
    border-radius: var(--radius-full);
    padding: var(--space-4) var(--space-8);
    background: oklch(92% 0.025 75 / 0.12);
    color: var(--color-text-inverse);
    font-size: var(--text-caption);
    font-weight: var(--font-weight-medium);
  }

  .agent-panel-progress p {
    margin: 0;
    color: var(--color-text-inverse);
    font-size: var(--text-h6);
    line-height: 1.6;
    text-wrap: pretty;
  }

  .agent-step-list,
  .agent-event-log {
    display: grid;
    gap: var(--space-8);
  }

  .agent-step-row {
    position: relative;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-12);
    border-radius: var(--radius-md);
    padding: var(--space-12);
    background: oklch(92% 0.025 75 / 0.08);
    overflow: hidden;
  }

  .agent-step-row::before {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: var(--radius-md);
    pointer-events: none;
    opacity: 0;
    transition: opacity 0.5s var(--ease-editorial);
  }

  .agent-step-row[data-status='running']::before,
  .agent-step-row[data-status='routed']::before {
    opacity: 1;
    background: linear-gradient(90deg, oklch(78% 0.06 75 / 0.12) 0%, transparent 80%);
  }

  .agent-step-row[data-status='error']::before {
    opacity: 1;
    background: linear-gradient(90deg, oklch(72% 0.08 28 / 0.12) 0%, transparent 80%);
  }

  .agent-step-dot {
    inline-size: var(--space-12);
    block-size: var(--space-12);
    border-radius: var(--radius-full);
    background: oklch(92% 0.025 75 / 0.28);
    transition: background 0.4s var(--ease-editorial);
  }

  .agent-step-row[data-status='running'] .agent-step-dot,
  .agent-step-row[data-status='routed'] .agent-step-dot {
    background: var(--color-primary);
  }

  .agent-step-row[data-status='error'] .agent-step-dot {
    background: var(--color-error);
  }

  .agent-step-row[data-agent-type='scan'][data-status='running'] .agent-step-dot {
    animation: dot-scan 1.8s var(--ease-editorial) infinite;
  }

  .agent-step-row[data-agent-type='pulse'][data-status='running'] .agent-step-dot,
  .agent-step-row[data-agent-type='pulse'][data-status='routed'] .agent-step-dot {
    animation: dot-pulse 1.2s var(--ease-editorial) infinite;
  }

  .agent-step-row[data-agent-type='spin'][data-status='running'] .agent-step-dot {
    animation: dot-spin 2.4s linear infinite;
  }

  .agent-step-row[data-agent-type='write'][data-status='running'] .agent-step-dot {
    animation: dot-write 0.8s ease-in-out infinite;
  }

  .agent-step-row[data-status='error'] .agent-step-dot {
    animation: dot-shake 0.5s var(--ease-editorial);
  }

  .agent-step-placeholder {
    margin: 0;
    color: oklch(92% 0.025 75 / 0.48);
    font-size: var(--text-caption);
    line-height: 1.6;
    padding: var(--space-12);
  }

  .agent-step-row strong,
  .agent-step-row p,
  .agent-step-row span {
    margin: 0;
    line-height: 1.45;
  }

  .agent-step-row strong {
    display: block;
    color: var(--color-text-inverse);
    font-size: var(--text-body-sm);
    font-weight: var(--font-weight-medium);
  }

  .agent-step-row p,
  .agent-event-log span {
    color: oklch(92% 0.025 75 / 0.68);
    font-size: var(--text-caption);
  }

  .agent-step-row > span:last-child {
    border-radius: var(--radius-full);
    padding: var(--space-4) var(--space-8);
    background: oklch(92% 0.025 75 / 0.10);
    color: var(--color-text-inverse);
    font-size: var(--text-caption);
    white-space: nowrap;
  }

  .agent-event-log {
    overflow: hidden;
    animation: event-log-reveal var(--duration-reveal) var(--ease-editorial) both;
  }

  .agent-event-log p {
    display: grid;
    gap: var(--space-4);
    margin: 0;
    border-radius: var(--radius-sm);
    padding: var(--space-8) var(--space-12);
    background: oklch(92% 0.025 75 / 0.08);
  }

  .agent-event-log strong {
    color: var(--color-text-inverse);
    font-size: var(--text-caption);
    font-weight: var(--font-weight-medium);
  }

  @media (max-width: 1023px) {
    /* 窄屏：执行详情盖在对话上，不挤占对话高度 */
    & {
      position: absolute;
      inset: 0;
      z-index: 20;
    }

    .agent-step-row {
      grid-template-columns: auto minmax(0, 1fr);
    }

    .agent-step-row > span:last-child {
      grid-column: 2;
      inline-size: fit-content;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .agent-step-dot,
    .agent-event-log,
    .agent-step-row {
      animation: none;
    }

    .agent-step-row::before {
      transition: none;
    }
  }

  @keyframes dot-scan {
    0% { box-shadow: -8px 0 0 0 oklch(92% 0.025 75 / 0); }
    40% { box-shadow: 0 0 8px 3px var(--color-primary); }
    100% { box-shadow: 8px 0 0 0 oklch(92% 0.025 75 / 0); }
  }

  @keyframes dot-pulse {
    0% { box-shadow: 0 0 0 0 oklch(98% 0.03 75 / 0.4); }
    70% { box-shadow: 0 0 0 10px oklch(98% 0.03 75 / 0); }
    100% { box-shadow: 0 0 0 0 oklch(98% 0.03 75 / 0); }
  }

  @keyframes dot-spin {
    0% { filter: hue-rotate(0deg); }
    100% { filter: hue-rotate(360deg); }
  }

  @keyframes dot-write {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.3; transform: scale(1.16); }
  }

  @keyframes dot-shake {
    0%, 100% { transform: translateX(0); }
    15% { transform: translateX(-5px); }
    30% { transform: translateX(5px); }
    45% { transform: translateX(-4px); }
    60% { transform: translateX(4px); }
    75% { transform: translateX(-2px); }
  }

  @keyframes event-log-reveal {
    from { transform: translateY(calc(var(--space-8) * -1)); opacity: 0; }
    to { transform: translateY(0); opacity: 1; }
  }
`;
