import { describe, expect, it } from "vitest";
import { applyPendingOptionAnswer } from "../src/chat/profileAgent.js";
import { draftFromProfile } from "../src/chat/profileContract.js";

describe("applyPendingOptionAnswer", () => {
	const empty = draftFromProfile(null);

	it("records a clicked preset option for the field asked last turn", () => {
		const next = applyPendingOptionAnswer(empty, { field: "learning_stage", missing_fields: [], question: "q" }, "有基础");
		expect(next.learning_stage).toBe("有基础");
	});

	it("does nothing when the reply is not one of the preset options", () => {
		const next = applyPendingOptionAnswer(empty, { field: "learning_stage" }, "我不太确定");
		expect(next.learning_stage).toBe(empty.learning_stage);
	});

	it("does nothing without a pending field", () => {
		expect(applyPendingOptionAnswer(empty, { question: "q" }, "有基础")).toEqual(empty);
		expect(applyPendingOptionAnswer(empty, null, "有基础")).toEqual(empty);
	});
});
