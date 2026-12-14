import type { SessionAgentEvent } from "../../api/orchestration";
import type {
	AgentRunStep,
	AgentRunStepKind,
	SessionMessage,
} from "../../types/chat";
import type { AgentStepStatus } from "./agentSteps";

export const AGENT_LABELS: Record<string, string> = {
	main_agent: "主智能体",
	intent_recognition_agent: "意图识别智能体",
	profile_agent: "基础画像智能体",
	learning_path_intake_agent: "课程草案智能体",
	learning_path_agent: "学习路径智能体",
	course_knowledge_agent: "课程知识智能体",
	learning_resource_agent: "资源推荐智能体",
	dynamic_update_agent: "动态更新智能体",
	chat: "日常对话智能体",
};

export function isStructuredMessage(answer: unknown): answer is SessionMessage {
	if (!answer || typeof answer !== "object") return false;
	const a = answer as Record<string, unknown>;
	return a.type === "collecting" || a.type === "basic_profile";
}

export const DEFAULT_AGENT_STEPS: AgentStepStatus[] = [
	{
		id: "context",
		title: "读取上下文",
		status: "pending",
		detail: "等待接收你的学习线索",
		agentType: "scan",
	},
	{
		id: "intent",
		title: "意图识别智能体",
		status: "pending",
		detail: "判断该由哪个智能体处理",
		agentType: "scan",
	},
	{
		id: "route",
		title: "路由决策",
		status: "pending",
		detail: "等待意图识别结果",
		agentType: "pulse",
	},
	{
		id: "profile",
		title: "基础画像智能体",
		status: "pending",
		detail: "等待路由转交",
		agentType: "spin",
	},
	{
		id: "update",
		title: "更新画像 / 生成问题",
		status: "pending",
		detail: "等待智能体返回内容",
		agentType: "write",
	},
];

export const MIN_VISIBLE_DURATION_MS = 0.1;

export function isLoadedDataUpdate(updateType: string | undefined): boolean {
	return (
		updateType === "learning_path_loaded" ||
		updateType === "course_knowledge_loaded"
	);
}

export function getDataUpdateLabel(
	updateType: string | undefined,
	label: string | undefined,
): string {
	if (label) return label;
	if (updateType === "learning_path_loaded") return "学习路径";
	if (updateType === "course_knowledge_loaded") return "课程大纲";
	if (updateType === "profile_loaded") return "学习画像";
	if (updateType === "paths_loaded") return "学习路径";
	return updateType ?? "数据更新";
}

export function getTimelineNow(): number {
	return typeof performance !== "undefined" ? performance.now() : Date.now();
}

export function getVisibleDuration(startTime: number, endTime: number): number {
	if (!Number.isFinite(startTime) || !Number.isFinite(endTime))
		return MIN_VISIBLE_DURATION_MS;
	return Math.max(endTime - startTime, MIN_VISIBLE_DURATION_MS);
}

export function updateStep(
	steps: AgentStepStatus[],
	id: string,
	status: AgentStepStatus["status"],
	detail: string,
): AgentStepStatus[] {
	return steps.map((step) =>
		step.id === id ? { ...step, status, detail } : step,
	);
}

export function getSessionEventAgent(
	event: SessionAgentEvent,
): string | undefined {
	return event.agent;
}

export function getSessionEventStepId(event: SessionAgentEvent): string {
	return (
		event.stepId ??
		getSessionEventAgent(event) ??
		event.session_id ??
		event.event
	);
}

export function getSessionEventTimingKey(event: SessionAgentEvent): string {
	const agent = getSessionEventAgent(event);
	if (
		agent &&
		event.course_id &&
		event.chapter_section_id &&
		event.section_id
	) {
		return [
			"structured",
			event.kind ?? "agent",
			agent,
			event.course_id,
			event.chapter_section_id,
			event.section_id,
		].join("|");
	}
	return `step|${getSessionEventStepId(event)}`;
}

export function rememberSessionEventStartTime(
	starts: Record<string, number>,
	event: SessionAgentEvent,
	now: number,
): void {
	const stepId = getSessionEventStepId(event);
	const timingKey = getSessionEventTimingKey(event);
	const startTime = starts[stepId] ?? starts[timingKey] ?? now;
	starts[stepId] = startTime;
	starts[timingKey] = startTime;
}

export function getSessionEventStartTime(
	starts: Record<string, number>,
	event: SessionAgentEvent,
	fallback: number,
): number {
	return (
		starts[getSessionEventTimingKey(event)] ??
		starts[getSessionEventStepId(event)] ??
		fallback
	);
}

export function getSessionEventTitle(event: SessionAgentEvent): string {
	const agent = getSessionEventAgent(event);
	return event.label ?? (agent ? (AGENT_LABELS[agent] ?? agent) : event.event);
}

export function getSessionEventDetail(event: SessionAgentEvent): string {
	return (
		event.error ??
		event.message ??
		event.summary ??
		event.reason ??
		"等待下一步结果"
	);
}

export function getTimelineSummary(
	event: SessionAgentEvent,
	fallback: string,
): string {
	const details = [fallback];
	if (event.parallelGroup) details.push(`并行中：${event.parallelGroup}`);
	if (event.dependsOn && event.dependsOn.length > 0)
		details.push(`依赖：${event.dependsOn.join("、")}`);
	return details.join(" · ");
}

export function upsertPanelStep(
	current: AgentStepStatus[],
	nextStep: AgentStepStatus,
): AgentStepStatus[] {
	const existingIndex = current.findIndex((step) => step.id === nextStep.id);
	if (existingIndex < 0) {
		return [...current, nextStep];
	}

	return current.map((step, index) =>
		index === existingIndex ? { ...step, ...nextStep } : step,
	);
}

