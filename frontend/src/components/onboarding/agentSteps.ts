/** 本轮智能体调用的步骤状态：对话头部的进度文案和“执行详情”面板共用。 */
export interface AgentStepStatus {
	id: string;
	title: string;
	detail: string;
	status: "pending" | "running" | "completed" | "routed" | "error";
	agentType?: "scan" | "pulse" | "spin" | "write";
}

export function statusLabel(status: AgentStepStatus["status"]): string {
	const map: Record<string, string> = {
		running: "运行中",
		completed: "已完成",
		routed: "已转交",
		error: "异常",
		pending: "等待中",
	};
	return map[status] || "待命";
}

export function currentProgressLabel(steps: AgentStepStatus[]): string {
	const active = steps.find(
		(step) => step.status === "running" || step.status === "routed",
	);
	if (active) return `${active.title}：${active.detail}`;
	const failed = steps.find((step) => step.status === "error");
	if (failed) return `${failed.title}：${failed.detail}`;
	const completedCount = steps.filter(
		(step) => step.status === "completed",
	).length;
	if (completedCount > 0) return "本轮智能体调用已完成";
	return "等待你输入学习线索";
}
