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

const AGENT_DISPLAY_NAMES: Record<string, string> = {
	supervisor: "主控",
	main_agent: "主智能体",
	intent_recognition_agent: "意图识别",
	profile_agent: "画像",
	learning_path_intake_agent: "课程草案",
	learning_path_agent: "学习路径",
	course_knowledge_agent: "课程知识",
	learning_resource_agent: "资源推荐",
	dynamic_update_agent: "动态更新",
	course_resources: "课程资源",
	section_markdown_agent: "章节文案",
	section_video_search_agent: "视频检索",
	section_html_animation_agent: "互动动画",
	compose_resource: "内容拼装",
	chat: "日常对话",
};

/** 日志里展示的智能体名：已知的转中文，未知的原样回退，避免内部 id 直接露给学生。 */
export function formatAgentName(agent: string): string {
	return AGENT_DISPLAY_NAMES[agent] ?? agent;
}
