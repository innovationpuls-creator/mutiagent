// @card group="AI 动作" page height=456 subtitle="发起、生长、暂停、失败、重试、落定"
import {
	aiNextPhase,
	Button,
	type GrowStep,
	GrowSteps,
	Mascot,
	nudge,
	StatusBadge,
	sendTo,
} from "onetree";
import { useEffect, useReducer, useRef, useState } from "react";

type Phase = Parameters<typeof aiNextPhase>[0];
type Event = Parameters<typeof aiNextPhase>[1];

const STEPS = [
	{ id: "text", label: "讲解", doing: "正在写讲解" },
	{ id: "video", label: "视频", doing: "正在找视频" },
	{ id: "anim", label: "动画", doing: "正在做动画" },
	{ id: "layout", label: "排版", doing: "正在排版" },
];
const STEP_MS = 1100;
/** 第一次走到视频这一步时失败，用来演示就地重试。 */
const FAILS_AT = 1;

interface State {
	phase: Phase;
	units: GrowStep["state"][];
	failedOnce: boolean;
}
type Act = { type: "send"; event: Event } | { type: "tick" };

const FRESH: State = {
	phase: "idle",
	units: STEPS.map(() => "seed"),
	failedOnce: false,
};

/** 正在长的退回种子，已完成的保留。 */
const calm = (units: State["units"]) =>
	units.map((u) => (u === "growing" ? "seed" : u));

/** 往前走一步：正在做的有了结果，下一个开始长。 */
function tick(state: State): State {
	if (state.phase !== "running") return state;
	const units = [...state.units];
	const now = units.indexOf("growing");
	const fails = now === FAILS_AT && !state.failedOnce;
	if (now >= 0) units[now] = fails ? "failed" : "ready";
	const next = units.indexOf("seed");
	if (next >= 0) units[next] = "growing";
	const failedOnce = state.failedOnce || fails;
	if (next >= 0) return { ...state, units, failedOnce };
	const event = units.includes("failed") ? "partial" : "succeed";
	return {
		phase: aiNextPhase("running", event) ?? "settled",
		units,
		failedOnce,
	};
}

function reduce(state: State, act: Act): State {
	if (act.type === "tick") return tick(state);
	const phase = aiNextPhase(state.phase, act.event);
	if (!phase) return state;
	if (act.event === "start") return { ...FRESH, phase };
	// AI 接住请求的同时，第一步就开始长，中间不空等。
	if (act.event === "firstEvent") return tick({ ...state, phase });
	if (act.event === "retry")
		return {
			...state,
			phase,
			units: state.units.map((u) => (u === "failed" ? "seed" : u)),
		};
	return { ...state, phase, units: calm(state.units) };
}

const STATUS: Record<Phase, string> = {
	idle: "还没有生成",
	submitting: "正在提交",
	running: "正在生成",
	succeeded: "已生成",
	settled: "已生成",
	partial: "视频没有完成，其余可以先看",
	failed: "没能生成",
	paused: "已暂停，完成的部分保留着",
};

function Controls({
	phase,
	send,
}: {
	phase: Phase;
	send: (event: Event) => void;
}) {
	switch (phase) {
		case "idle":
			return <Button onClick={() => send("start")}>生成本章内容</Button>;
		case "submitting":
		case "running":
			return (
				<Button variant="secondary" onClick={() => send("pause")}>
					暂停生成
				</Button>
			);
		case "paused":
			return <Button onClick={() => send("resume")}>继续生成</Button>;
		case "partial":
			return <Button onClick={() => send("retry")}>重试视频</Button>;
		default:
			return (
				<Button variant="secondary" onClick={() => send("start")}>
					重新生成
				</Button>
			);
	}
}

const mood = (phase: Phase) =>
	phase === "succeeded" || phase === "settled"
		? "happy"
		: phase === "partial" || phase === "failed"
			? "worried"
			: "follow";

export default function Preview() {
	const [{ phase, units }, act] = useReducer(reduce, FRESH);
	const active = phase === "submitting" || phase === "running";
	const ai = useRef<HTMLDivElement>(null);
	const steps = useRef<HTMLDivElement>(null);
	const [look, setLook] = useState<{ x: number; y: number } | null>(null);
	useEffect(() => {
		if (!ai.current) return;
		if (phase === "succeeded" || phase === "settled") nudge(ai.current);
		if (phase !== "submitting") return;
		// 按下的地方就是请求出发的地方；接住了才算开始，中途离开就撤回。
		const flight = new AbortController();
		void sendTo(ai.current, { signal: flight.signal }).then((caught) => {
			if (caught && !flight.signal.aborted)
				act({ type: "send", event: "firstEvent" });
		});
		return () => flight.abort();
	}, [phase]);
	useEffect(() => {
		if (phase !== "running") return;
		const timer = setInterval(() => act({ type: "tick" }), STEP_MS);
		return () => clearInterval(timer);
	}, [phase]);
	const growing = units.indexOf("growing");
	const watching = growing < 0 ? units.indexOf("failed") : growing;
	useEffect(() => {
		// 看着正在长的那一步，或没做成的那一步；都没有就看按钮，等人来按。
		const row = steps.current?.querySelectorAll(".leaf-grow-step")[watching];
		const r = (
			row ?? steps.current?.parentElement?.querySelector(".ai-head > .button")
		)?.getBoundingClientRect();
		if (r) setLook({ x: r.left + 40, y: r.top + r.height / 2 });
	}, [watching]);
	const done = units.filter((u) => u === "ready").length;
	return (
		<div className="pv">
			<div className="ai-head">
				<div ref={ai}>
					<Mascot size="md" still mode={mood(phase)} lookAt={look} />
				</div>
				<div className="ai-title">
					<h3 className="h3">2.1　函数的极限</h3>
					<StatusBadge
						tone={
							phase === "partial"
								? "warning"
								: done === STEPS.length
									? "success"
									: active
										? "accent"
										: "neutral"
						}
					>
						{STATUS[phase]}
					</StatusBadge>
				</div>
				<Controls
					phase={phase}
					send={(event) => act({ type: "send", event })}
				/>
			</div>
			<div ref={steps}>
				{phase === "idle" ? (
					<p className="pv-note">
						点“生成本章内容”。视频会先失败一次，用来看就地重试；中途可以暂停。
					</p>
				) : (
					<GrowSteps
						title={`${phase === "paused" ? "已暂停 · 已完成" : "函数的极限 ·"} ${done}/${STEPS.length} 步`}
						paused={phase === "paused"}
						steps={STEPS.map((step, i) => ({
							id: step.id,
							label: step.label,
							state: units[i],
							text:
								units[i] === "growing"
									? step.doing
									: units[i] === "failed"
										? "没有找到合适的视频，可以重试"
										: undefined,
						}))}
					/>
				)}
			</div>
		</div>
	);
}
