// @card group="动效" page height=1310 subtitle="动画的逻辑：谁引起的，接着谁，后果多大，反悔了怎么办"
import {
	Button,
	deliver,
	Mascot,
	play,
	Reveal,
	sendTo,
	takeBack,
	writeText,
} from "onetree";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

const SIDES = [
	{ at: "top", label: "上" },
	{ at: "right", label: "右" },
	{ at: "bottom", label: "下" },
	{ at: "left", label: "左" },
] as const;

function Part({
	title,
	text,
	children,
}: {
	title: string;
	text: string;
	children: ReactNode;
}) {
	return (
		<section>
			<div>
				<h2 className="h4">{title}</h2>
				<p className="pv-note">{text}</p>
			</div>
			{children}
		</section>
	);
}

function Cause() {
	const [side, setSide] = useState("");
	return (
		<Part
			title="谁引起的"
			text="按哪一边，内容就从哪一边来。不用写来处，系统记得你按在哪里。"
		>
			<div className="logic-stage">
				{SIDES.map(({ at, label }) => (
					<Button
						key={at}
						data-at={at}
						size="sm"
						variant="secondary"
						onClick={() => setSide(label)}
					>
						{label}
					</Button>
				))}
				{side ? (
					<Reveal key={side} className="logic-card">
						从{side}边来
					</Reveal>
				) : (
					<p className="pv-note">按任意一边</p>
				)}
			</div>
		</Part>
	);
}

const TEXT = "自变量靠近某一点时，函数值靠近的那个数，就是函数在这一点的极限。";
type Step = "idle" | "sending" | "writing" | "done";
const NEXT: Record<Step, string> = {
	idle: "写一段讲解",
	sending: "交给 AI",
	writing: "正在写",
	done: "再写一次",
};

function Relay() {
	const ai = useRef<HTMLDivElement>(null);
	const text = useRef<HTMLParagraphElement>(null);
	const card = useRef<HTMLDivElement>(null);
	const [step, setStep] = useState<Step>("idle");
	const busy = step === "sending" || step === "writing";
	useLayoutEffect(() => {
		if (step === "writing" && text.current)
			void writeText(text.current).then(() => setStep("done"));
		if (step === "done" && card.current && ai.current)
			void deliver(card.current, ai.current);
	}, [step]);
	/** 状态要等下一次渲染才变：连点两下，第二下在这里拦住。 */
	const sending = useRef(false);
	const start = async () => {
		if (busy || sending.current || !ai.current) return;
		sending.current = true;
		// 先把上一次的收干净：消息回到 AI 身上，旧的文字退回虚线。
		const old = text.current;
		await Promise.all([
			card.current && takeBack(card.current, ai.current),
			old && play(old, "reveal", { phase: "exit" }),
		]);
		setStep("sending");
		await sendTo(ai.current);
		sending.current = false;
		setStep("writing");
	};
	return (
		<Part
			title="接着谁"
			text="按钮把请求交给 AI，AI 写出正文，写完才说话。每一步都从上一步停下的地方开始。"
		>
			<div className="logic-stage logic-relay">
				<div className="logic-text">
					<p
						className="ot-seed"
						data-written={step === "writing" || step === "done" || undefined}
						aria-hidden="true"
					/>
					{step === "writing" || step === "done" ? (
						<p ref={text}>{TEXT}</p>
					) : null}
				</div>
				<Button aria-disabled={busy || undefined} onClick={start}>
					{NEXT[step]}
				</Button>
				<div className="logic-ai" data-speaks>
					<div ref={ai}>
						<Mascot
							size="md"
							still
							look={step === "done" ? undefined : "up-left"}
							mode={step === "done" ? "happy" : "follow"}
						/>
					</div>
					{step === "done" ? (
						<div ref={card} className="logic-card" role="status">
							写好了
						</div>
					) : null}
				</div>
			</div>
		</Part>
	);
}

/** 新的从 AI 身上长出来，原来的就在原处退场：留一张照片淡掉，不一下子没了。 */
function leave(el: HTMLElement) {
	const old = el.cloneNode(true) as HTMLElement;
	old.setAttribute("aria-hidden", "true");
	old.style.opacity = getComputedStyle(el).opacity;
	el.after(old);
	void play(old, "reveal", { phase: "exit" }).then(() => old.remove());
}

function Size() {
	const box = useRef<HTMLDivElement>(null);
	const ai = useRef<HTMLDivElement>(null);
	const [said, setSaid] = useState("后果越大，动静越大，也越少见");
	const show = (level: number, text: string) => {
		if (!box.current || !ai.current) return;
		// 上一次还没长完就又按了：从此刻接着长，不用先送走谁。
		const growing = getComputedStyle(box.current).maskImage !== "none";
		if (level === 4 && !growing) leave(box.current);
		flushSync(() => setSaid(text));
		if (level === 1) void play(box.current, "press");
		if (level === 2) void play(box.current, "reveal");
		if (level === 3) void play(box.current, "rise");
		if (level === 4) void deliver(box.current, ai.current);
	};
	return (
		<Part
			title="后果多大"
			text="同一块内容，后果不同，动静就不同。第五级留给学完一章，一段旅程只用一次。"
		>
			<div className="logic-stage logic-relay">
				<div className="logic-text logic-target">
					<div ref={box} className="logic-card">
						{said}
					</div>
				</div>
				<div className="logic-steps">
					<Button
						size="sm"
						variant="secondary"
						onClick={() => show(1, "选中了一项")}
					>
						1 选中
					</Button>
					<Button
						size="sm"
						variant="secondary"
						onClick={() => show(2, "换了一段内容")}
					>
						2 换内容
					</Button>
					<Button
						size="sm"
						variant="secondary"
						onClick={() => show(3, "打开了测验")}
					>
						3 打开测验
					</Button>
					<Button
						size="sm"
						variant="secondary"
						onClick={() => show(4, "AI 写完了一章")}
					>
						4 AI 写完
					</Button>
				</div>
				<div ref={ai} className="logic-ai">
					<Mascot size="md" still look="up-left" />
				</div>
			</div>
		</Part>
	);
}

function Regret() {
	const ai = useRef<HTMLDivElement>(null);
	const card = useRef<HTMLDivElement>(null);
	const [open, setOpen] = useState(false);
	/** 正在收回的也还留在页面上，收完才拿掉。 */
	const [shown, setShown] = useState(false);
	const want = useRef(false);
	useLayoutEffect(() => {
		if (!card.current || !ai.current) return;
		if (open) void deliver(card.current, ai.current);
		else
			void takeBack(card.current, ai.current).then(() => {
				if (!want.current) setShown(false);
			});
	}, [open]);
	const toggle = () => {
		want.current = !want.current;
		setOpen(want.current);
		setShown(true);
	};
	return (
		<Part
			title="反悔了怎么办"
			text="连着按几下。它总是从当时的大小接着走，不会跳，也不用等它播完。"
		>
			<div className="logic-stage logic-relay">
				<span />
				<span />
				<Button variant="secondary" aria-expanded={open} onClick={toggle}>
					{open ? "收回" : "让 AI 说话"}
				</Button>
				<div className="logic-ai" data-speaks>
					<div ref={ai}>
						<Mascot size="md" still look="left" />
					</div>
					{shown ? (
						<div ref={card} className="logic-card">
							第 3 节可以开始读了
						</div>
					) : null}
				</div>
			</div>
		</Part>
	);
}

export default function Preview() {
	return (
		<main className="logic">
			<Cause />
			<Relay />
			<Size />
			<Regret />
		</main>
	);
}
