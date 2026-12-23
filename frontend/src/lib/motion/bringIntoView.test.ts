import { afterEach, describe, expect, it, vi } from "vitest";
import { bringIntoView } from "./bringIntoView";
import { degradeTier, resetMotionEnvironmentForTest } from "./environment";

afterEach(() => resetMotionEnvironmentForTest());

describe("bringIntoView", () => {
	it("full 档平滑滚动，降档后直接到位；没有元素时什么都不做", () => {
		const element = document.createElement("section");
		const scroll = vi.fn();
		element.scrollIntoView = scroll;
		bringIntoView(element);
		expect(scroll).toHaveBeenLastCalledWith({
			block: "start",
			behavior: "smooth",
		});
		degradeTier("lite");
		bringIntoView(element);
		expect(scroll).toHaveBeenLastCalledWith({
			block: "start",
			behavior: "auto",
		});
		expect(() => bringIntoView(null)).not.toThrow();
	});
});
