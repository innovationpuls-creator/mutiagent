import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
	degradeTier,
	resetMotionEnvironmentForTest,
} from "../../lib/motion/environment";
import { MultiAgentHero } from "./MultiAgentHero";

afterEach(() => resetMotionEnvironmentForTest());

describe("MultiAgentHero", () => {
	it("进场途中降档（连续长帧）：叙事照样落到终态，不退回透明", async () => {
		resetMotionEnvironmentForTest();
		const { container } = render(<MultiAgentHero />);
		const parts = [".hero-brand-header", ".hero-prelude", ".hero-story"].map(
			(sel) => container.querySelector<HTMLElement>(sel),
		);
		// 进场还在等它的延迟：这时换页过渡的截图让帧变长，档位降到精简档。
		act(() => degradeTier("lite"));
		// 原来的进场照常走完（最长的一段：延迟 1.2s + 1s）。
		await act(() => new Promise((resolve) => setTimeout(resolve, 2600)));
		for (const el of parts) expect(el?.style.opacity).toBe("1");
	});
});
