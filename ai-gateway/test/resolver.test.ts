import { describe, expect, it } from "vitest";
import { resolveScene } from "../src/models/resolver.js";
import type { RuntimeConfig } from "../src/models/types.js";

const MAIN = { provider_id: "p1", model_id: "m-main" };
const VISION = { provider_id: "p1", model_id: "m-vision" };

function config(prefs: Partial<RuntimeConfig["preferences"]>, enabled = true): RuntimeConfig {
	return {
		providers: [{ provider_id: "p1", enabled }],
		custom_models: [],
		preferences: {
			config_mode: "simple",
			default_model_ref: null,
			default_vision_model_ref: null,
			default_thinking_level: "medium",
			...prefs,
		},
	} as unknown as RuntimeConfig;
}

describe("resolveScene", () => {
	it("vision scenes prefer the default vision model", () => {
		const resolved = resolveScene(config({ default_model_ref: MAIN, default_vision_model_ref: VISION }), "quiz_vision");
		expect(resolved.targets).toEqual([VISION]);
	});

	it("vision scenes fall back to the main model when no vision model is set", () => {
		const resolved = resolveScene(config({ default_model_ref: MAIN }), "quiz_vision");
		expect(resolved.targets).toEqual([MAIN]);
	});

	it("text scenes never use the vision default", () => {
		const resolved = resolveScene(config({ default_model_ref: MAIN, default_vision_model_ref: VISION }), "course_resources");
		expect(resolved.targets).toEqual([MAIN]);
	});

	it("nothing configured, or a disabled provider, is MODEL_NOT_CONFIGURED", () => {
		expect(() => resolveScene(config({}), "quiz_vision")).toThrow(expect.objectContaining({ errorCode: "MODEL_NOT_CONFIGURED" }));
		expect(() => resolveScene(config({ default_model_ref: MAIN }, false), "quiz_vision")).toThrow(
			expect.objectContaining({ errorCode: "MODEL_NOT_CONFIGURED" }),
		);
	});
});
