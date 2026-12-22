import { CHAT_AGENTS } from "../../lib/chatAgents";
import type { AgentRunStep } from "../../types/chat";

const STEP_LABELS: Record<AgentRunStep["kind"], string> = {
	agent: "agent",
	route: "调度",
	answer: "answer",
	data: "数据",
	system: "系统",
	thought: "思考",
	tool_call: "工具调用",
};

const STEP_STAGE_LABELS: Record<AgentRunStep["kind"], string> = {
	agent: "智能体执行",
	route: "路由判定",
	answer: "回复生成",
	data: "数据回填",
	system: "上下文装载",
	thought: "主控思考",
	tool_call: "工具调度",
};

export function formatStepKind(step: AgentRunStep): string {
	return STEP_LABELS[step.kind] || step.kind;
}

export function formatStepStageLabel(step: AgentRunStep): string {
	return STEP_STAGE_LABELS[step.kind] || step.kind;
}

export function formatStepTitle(step: AgentRunStep): string {
	return step.title || step.kind;
}

export function formatRunSummary(params: {
	label: string;
	runStatus: "running" | "completed" | "failed";
	stepCount: number;
	duration: string;
}): string {
	const { label, runStatus, stepCount, duration } = params;
	const symbol =
		runStatus === "running" ? "●" : runStatus === "failed" ? "×" : "✓";
	const statusLabel =
		runStatus === "running"
			? "运行中"
			: runStatus === "failed"
				? "异常"
				: "已完成";
	const stepsLabel = `${stepCount} 个步骤`;
	const durationPart = duration ? ` · ${duration}` : "";
	return `${symbol} ${label} ${statusLabel} · ${stepsLabel}${durationPart}`;
}

/** 两步合起来的时长：从前一步开始到后一步结束；缺少开始时间时取较长的一步。 */
function spanMs(first: AgentRunStep, last: AgentRunStep): number {
	const [a, b] = [first.durationMs ?? 0, last.durationMs ?? 0];
	if (first.startedAtMs === undefined || last.startedAtMs === undefined)
		return Math.max(a, b);
	return Math.max(a, last.startedAtMs + b - first.startedAtMs);
}

/**
 * 同一个智能体连着报的几步合成一行，显示最新进展：日志里不再出现一串相同的标题。
 * 出过错的步骤单独保留。
 */
export function mergeRepeatedSteps(steps: AgentRunStep[]): AgentRunStep[] {
	const merged: AgentRunStep[] = [];
	for (const step of steps) {
		const last = merged[merged.length - 1];
		const same =
			last &&
			last.status !== "error" &&
			last.agent === step.agent &&
			last.title === step.title &&
			last.parallelGroup === step.parallelGroup;
		if (!same) {
			merged.push(step);
			continue;
		}
		merged[merged.length - 1] = {
			...step,
			summary: step.summary ?? last.summary,
			startedAtMs: last.startedAtMs ?? step.startedAtMs,
			durationMs: spanMs(last, step),
			thoughtLog: [...(last.thoughtLog ?? []), ...(step.thoughtLog ?? [])],
		};
	}
	return merged;
}

const AGENT_DISPLAY_NAMES: Record<string, string> = {
	supervisor: "主控",
	memory_loader: "记忆",
	[CHAT_AGENTS.profile]: "画像",
	[CHAT_AGENTS.intake]: "课程草案",
	[CHAT_AGENTS.path]: "学习路径",
	[CHAT_AGENTS.outline]: "课程大纲",
	[CHAT_AGENTS.resources]: "课程资源",
};

/** 日志里展示的智能体名：已知的转中文，未知的原样回退，避免内部 id 直接露给学生。 */
export function formatAgentName(agent: string): string {
	return AGENT_DISPLAY_NAMES[agent] ?? agent;
}
