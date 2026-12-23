import { describe, expect, it } from "vitest";
import type { SessionMessage } from "../../types/chat";
import { stageStatuses } from "./ProfileStepper";

const message = (
	stage: SessionMessage["stage"],
	confirmed_info: Partial<SessionMessage["confirmed_info"]> = {},
) => ({ stage, confirmed_info }) as unknown as SessionMessage;

describe("stageStatuses", () => {
	it("starts on the first group before anything is said", () => {
		expect(stageStatuses(undefined)).toEqual({
			basic_info: "active",
			learning_preference: "pending",
			ability_basis: "pending",
			goal_constraint: "pending",
		});
	});

	it("marks a later group done only when its own fields were captured", () => {
		const statuses = stageStatuses(
			message("learning_preference", {
				current_grade: "大一",
				knowledge_foundation: "C 语言基础一般",
			}),
		);
		expect(statuses).toEqual({
			basic_info: "completed",
			learning_preference: "active",
			ability_basis: "completed",
			goal_constraint: "pending",
		});
	});

	it("treats empty lists as not captured", () => {
		const statuses = stageStatuses(
			message("basic_info", { content_preference: [] }),
		);
		expect(statuses.learning_preference).toBe("pending");
	});

	it("completes every group once the profile is generated", () => {
		expect(Object.values(stageStatuses(message("generated")))).toEqual([
			"completed",
			"completed",
			"completed",
			"completed",
		]);
	});
});
