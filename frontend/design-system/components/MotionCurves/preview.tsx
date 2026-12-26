// @card group="动效" page height=660 subtitle="五根弹簧和翻页的曲线、时长"
import {
	Button,
	compositorTransition,
	framer,
	getMotionTier,
	springTokens,
} from "onetree";
import { useRef } from "react";

const NOTE = {
	press: "按下",
	leave: "退场",
	settle: "显现、选中底块、视线",
	land: "升起、送达",
	grow: "原位生长",
	turn: "翻页",
} as const;
type Key = keyof typeof NOTE;

const curveOf = (name: Key) => {
	const { duration, ease } = compositorTransition(springTokens[name]) as {
		duration: number;
		ease: ((t: number) => number) | [number, number, number, number];
	};
	return {
		ms: Math.round(duration * 1000),
		ease: Array.isArray(ease) ? framer.cubicBezier(...ease) : ease,
	};
};

/** 横轴统一到 900ms，长短可以直接比。 */
const SPAN_MS = 900;
const STEPS = 60;

function Curve({ name }: { name: Key }) {
	const dot = useRef<HTMLSpanElement>(null);
	const { ms, ease } = curveOf(name);
	const path = Array.from({ length: STEPS + 1 }, (_, i) => {
		const p = i / STEPS;
		return `${i ? "L" : "M"}${((p * ms) / SPAN_MS) * 200} ${64 - ease(p) * 56}`;
	}).join(" ");
	const run = () => {
		if (getMotionTier() === "minimal") return;
		const track = dot.current?.parentElement;
		if (!dot.current || !track) return;
		const far = track.clientWidth - dot.current.offsetWidth;
		dot.current.animate(
			Array.from({ length: STEPS + 1 }, (_, i) => ({
				transform: `translateX(${ease(i / STEPS) * far}px)`,
			})),
			{ duration: ms },
		);
	};
	return (
		<figure className="curve">
			<svg
				viewBox="0 0 200 72"
				role="img"
				aria-label={`${name}，${ms} 毫秒停稳`}
			>
				<path className="curve-axis" d="M0 64H200M0 8H200" />
				<path className="curve-line" d={path} />
			</svg>
			<figcaption>
				<span className="h5">{NOTE[name]}</span>
				<span className="pv-note">
					<code className="code">
						{name === "turn" ? "ease-turn" : `spring-${name}`}
					</code>
					{` · ${ms}ms`}
				</span>
			</figcaption>
			<div className="curve-track">
				<span ref={dot} className="curve-dot" />
			</div>
			<Button
				size="sm"
				variant="ghost"
				onClick={run}
				aria-label={`播放${NOTE[name]}`}
			>
				播放
			</Button>
		</figure>
	);
}

export default function Preview() {
	return (
		<div className="pv curve-grid">
			{(Object.keys(NOTE) as Key[]).map((name) => (
				<Curve key={name} name={name} />
			))}
		</div>
	);
}