export function mergeSessionAgentStep(
	current: AgentStepStatus[],
	event: SessionAgentEvent,
): AgentStepStatus[] {
	if (event.event === "agent_calling" || event.event === "agent_progress") {
		return upsertPanelStep(
			updateStep(current, "context", "completed", "已读取本轮输入与历史对话"),
			{
				id: getSessionEventStepId(event),
				title: getSessionEventTitle(event),
				status: "running",
				detail: getSessionEventDetail(event),
				agentType: "scan",
			},
		);
	}

	if (event.event === "agent_result") {
		const status = event.success === false ? "error" : "completed";
		return upsertPanelStep(current, {
			id: getSessionEventStepId(event),
			title: getSessionEventTitle(event),
			status,
			detail: getSessionEventDetail(event),
			agentType: "write",
		});
	}

	if (event.event === "error") {
		return upsertPanelStep(current, {
			id: getSessionEventStepId(event),
			title: getSessionEventTitle(event),
			status: "error",
			detail: getSessionEventDetail(event),
			agentType: "write",
		});
	}

	if (event.event === "data_update") {
		const label = getDataUpdateLabel(event.update_type, event.label);
		const isLoaded = isLoadedDataUpdate(event.update_type);
		return upsertPanelStep(current, {
			id: getSessionEventStepId(event),
			title: isLoaded
				? `读取 ${label}`
				: event.schemaName
					? `生成 ${event.schemaName}`
					: "结构化数据处理中",
			status: "running",
			detail: isLoaded ? `正在读取已保存的${label}...` : `正在处理 ${label}...`,
			agentType: "write",
		});
	}

	if (event.event === "session_completed") {
		return current.map((step) =>
			step.status === "running" || step.status === "routed"
				? { ...step, status: "completed" as const, detail: "本轮内容已生成" }
				: step,
		);
	}

	return current;
}

/** 一次运行的计时：各步骤开始时间、上一个事件时间、本轮开始时间。 */
export interface RunClock {
	starts: Record<string, number>;
	lastEventAt: number;
	runStartedAt: number;
}

/** 把一个会话事件转成时间线上的一步；不产生步骤的事件返回 null。会记录步骤开始时间。 */
export function eventToStep(
	event: SessionAgentEvent,
	now: number,
	clock: RunClock,
): { step: AgentRunStep | null } {
	const agent = getSessionEventAgent(event);
	const label = getSessionEventTitle(event);
	const kind: AgentRunStepKind = (event.kind as AgentRunStepKind) || "agent";

	if (event.event === "agent_calling" || event.event === "agent_progress") {
		const stepId = getSessionEventStepId(event);
		rememberSessionEventStartTime(clock.starts, event, now);
		return {
			step: {
				stepId,
				kind,
				status: "running",
				title: label,
				summary: getTimelineSummary(event, event.message ?? "正在执行..."),
				agent: agent ?? null,
				startedAtMs: getSessionEventStartTime(clock.starts, event, now),
				dependsOn: event.dependsOn,
				parallelGroup: event.parallelGroup,
			},
		};
	}

	if (event.event === "agent_result") {
		const stepId = getSessionEventStepId(event);
		const startTime = getSessionEventStartTime(
			clock.starts,
			event,
			clock.lastEventAt || clock.runStartedAt || now,
		);
		const status = event.success === false ? "error" : "success";
		const fallbackSummary =
			event.success === false ? "这一步没有正常完成" : "完成";
		return {
			step: {
				stepId,
				kind,
				status,
				title: label,
				summary: getTimelineSummary(
					event,
					event.summary ?? event.error ?? event.message ?? fallbackSummary,
				),
				agent: agent ?? null,
				startedAtMs: startTime,
				durationMs: getVisibleDuration(startTime, now),
				dependsOn: event.dependsOn,
				parallelGroup: event.parallelGroup,
			},
		};
	}

	if (event.event === "error") {
		const stepId = getSessionEventStepId(event);
		const startTime = getSessionEventStartTime(
			clock.starts,
			event,
			clock.lastEventAt || clock.runStartedAt || now,
		);
		return {
			step: {
				stepId,
				kind,
				status: "error",
				title: label,
				summary: getTimelineSummary(
					event,
					event.error ?? event.message ?? "这一步没有正常完成",
				),
				agent: agent ?? null,
				startedAtMs: startTime,
				durationMs: getVisibleDuration(startTime, now),
				dependsOn: event.dependsOn,
				parallelGroup: event.parallelGroup,
			},
		};
	}

	if (event.event === "supervisor_plan") {
		const stepId = getSessionEventStepId(event);
		const toolStepId = `tool-${event.toolName ?? stepId}`;
		return {
			step: {
				stepId: toolStepId,
				kind: "tool_call" as AgentRunStepKind,
				status: "running",
				title: event.label ?? `调用 ${event.toolName ?? "工具"}`,
				summary: getTimelineSummary(event, event.message ?? "正在调用..."),
				agent: agent ?? null,
				startedAtMs: now,
			},
		};
	}

	if (event.event === "session_completed") {
		const startTime = clock.lastEventAt || clock.runStartedAt || now;
		return {
			step: {
				stepId: `step-answer-${event.session_id ?? now}`,
				kind: "answer",
				status: "success",
				title: "生成回复",
				summary: event.message ?? "本轮内容已生成",
				agent: agent ?? null,
				startedAtMs: startTime,
				durationMs: getVisibleDuration(startTime, now),
			},
		};
	}

	return { step: null };
}
