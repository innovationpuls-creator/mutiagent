import { useEffect, useRef, useState } from "react";
import { expectLongFrames } from "../../lib/motion";
import { GROW_MS, stageAt } from "./grove";
import type { GroveHandle, GrovePalette } from "./grove3d/groveScene";

type Props = {
	/** full 档才播放；否则直接画长成后的静止画面 */
	live: boolean;
	/** 生长走到哪个阶段（0–4） */
	onStage: (stage: number) => void;
};

/** CSS 里的颜色（OKLCH）经 2D 画布换成 three.js 能读的 sRGB。 */
function toRgb(value: string, probe: CanvasRenderingContext2D | null) {
	if (!probe) return "black";
	probe.clearRect(0, 0, 1, 1);
	probe.fillStyle = value;
	probe.fillRect(0, 0, 1, 1);
	const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
	return `rgb(${r}, ${g}, ${b})`;
}

/** 颜色在 auth.css 里定义（--grove-*），这里只读出来。 */
function readPalette(el: HTMLElement): GrovePalette {
	const css = getComputedStyle(el);
	const probe = document
		.createElement("canvas")
		.getContext("2d", { willReadFrequently: true });
	const v = (name: string) =>
		toRgb(css.getPropertyValue(`--grove-${name}`).trim(), probe);
	return {
		bark: v("bark"),
		barkFar: v("bark-far"),
		leaf: v("leaf"),
		leafFar: v("leaf-far"),
		blossoms: [v("blossom-1"), v("blossom-2")],
		mote: v("mote"),
		ground: v("ground"),
		groundGlow: css.getPropertyValue("--grove-ground-glow").trim(),
		groundFade: css.getPropertyValue("--grove-ground-fade").trim(),
		fog: v("fog"),
		sky: v("sky"),
		sun: v("sun"),
	};
}

/** 指针朝哪边，镜头就朝哪边轻轻转过去；离开后慢慢回正。 */
function usePointerLean() {
	const target = useRef(0);
	useEffect(() => {
		const move = (event: PointerEvent) => {
			target.current = (event.clientX / window.innerWidth - 0.5) * 2;
		};
		const leave = () => {
			target.current = 0;
		};
		window.addEventListener("pointermove", move, { passive: true });
		document.documentElement.addEventListener("pointerleave", leave);
		return () => {
			window.removeEventListener("pointermove", move);
			document.documentElement.removeEventListener("pointerleave", leave);
		};
	}, []);
	return target;
}

/** 三维场景按需加载（不进首屏包）；没有 WebGL 时什么也不画，五个阶段照常列出。 */
function useGrove(ref: React.RefObject<HTMLCanvasElement | null>) {
	const [grove, setGrove] = useState<GroveHandle | null>(null);
	useEffect(() => {
		const canvas = ref.current;
		if (!canvas) return;
		let handle: GroveHandle | null = null;
		let cancelled = false;
		import("./grove3d/groveScene")
			.then(({ createGrove }) => {
				if (cancelled) return;
				const end = expectLongFrames();
				try {
					handle = createGrove(canvas, readPalette(canvas));
					setGrove(handle);
				} catch {
					handle = null;
				} finally {
					end();
				}
			})
			.catch(() => {});
		return () => {
			cancelled = true;
			handle?.dispose();
		};
	}, [ref]);
	return grove;
}

function fitCanvas(canvas: HTMLCanvasElement, grove: GroveHandle) {
	const { width, height } = canvas.getBoundingClientRect();
	if (width > 0 && height > 0) grove.resize(width, height);
	return width > 0 && height > 0;
}

/**
 * 会长大的树林（docs/ui-design/14）。
 * 进入视口才开始生长；页面隐藏或滚出视口时暂停，回来接着长。
 */
export function GroveCanvas({ live, onStage }: Props) {
	const ref = useRef<HTMLCanvasElement>(null);
	const lean = usePointerLean();
	const grove = useGrove(ref);
	const stageRef = useRef(onStage);
	stageRef.current = onStage;

	useEffect(() => {
		const canvas = ref.current;
		if (!canvas || !grove) return;
		if (live) return runLoop(canvas, grove, lean, stageRef);
		stageRef.current(4);
		const still = () => {
			if (fitCanvas(canvas, grove)) grove.render(GROW_MS + 2000, 0, 0);
		};
		still();
		grove.ready.then(still);
		return watchSize(canvas, still);
	}, [live, grove, lean]);

	return (
		<div
			className={`login-grove-canvas${grove ? " is-ready" : ""}`}
			aria-hidden="true"
		>
			<canvas ref={ref} />
		</div>
	);
}

function runLoop(
	canvas: HTMLCanvasElement,
	grove: GroveHandle,
	lean: { current: number },
	stageRef: { current: (stage: number) => void },
) {
	let elapsed = 0;
	let last = 0;
	let raf = 0;
	let visible = false;
	let shownLean = 0;
	let stage = -1;
	let sized = fitCanvas(canvas, grove);
	const tick = (now: number) => {
		raf = requestAnimationFrame(tick);
		const dt = last ? Math.min(now - last, 64) : 0;
		last = now;
		elapsed += dt;
		shownLean += (lean.current - shownLean) * Math.min(1, dt / 900);
		if (!sized) return;
		grove.render(elapsed, 1, shownLean);
		const next = stageAt(elapsed);
		if (next !== stage) {
			stage = next;
			stageRef.current(next);
		}
	};
	const sync = () => {
		if (visible && !document.hidden) {
			if (!raf) {
				last = 0;
				raf = requestAnimationFrame(tick);
			}
		} else {
			cancelAnimationFrame(raf);
			raf = 0;
		}
	};
	const stopWatching = watchVisible(canvas, (next) => {
		visible = next;
		sync();
	});
	const stopResize = watchSize(canvas, () => {
		sized = fitCanvas(canvas, grove);
	});
	document.addEventListener("visibilitychange", sync);
	return () => {
		cancelAnimationFrame(raf);
		stopWatching();
		stopResize();
		document.removeEventListener("visibilitychange", sync);
	};
}

/** 浏览器没有 IntersectionObserver 时当作一直可见。 */
function watchVisible(el: Element, onChange: (visible: boolean) => void) {
	if (typeof IntersectionObserver === "undefined") {
		onChange(true);
		return () => {};
	}
	const io = new IntersectionObserver(
		([entry]) => onChange(entry.isIntersecting),
		{
			threshold: 0.25,
		},
	);
	io.observe(el);
	return () => io.disconnect();
}

/** 没有 ResizeObserver 时退回监听窗口尺寸。 */
function watchSize(el: Element, onResize: () => void) {
	if (typeof ResizeObserver === "undefined") {
		window.addEventListener("resize", onResize);
		return () => window.removeEventListener("resize", onResize);
	}
	const ro = new ResizeObserver(onResize);
	ro.observe(el);
	return () => ro.disconnect();
}
