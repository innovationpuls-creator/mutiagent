import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	ANIMATION_SIZE_MESSAGE,
	composeAnimationDocument,
	stageRuntime,
} from "./animationStage";

const SCENE = `
<div class="section-animation">
	<div data-entity="stack">栈 [3, 5]</div>
	<div data-entity="seven" data-show="2-" data-focus="2">7</div>
	<div data-entity="top" data-show="3" data-focus="3">top</div>
	<ol class="stage-captions">
		<li data-step="1">栈里有 3 和 5</li>
		<li data-step="2">push(7)</li>
		<li data-step="3">top 指向 7</li>
	</ol>
</div>`;

const entity = (id: string) =>
	document.querySelector<HTMLElement>(`[data-entity="${id}"]`) as HTMLElement;
const button = (name: string) =>
	Array.from(document.querySelectorAll<HTMLButtonElement>(".stage-btn")).find(
		(item) => item.textContent === name,
	) as HTMLButtonElement;
const caption = () => document.querySelector(".stage-caption")?.textContent;

describe("animation stage", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		document.body.innerHTML = SCENE;
	});
	afterEach(() => {
		vi.useRealTimers();
		document.body.innerHTML = "";
		delete window.OneTreeStage;
	});

	it("plays one step at a time: objects enter on their step and take the focus", () => {
		stageRuntime(window, 1000);

		expect(caption()).toBe("1/3栈里有 3 和 5");
		expect(entity("seven").classList.contains("is-shown")).toBe(false);
		expect(button("上一步").disabled).toBe(true);

		button("下一步").click();
		expect(caption()).toBe("2/3push(7)");
		expect(entity("seven").classList.contains("is-shown")).toBe(true);
		expect(entity("seven").classList.contains("is-focus")).toBe(true);
		expect(entity("top").classList.contains("is-shown")).toBe(false);

		button("下一步").click();
		expect(entity("seven").classList.contains("is-focus")).toBe(false);
		expect(entity("top").classList.contains("is-focus")).toBe(true);
		expect(button("下一步").disabled).toBe(true);
	});

	it("autoplays once to the end and stops as soon as the student takes over", () => {
		stageRuntime(window, 1000);
		vi.advanceTimersByTime(1000);
		expect(caption()).toBe("2/3push(7)");

		button("上一步").click();
		vi.advanceTimersByTime(5000);
		expect(caption()).toBe("1/3栈里有 3 和 5");
	});

	it("gives scene scripts the step so the same step always draws the same picture", () => {
		const seen: number[] = [];
		window.OneTreeStage = undefined;
		stageRuntime(window, 1000);
		window.OneTreeStage?.onStep((step) => seen.push(step));
		window.OneTreeStage?.go(3);
		window.OneTreeStage?.go(2);
		expect(seen).toEqual([1, 3, 2]);
	});

	it("leaves single-step and legacy animations without controls", () => {
		document.body.innerHTML =
			'<div class="section-animation"><p>旧动画</p></div>';
		stageRuntime(window, 1000);
		expect(document.querySelector(".stage-bar")).toBeNull();
	});
});

describe("composeAnimationDocument", () => {
	it("loads the stage in the head, before any scene script can call it", () => {
		const doc = composeAnimationDocument(
			'<!doctype html><html><head><meta charset="utf-8"></head><body><div class="section-animation"></div><script>OneTreeStage.onStep(function(){})</script></body></html>',
		);
		const stage = doc.indexOf("<script data-stage>");
		expect(stage).toBeGreaterThan(-1);
		expect(stage).toBeLessThan(doc.indexOf("</head>"));
		expect(doc.indexOf("--stage-focus")).toBeLessThan(doc.indexOf("<body>"));
		expect(doc).toContain("(window, 3600)");
	});

	it("wraps a bare fragment into a full document", () => {
		const doc = composeAnimationDocument(
			'<div class="section-animation"></div>',
		);
		expect(doc.startsWith("<!doctype html><html><head>")).toBe(true);
		expect(doc).toContain('<body><div class="section-animation"></div>');
	});

	it("names the size message the leaf page listens for", () => {
		expect(composeAnimationDocument("<div></div>")).toContain(
			ANIMATION_SIZE_MESSAGE,
		);
	});
});
