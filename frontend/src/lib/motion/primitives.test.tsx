import { act, render, renderHook, screen } from "@testing-library/react";
import { AnimatePresence } from "framer-motion";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resetMotionEnvironmentForTest } from "./environment";
import { Reveal } from "./Reveal";
import { Unfold } from "./Unfold";
import { COUNT_UP_MS, useCountUp } from "./useCountUp";

afterEach(() => {
	vi.useRealTimers();
	resetMotionEnvironmentForTest();
});

describe("useCountUp", () => {
	it("减少动效：直接是目标值，变化时也直接跳到新值", () => {
		resetMotionEnvironmentForTest({ reducedMotion: true });
		const { result, rerender } = renderHook(({ v }) => useCountUp(v), {
			initialProps: { v: 86 },
		});
		expect(result.current).toBe(86);
		rerender({ v: 90 });
		expect(result.current).toBe(90);
	});

	it("完整档：从 0 起数，最终停在目标值", async () => {
		resetMotionEnvironmentForTest();
		const { result } = renderHook(() => useCountUp(42));
		expect(result.current).toBe(0);
		await act(
			() => new Promise((resolve) => setTimeout(resolve, COUNT_UP_MS + 200)),
		);
		expect(result.current).toBe(42);
	});
});

describe("Unfold / Reveal", () => {
	it("Unfold 从指定的角展开，收起后从文档里移除", async () => {
		const { rerender } = render(
			<AnimatePresence>
				<Unfold key="p" from="bottom left" role="dialog" aria-label="面板">
					内容
				</Unfold>
			</AnimatePresence>,
		);
		const panel = screen.getByRole("dialog", { name: "面板" });
		expect(panel.style.transformOrigin).toBe("bottom left");
		rerender(<AnimatePresence>{null}</AnimatePresence>);
		await act(() => new Promise((resolve) => setTimeout(resolve, 800)));
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("Unfold 收起一开始就停用，焦点还给打开它的按钮；中途再打开则恢复", () => {
		const View = ({ open }: { open: boolean }) => (
			<>
				<button type="button">切换模型</button>
				<AnimatePresence>
					{open && (
						<Unfold key="p">
							<button type="button">选项</button>
						</Unfold>
					)}
				</AnimatePresence>
			</>
		);
		const { rerender } = render(<View open={false} />);
		const opener = screen.getByRole("button", { name: "切换模型" });
		opener.focus();
		rerender(<View open />);
		const option = screen.getByRole("button", { name: "选项" });
		option.focus();
		rerender(<View open={false} />);
		expect(option.closest("[inert]")).not.toBeNull();
		expect(document.activeElement).toBe(opener);
		rerender(<View open />);
		expect(option.closest("[inert]")).toBeNull();
		expect(document.activeElement).toBe(option);
	});

	it("Reveal 渲染内容（减少动效时同样可见）", () => {
		resetMotionEnvironmentForTest({ reducedMotion: true });
		render(<Reveal className="x">章节</Reveal>);
		expect(screen.getByText("章节").className).toBe("x");
	});
});
