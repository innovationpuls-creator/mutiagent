/**
 * The shared stage every section animation plays on — the course's equivalent of a film's
 * component kit. The animation agent only writes the scene (objects with `data-show` /
 * `data-focus` and one caption per step); the stage supplies the palette, the step controls,
 * the caption bar, the progress ticks, autoplay and the frame height, so every animation in
 * the course looks and behaves the same way.
 *
 * Contract inside the animation HTML (all optional — older animations get palette + sizing):
 * - root `.section-animation`, with an `<ol class="stage-captions">` holding one
 *   `<li data-step="k">` per step;
 * - `data-show="2"`, `"2-4"` or `"2-"`: the element is on stage only in those steps;
 * - `data-focus="3"` or `"3,5"`: the element is the one thing to look at in those steps;
 * - `window.OneTreeStage.onStep((step, total) => …)` for anything computed per step.
 */

export const ANIMATION_SIZE_MESSAGE = "onetree:animation-size";

const AUTOPLAY_STEP_MS = 3600;

const STAGE_STYLE = `
:root{
--stage-paper:oklch(98.5% 0.01 80);--stage-ink:oklch(26% 0.04 235);--stage-ink-soft:oklch(46% 0.03 235);
--stage-line:oklch(84% 0.03 73);--stage-focus:oklch(66% 0.15 45);--stage-focus-text:oklch(50% 0.14 45);
--stage-focus-fill:oklch(92% 0.05 55);--stage-reason:oklch(49% 0.06 235);--stage-reason-fill:oklch(91% 0.03 220);
--stage-good:oklch(55% 0.09 140);--stage-cta-a:oklch(78% 0.12 55);--stage-cta-b:oklch(72% 0.13 28);--stage-cta-ink:oklch(24% 0.05 35);--stage-tick-done:oklch(66% 0.15 45 / 0.4);--stage-bad:oklch(56% 0.14 28);--stage-ease:cubic-bezier(0.22,1,0.36,1);
--color-canvas-base:var(--stage-paper);--color-canvas-surface:var(--stage-paper);--color-surface:var(--stage-paper);
--color-text-primary:var(--stage-ink);--color-text-whisper:var(--stage-ink-soft);--color-border:var(--stage-line);
--color-border-subtle:var(--stage-line);--color-primary:var(--stage-focus);--color-secondary:var(--stage-reason);
color-scheme:light;
}
html,body{margin:0;padding:0;background:transparent;color:var(--stage-ink);
font:15px/1.6 "LXGW WenKai","PingFang SC","Noto Sans SC",system-ui,sans-serif;}
.section-animation{box-sizing:border-box;max-inline-size:100%;overflow-wrap:anywhere;overflow-x:clip;overflow-clip-margin:8px;}
.section-animation table{display:block;max-inline-size:100%;overflow-x:auto;}
.section-animation svg{max-inline-size:100%;block-size:auto;}
.section-animation [data-show]{transition:opacity .45s var(--stage-ease),transform .45s var(--stage-ease);}
.section-animation [data-show]:not(.is-shown){opacity:0;transform:translateY(6px);pointer-events:none;}
.section-animation svg [data-show]:not(.is-shown){transform:none;}
.section-animation .is-focus{color:var(--stage-focus-text);}
.section-animation svg .is-focus{stroke:var(--stage-focus);}
.section-animation .stage-captions{display:none;}
.stage-bar{display:flex;align-items:center;gap:10px;margin-top:14px;padding-top:12px;
border-top:1px solid var(--stage-line);}
.stage-caption{flex:1 1 auto;min-width:0;margin:0;color:var(--stage-ink);}
.stage-caption b{color:var(--stage-focus-text);font-weight:600;margin-right:6px;font-variant-numeric:tabular-nums;}
.stage-ticks{display:flex;gap:4px;align-items:center;}
.stage-tick{inline-size:14px;block-size:4px;border-radius:2px;background:var(--stage-line);
transition:transform .3s var(--stage-ease);}
.stage-tick.is-done{background:var(--stage-tick-done);}
.stage-tick.is-now{background:var(--stage-focus);transform:scaleY(1.6);}
.stage-btn{flex:none;min-inline-size:36px;block-size:32px;padding:0 14px;border:1px solid var(--stage-line);
border-radius:999px;background:var(--stage-paper);color:var(--stage-ink);font:inherit;font-size:13px;cursor:pointer;}
.stage-btn.is-primary{border-color:transparent;background:linear-gradient(135deg,var(--stage-cta-a),var(--stage-cta-b));color:var(--stage-cta-ink);}
.stage-btn.is-primary:hover:not(:disabled){border-color:transparent;filter:brightness(1.03);}
.stage-btn:hover:not(:disabled){border-color:var(--stage-focus);}
.stage-btn:focus-visible{outline:2px solid var(--stage-focus);outline-offset:2px;}
.stage-btn:disabled{opacity:.4;cursor:default;}
@media (max-width:480px){.stage-bar{flex-wrap:wrap}.stage-caption{flex-basis:100%;order:-1}.stage-ticks{flex:1}}
@media (prefers-reduced-motion:reduce){.section-animation *,.stage-tick{transition:none !important;animation:none !important;}
.section-animation [data-show]:not(.is-shown){transform:none;}}
`;

