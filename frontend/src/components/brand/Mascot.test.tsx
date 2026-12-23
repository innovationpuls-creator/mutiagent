import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Mascot } from "./Mascot";

afterEach(cleanup);

const root = (container: HTMLElement) =>
	container.querySelector(".lp-mascot") as HTMLElement;

describe("Mascot", () => {
	it("默认还是首页、登录页那一档：lg、跟指针、循环动画开着", () => {
		const { container } = render(<Mascot />);
		const el = root(container);
		expect(el.className).toBe("lp-mascot lp-mascot--lg");
		expect(el.hasAttribute("data-look")).toBe(false);
		expect(el.hasAttribute("data-still")).toBe(false);
	});

	it("学生端两档尺寸：stage 与 perch", () => {
		const { container, rerender } = render(<Mascot size="stage" />);
		expect(root(container).classList).toContain("lp-mascot--stage");
		rerender(<Mascot size="perch" />);
		expect(root(container).classList).toContain("lp-mascot--perch");
	});

	it("静态朝向写成方向分量，斜向归一", () => {
		const { container, rerender } = render(<Mascot look="left" />);
		const el = root(container);
		expect(el.dataset.look).toBe("left");
		expect(el.style.getPropertyValue("--look-dx")).toBe("-1");
		expect(el.style.getPropertyValue("--look-dy")).toBe("0");
		rerender(<Mascot look="down-right" />);
		expect(Number(el.style.getPropertyValue("--look-dx"))).toBeCloseTo(
			Math.SQRT1_2,
		);
		expect(Number(el.style.getPropertyValue("--look-dy"))).toBeCloseTo(
			Math.SQRT1_2,
		);
	});

	it("still 标记关闭循环动画", () => {
		const { container } = render(<Mascot still />);
		expect(root(container).hasAttribute("data-still")).toBe(true);
	});
});
