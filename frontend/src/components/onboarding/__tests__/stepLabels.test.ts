import { describe, expect, it } from "vitest";
import type { AgentRunStep } from "../../../types/chat";
import { mergeRepeatedSteps } from "../stepLabels";

const step = (over: Partial<AgentRunStep>): AgentRunStep => ({
	stepId: Math.random().toString(),
	kind: "agent",
	status: "success",
	title: "记忆提取",
	agent: "memory_loader",
	...over,
});

describe("mergeRepeatedSteps", () => {
	it("同一智能体连着的几步合成一行：显示最新进展，时长从头算到尾", () => {
		const merged = mergeRepeatedSteps([
			step({ summary: "历史对话", startedAtMs: 100, durationMs: 5 }),
			step({ summary: "画像", startedAtMs: 110, durationMs: 20 }),
			step({ title: "画像智能体", agent: "profile" }),
		]);
		expect(merged).toHaveLength(2);
		expect(merged[0]).toMatchObject({
			summary: "画像",
			startedAtMs: 100,
			durationMs: 30,
		});
	});

	it("出过错的步骤、隔开的步骤和不同并行组都单独保留", () => {
		expect(
			mergeRepeatedSteps([step({ status: "error" }), step({})]),
		).toHaveLength(2);
		expect(
			mergeRepeatedSteps([step({}), step({ agent: "other" }), step({})]),
		).toHaveLength(3);
		expect(
			mergeRepeatedSteps([
				step({ parallelGroup: "a" }),
				step({ parallelGroup: "b" }),
			]),
		).toHaveLength(2);
	});
});