type StepListener = (step: number, total: number) => void;

interface StageApi {
	onStep(listener: StepListener): void;
	go(step: number): void;
}

declare global {
	interface Window {
		OneTreeStage?: StageApi;
	}
}

/**
 * Runs inside the animation iframe. Must stay self-contained: it is serialised with
 * `toString()` into the iframe document, so it may not reference anything outside itself.
 */
export function stageRuntime(win: Window, autoplayStepMs: number): void {
	const doc = win.document;
	const listeners: StepListener[] = [];
	// Scene scripts may register before the stage starts; they are called on the first step.
	win.OneTreeStage = {
		onStep(listener) {
			listeners.push(listener);
		},
		go() {},
	};

	const reportSize = (root: Element | null) => {
		const target = root ?? doc.body;
		if (!target || win.parent === win) return;
		const height = Math.ceil(target.getBoundingClientRect().height);
		win.parent.postMessage({ type: "onetree:animation-size", height }, "*");
	};

	const start = () => {
		const root = doc.querySelector(".section-animation");
		if (typeof ResizeObserver !== "undefined") {
			new ResizeObserver(() => reportSize(root)).observe(root ?? doc.body);
		}
		reportSize(root);
		if (!root) return;

		const captions = Array.from(
			root.querySelectorAll<HTMLElement>(".stage-captions [data-step]"),
		);
		const total = captions.length;
		if (total < 2) return;

		const inRange = (spec: string, step: number) =>
			spec.split(",").some((part) => {
				const [from, to] = part.split("-").map((value) => value.trim());
				const low = Number(from);
				if (!Number.isFinite(low)) return false;
				if (to === undefined) return step === low;
				const high = to === "" ? Number.POSITIVE_INFINITY : Number(to);
				return step >= low && step <= high;
			});

		const bar = doc.createElement("div");
		bar.className = "stage-bar";
		const prev = doc.createElement("button");
		prev.type = "button";
		prev.className = "stage-btn";
		prev.textContent = "上一步";
		const next = doc.createElement("button");
		next.type = "button";
		// 图解里要做的事是“下一步”：和全站主按钮同一种珊瑚（样板链路 R5）
		next.className = "stage-btn is-primary";
		next.textContent = "下一步";
		const replay = doc.createElement("button");
		replay.type = "button";
		replay.className = "stage-btn";
		replay.textContent = "重播";
		const caption = doc.createElement("p");
		caption.className = "stage-caption";
		caption.setAttribute("aria-live", "polite");
		const ticks = doc.createElement("div");
		ticks.className = "stage-ticks";
		ticks.setAttribute("aria-hidden", "true");
		const tickEls = captions.map(() => {
			const tick = doc.createElement("span");
			tick.className = "stage-tick";
			ticks.append(tick);
			return tick;
		});
		bar.append(caption, prev, ticks, next, replay);
		root.append(bar);

		let current = 1;
		let timer: number | undefined;
		const stopAutoplay = () => {
			if (timer !== undefined) win.clearTimeout(timer);
			timer = undefined;
		};

		const apply = (step: number) => {
			current = Math.min(Math.max(step, 1), total);
			root.setAttribute("data-current-step", String(current));
			for (const el of Array.from(
				root.querySelectorAll<HTMLElement>("[data-show]"),
			)) {
				el.classList.toggle(
					"is-shown",
					inRange(el.dataset.show ?? "", current),
				);
			}
			for (const el of Array.from(
				root.querySelectorAll<HTMLElement>("[data-focus]"),
			)) {
				el.classList.toggle(
					"is-focus",
					inRange(el.dataset.focus ?? "", current),
				);
			}
			captions.forEach((item, index) => {
				item.classList.toggle("is-current", index + 1 === current);
			});
			tickEls.forEach((tick, index) => {
				tick.classList.toggle("is-done", index + 1 < current);
				tick.classList.toggle("is-now", index + 1 === current);
			});
			caption.innerHTML = "";
			const label = doc.createElement("b");
			label.textContent = `${current}/${total}`;
			caption.append(
				label,
				doc.createTextNode(captions[current - 1]?.textContent?.trim() ?? ""),
			);
			prev.disabled = current === 1;
			next.disabled = current === total;
			for (const listener of listeners) {
				try {
					listener(current, total);
				} catch {
					// A broken scene hook must not take the controls down with it.
				}
			}
		};

		const schedule = () => {
			stopAutoplay();
			if (current >= total) return;
			timer = win.setTimeout(() => {
				apply(current + 1);
				schedule();
			}, autoplayStepMs);
		};

		const userGo = (step: number) => {
			stopAutoplay();
			apply(step);
		};
		prev.addEventListener("click", () => userGo(current - 1));
		next.addEventListener("click", () => userGo(current + 1));
		replay.addEventListener("click", () => {
			apply(1);
			if (!reducedMotion()) schedule();
		});
		root.addEventListener("keydown", (event) => {
			const key = (event as KeyboardEvent).key;
			if (key === "ArrowRight") userGo(current + 1);
			if (key === "ArrowLeft") userGo(current - 1);
		});
		win.OneTreeStage = {
			onStep(listener) {
				listeners.push(listener);
				listener(current, total);
			},
			go: userGo,
		};

		const reducedMotion = () =>
			typeof win.matchMedia === "function" &&
			win.matchMedia("(prefers-reduced-motion: reduce)").matches;

		apply(1);
		if (reducedMotion()) return;
		if (typeof IntersectionObserver === "undefined") {
			schedule();
			return;
		}
		const seen = new IntersectionObserver((entries) => {
			if (entries.some((entry) => entry.isIntersecting)) {
				seen.disconnect();
				schedule();
			}
		});
		seen.observe(root);
	};

	if (doc.readyState === "loading") {
		doc.addEventListener("DOMContentLoaded", start);
	} else {
		start();
	}
}

/**
 * Wraps a stored animation in the shared stage (palette, controls, sizing). The runtime goes in
 * the head, before any scene script, so scenes can call `OneTreeStage.onStep` while they load;
 * it starts once the document is parsed. `__name` covers bundlers that wrap function names.
 */
export function composeAnimationDocument(html: string): string {
	const stage =
		`<meta charset="utf-8"><style data-stage>${STAGE_STYLE}</style>` +
		`<script data-stage>var __name=function(f){return f};(${stageRuntime.toString()})(window, ${AUTOPLAY_STEP_MS});</script>`;
	const body = /<body[^>]*>/i.test(html) ? html : `<body>${html}</body>`;
	const document = /<head[^>]*>/i.test(body)
		? body.replace(/<head([^>]*)>/i, `<head$1>${stage}`)
		: `<head>${stage}</head>${body}`;
	return /<html[\s>]/i.test(document)
		? document
		: `<!doctype html><html>${document}</html>`;
}
