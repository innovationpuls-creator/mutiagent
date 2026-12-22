import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
	CHAT_AGENT_LABELS,
	CHAT_AGENTS,
	GENERATED_UPDATES,
} from "./chatAgents";

describe("对话智能体名", () => {
	it("和网关共用的契约一致", () => {
		const contract = JSON.parse(
			readFileSync(
				resolve(process.cwd(), "../contracts/internal/chat-agents.json"),
				"utf8",
			),
		) as {
			agents: Record<string, string>;
			generated_updates: Record<string, string>;
		};
		expect(CHAT_AGENT_LABELS).toEqual(contract.agents);
		expect(new Set(Object.values(CHAT_AGENTS))).toEqual(
			new Set(Object.keys(contract.agents)),
		);
		expect(GENERATED_UPDATES).toEqual(contract.generated_updates);
	});
});
