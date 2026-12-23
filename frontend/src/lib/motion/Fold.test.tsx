import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Fold, FoldArrow, installFold, toggleDetails } from ".";
import { resetMotionEnvironmentForTest } from "./environment";

interface Played {
	el: Element;
	frames: Keyframe[];
	finish: () => void;
	cancelled: boolean;
}

/** jsdom 没有 WAAPI：记下播了什么，何时播完由测试决定。 */
let played: Played[] = [];
beforeEach(() => {
	resetMotionEnvironmentForTest();
	played = [];
	// jsdom 没有 CSS.supports：当作认识 ::details-content 的浏览器。
	vi.stubGlobal("CSS", { supports: () => true });
	Element.prototype.animate = function (this: Element, frames: unknown) {
		let finish = () => undefined as void;
		const finished = new Promise<void>((resolve) => {
			finish = resolve;
		});
		const entry: Played = {
			el: this,
			frames: frames as Keyframe[],
			finish,
			cancelled: false,
		};
		played.push(entry);
		return {
			finished,
			cancel: () => {
				entry.cancelled = true;
			},
		} as unknown as Animation;
	} as typeof Element.prototype.animate;
});
afterEach(() => {
	cleanup();
	delete (Element.prototype as { animate?: unknown }).animate;
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

const fades = () => played.filter((p) => "opacity" in p.frames[0]);

/** 下面的邻居：折叠内容占位时在 200，不占位时在 100。 */
function trackBelow(takesSpace: () => boolean) {
	vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
		function (this: HTMLElement) {
			const top = this.dataset.testid === "below" && takesSpace() ? 200 : 100;
			return new DOMRect(0, top, 300, 40);
		},
	);
}

const Case = ({ open }: { open: boolean }) => (
	<main>
		<section>
			<Fold open={open}>
				<p>章节内容</p>
			</Fold>
		</section>
		<p data-testid="below">下一章</p>
	</main>
);

describe("Fold", () => {
	it("收起：内容立刻不占位、下面马上开始滑上来，淡完才移除", async () => {
		const { rerender, container } = render(<Case open />);
		expect(played).toHaveLength(0);
		const box = container.querySelector<HTMLElement>("[data-fold]");
		trackBelow(
			() => box?.isConnected === true && box.dataset.folding === undefined,
		);
		rerender(<Case open={false} />);
		expect(box?.dataset.folding).toBe("");
		expect(screen.getByText("章节内容")).toBeTruthy();
		const slide = played.find((p) => p.el === screen.getByTestId("below"));
		expect(slide?.frames[0]).toEqual({ translate: "0px 100px" });
		await act(async () => fades()[0].finish());
		expect(screen.queryByText("章节内容")).toBeNull();
		// 移除之前一直不占位：先占回高度再移除，下面的内容会跳一帧。
		expect(box?.dataset.folding).toBe("");
	});

	it("展开：下面从原来的位置滑下去；中途再收起，接着走不重来", async () => {
		const { rerender, container } = render(<Case open={false} />);
		const box = () => container.querySelector<HTMLElement>("[data-fold]");
		trackBelow(() => box() !== null && box()?.dataset.folding === undefined);
		rerender(<Case open />);
		expect(box()?.dataset.folding).toBeUndefined();
		const slide = played.find((p) => p.el === screen.getByTestId("below"));
		expect(slide?.frames[0]).toEqual({ translate: "0px -100px" });
		rerender(<Case open={false} />);
		expect(slide?.cancelled).toBe(true);
		expect(fades()[0].cancelled).toBe(true);
		expect(box()?.dataset.folding).toBe("");
	});

	it("减少动效时直接到位", () => {
		resetMotionEnvironmentForTest({ reducedMotion: true });
		const { rerender } = render(<Case open />);
		rerender(<Case open={false} />);
		expect(screen.queryByText("章节内容")).toBeNull();
		expect(played).toHaveLength(0);
	});
});

describe("退场中的内容键盘进不去", () => {
	function Toc({ open }: { open: boolean }) {
		const trigger = useRef<HTMLButtonElement>(null);
		return (
			<section>
				<button type="button" ref={trigger}>
					第一章
				</button>
				<Fold open={open} triggerRef={trigger}>
					<button type="button">1.1</button>
				</Fold>
			</section>
		);
	}

	it("收起一开始就停用并把焦点还给按钮；中途再展开则撤销、焦点回去", () => {
		const { rerender } = render(<Toc open />);
		const item = screen.getByRole("button", { name: "1.1" });
		item.focus();
		rerender(<Toc open={false} />);
		expect(item.closest("[inert]")).not.toBeNull();
		expect(document.activeElement).toBe(
			screen.getByRole("button", { name: "第一章" }),
		);
		rerender(<Toc open />);
		expect(item.closest("[inert]")).toBeNull();
		expect(document.activeElement).toBe(item);
	});

	it("原生 details 收起时只停用内容，摘要还能点", async () => {
		const uninstall = installFold();
		render(
			<details open>
				<summary>更多</summary>
				<div>
					<button type="button">里面的按钮</button>
				</div>
			</details>,
		);
		const summary = screen.getByText("更多");
		const inside = screen.getByText("里面的按钮");
		fireEvent.click(summary);
		expect(inside.closest("[inert]")).not.toBeNull();
		expect(summary.closest("[inert]")).toBeNull();
		fireEvent.click(summary);
		expect(inside.closest("[inert]")).toBeNull();
		summary.tabIndex = 0;
		inside.focus();
		fireEvent.click(summary);
		expect(document.activeElement).toBe(summary);
		await act(async () => fades().at(-1)?.finish());
		expect(document.querySelector("details")?.open).toBe(false);
		expect(inside.closest("[inert]")).toBeNull();
		// 收完以后焦点留在摘要上，不会回到已经看不见的按钮。
		expect(document.activeElement).toBe(summary);
		uninstall();
	});
});

describe("原生 details", () => {
	it("同一套：收起中再点会接着展开；摘要里的按钮不触发", async () => {
		const uninstall = installFold();
		render(
			<details>
				<summary>
					助教<button type="button">别的</button>
				</summary>
				<p>内容</p>
			</details>,
		);
		const details = document.querySelector("details") as HTMLDetailsElement;
		fireEvent.click(screen.getByRole("button", { name: "别的" }));
		expect(details.open).toBe(false);
		const summary = document.querySelector("summary") as HTMLElement;
		fireEvent.click(summary);
		expect(details.open).toBe(true);
		fireEvent.click(summary);
		expect(details.dataset.folding).toBe("");
		fireEvent.click(summary);
		expect(details.dataset.folding).toBeUndefined();
		fireEvent.click(summary);
		await act(async () => fades().at(-1)?.finish());
		expect(details.open).toBe(false);
		uninstall();
	});
});

describe("FoldArrow", () => {
	it("展开收起是同一个图标转过去", () => {
		const { container, rerender } = render(<FoldArrow open={false} />);
		const icon = container.querySelector("svg");
		rerender(<FoldArrow open />);
		expect(container.querySelector("svg")).toBe(icon);
		expect(icon?.getAttribute("data-open")).toBe("true");
	});
});

describe("动画用不了时照样能开合", () => {
	const open = () => {
		render(
			<details open>
				<summary>更多</summary>
				<div>
					<button type="button">里面的按钮</button>
				</div>
			</details>,
		);
		return document.querySelector("details") as HTMLDetailsElement;
	};
	const expectToggles = (details: HTMLDetailsElement) => {
		toggleDetails(details);
		expect(details.open).toBe(false);
		expect(details.querySelector("[inert]")).toBeNull();
		expect(details.dataset.folding).toBeUndefined();
		toggleDetails(details);
		expect(details.open).toBe(true);
		expect(details.querySelector("[inert]")).toBeNull();
		expect(details.dataset.folding).toBeUndefined();
	};

	it("浏览器不认识 ::details-content：直接开合，不播动画", () => {
		vi.stubGlobal("CSS", { supports: () => false });
		expectToggles(open());
		expect(played).toHaveLength(0);
	});

	it("播动画抛错：<details> 和 Fold 都直接到位", () => {
		Element.prototype.animate = () => {
			throw new SyntaxError("invalid pseudo-element");
		};
		expectToggles(open());
		trackBelow(() => true);
		const { rerender } = render(<Case open />);
		rerender(<Case open={false} />);
		expect(screen.queryByText("章节内容")).toBeNull();
		rerender(<Case open />);
		expect(screen.getByText("章节内容").closest("[inert]")).toBeNull();
	});

	it("淡出被别处取消：照样收完，不留 inert", async () => {
		const animate = Element.prototype.animate;
		Element.prototype.animate = function (this: Element, ...args) {
			const animation = animate.apply(this, args);
			return Object.assign(animation, {
				finished: Promise.reject(new DOMException("", "AbortError")),
			});
		};
		const details = open();
		await act(async () => toggleDetails(details));
		expect(details.open).toBe(false);
		expect(details.querySelector("[inert]")).toBeNull();
	});
});
