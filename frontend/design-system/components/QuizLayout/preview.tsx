// @card group="版式" page height=800 subtitle="答题：题号排在弧线上，交卷后背景转成金色"
import {
	Button,
	easeHeight,
	getMotionTier,
	Mascot,
	moveAlong,
	Reveal,
	wavePage,
} from "onetree";
import { type ReactNode, useRef, useState } from "react";
import { flushSync } from "react-dom";

/** n = 1、2、3 时两个数各有多大；n = 4 留空，让人自己算。 */
const PAIRS = [
	[1, 2],
	[2, 4],
	[6, 8],
];
function Race() {
	return (
		<svg viewBox="0 0 640 132" aria-label="n 等于 1、2、3 时，n! 都比 2ⁿ 小">
			<title>n 等于 1、2、3 时，n! 都比 2ⁿ 小</title>
			{PAIRS.map(([f, p], i) => (
				<g key={p} transform={`translate(${i * 160} 0)`}>
					<rect
						y={96 - f * 11}
						width={40}
						height={f * 11}
						rx={5}
						fill="var(--color-text-primary)"
					/>
					<rect
						x={51.5}
						y={97.5 - p * 11}
						width={37}
						height={p * 11 - 3}
						rx={5}
						fill="none"
						stroke="var(--color-text-primary)"
						strokeWidth={3}
					/>
				</g>
			))}
			<g fontSize={20} fill="var(--color-text-primary)">
				{[1, 2, 3, 4].map((n, i) => (
					<text key={n} x={i * 160} y={126}>
						n = {n}
					</text>
				))}
				<text x={320} y={22}>
					n!
				</text>
				<text x={412} y={36}>
					2ⁿ
				</text>
				<text x={480} y={90} fontSize={40} data-big>
					?
				</text>
			</g>
		</svg>
	);
}
function Squares() {
	return (
		<svg viewBox="0 0 640 132" aria-label="边长 10 和边长 20 的两个正方形">
			<title>边长 10 和边长 20 的两个正方形</title>
			<g fill="none" stroke="var(--color-text-primary)" strokeWidth={2.5}>
				<rect x={2} y={65} width={64} height={64} rx={4} />
				<rect x={130} y={2} width={128} height={128} rx={4} />
			</g>
			<g fontSize={22} fill="var(--color-text-primary)">
				<text x={78} y={104}>
					10
				</text>
				<text x={270} y={74}>
					20
				</text>
			</g>
		</svg>
	);
}
function Curves() {
	return (
		<svg viewBox="0 0 640 132" aria-label="四条增长曲线，越往右差得越远">
			<title>四条增长曲线，越往右差得越远</title>
			<g
				fill="none"
				stroke="var(--color-text-primary)"
				strokeWidth={2.5}
				strokeLinecap="round"
			>
				<path d="M2 130H600" opacity={0.35} />
				<path d="M2 128C260 122 420 110 590 96" />
				<path d="M2 129C240 126 430 96 590 52" />
				<path d="M2 129C260 128 420 92 520 4" />
				<path d="M2 130C230 130 330 120 380 4" />
			</g>
		</svg>
	);
}

interface Question {
	/** 想在哪里换行，就在哪里分段。 */
	title: string[];
	options: string[];
	answer: number;
	why: string;
	figure: ReactNode;
}
const QUESTIONS: Question[] = [
	{
		title: ["n 从 1 开始增大，", "n! 第一次超过 2ⁿ 是在哪一步？"],
		options: ["n = 2", "n = 3", "n = 4", "始终不会超过"],
		answer: 2,
		why: "4! 是 24，2⁴ 是 16。",
		figure: <Race />,
	},
	{
		title: ["n 从 10 变成 20，", "n² 变成原来的几倍？"],
		options: ["2 倍", "4 倍", "10 倍", "100 倍"],
		answer: 1,
		why: "100 变成 400，是原来的 4 倍。",
		figure: <Squares />,
	},
	{
		title: ["n 很大时，", "哪一个增长最快？"],
		options: ["100n", "n log n", "n²", "2ⁿ"],
		answer: 3,
		why: "n 每加 1，2ⁿ 就翻一倍，最后会超过另外三个。",
		figure: <Curves />,
	},
];
const AT = [9, 11, 13];
/** 全对才出现的下一站。 */
const NEXT_AT = 16;

export default function Preview() {
	const walker = useRef<HTMLDivElement>(null);
	const title = useRef<HTMLHeadingElement>(null);
	const [now, setNow] = useState(0);
	const [picked, setPicked] = useState<(number | null)[]>([null, null, null]);
	/** 交了卷：对错一直标着，直到重做。 */
	const [submitted, setSubmitted] = useState(false);
	const [result, setResult] = useState(false);
	/** 角色走到下一站了：站名这时才出现。 */
	const [arrived, setArrived] = useState(false);
	const walk = (at: number) =>
		walker.current ? moveAlong(walker.current, at) : undefined;
	/** 又去了别的题：上一次还没走完的后半段作废。 */
	const trip = useRef(0);
	/** 换内容：手机上弧线排在文字下面，文字变高变矮、页面滚回顶上，弧线和角色都跟着走，不跳。 */
	const show = (change: () => void, jump = false) => {
		trip.current += 1;
		easeHeight(
			() => document.querySelector<HTMLElement>(".field-body"),
			() => flushSync(change),
		);
		title.current?.focus({ preventScroll: true });
		const glide = !jump && getMotionTier() !== "minimal";
		scrollTo({ top: 0, behavior: glide ? "smooth" : "instant" });
	};
	const go = (i: number, change?: () => void) => {
		show(() => {
			setNow(i);
			setResult(false);
			setArrived(false);
			change?.();
		});
		void walk(AT[i]);
	};
	const redo = (i: number) =>
		go(i, () => {
			setSubmitted(false);
			setPicked(picked.map((p, n) => (n === i ? null : p)));
		});
	const q = QUESTIONS[now];
	const last = now === QUESTIONS.length - 1;
	const left = picked.filter((p) => p === null).length;
	const right = QUESTIONS.filter((x, i) => picked[i] === x.answer).length;
	const wrong = QUESTIONS.findIndex((x, i) => picked[i] !== x.answer);
	const passed = right === QUESTIONS.length;
	const finish = async () => {
		// 换成结果会记一次；多出来的，就是人又去了别处。
		const mine = trip.current + 1;
		const settle = (jump = false) =>
			show(() => {
				setSubmitted(true);
				setResult(true);
			}, jump);
		if (!passed) {
			// 没全对：在原处换成结果，角色走到答错的那一题。
			settle();
			await walk(AT[wrong]);
			return;
		}
		// 只有全对才算学完一章，才配得上整页翻过去；看过结果再回来就不再翻。
		if (submitted) settle();
		else await wavePage({ swap: () => settle(true) });
		// 浪还没走完就去看别的题了：角色留在那一题。
		if (trip.current !== mine) return;
		// 浪过去了，角色才走向刚解锁的下一站；弧线从站名上经过，人到了名字才出现。
		await walk(NEXT_AT);
		if (trip.current === mine) setArrived(true);
	};
	const stateOf = (i: number) => {
		if (picked[i] === null) return { text: "没答" };
		if (!submitted) return { text: "答了", state: "done" };
		return picked[i] === QUESTIONS[i].answer
			? { text: "答对了", state: "done" }
			: { text: "答错了", state: "wrong" };
	};
	const optionState = (i: number) => {
		if (!submitted) return undefined;
		if (i === q.answer) return "right";
		return i === picked[now] ? "wrong" : undefined;
	};
	return (
		<main
			className="field"
			data-full
			data-mood={submitted && passed ? "gold" : undefined}
		>
			{result ? (
				<Reveal key="result" className="field-body">
					<h1 ref={title} tabIndex={-1} className="field-title">
						{passed ? "3 题全对" : `答对 ${right} 题`}
					</h1>
					<p className="field-lead">
						{passed
							? "第一章学完了，第二章已经解锁。"
							: `第 ${wrong + 1} 题答错了：${QUESTIONS[wrong].why}`}
					</p>
					<div className="actions">
						<Button
							size="lg"
							variant="dark"
							onClick={passed ? undefined : () => redo(wrong)}
						>
							{passed ? "学第二章" : `重做第 ${wrong + 1} 题`}
						</Button>
						<Button size="lg" variant="ghost" onClick={() => go(0)}>
							看每一题
						</Button>
					</div>
				</Reveal>
			) : (
				<Reveal key={now} className="field-body">
					<p>
						第 {now + 1} 题，共 {QUESTIONS.length} 题
					</p>
					<h1 ref={title} tabIndex={-1} className="quiz-title">
						{q.title.map((part) => (
							<span key={part} className="phrase">
								{part}
							</span>
						))}
					</h1>
					<div className="quiz-figure">{q.figure}</div>
					<fieldset
						className="quiz-options"
						aria-label="选一个答案"
						disabled={submitted}
					>
						{q.options.map((text, i) => (
							<label
								key={text}
								className="quiz-option"
								data-state={optionState(i)}
							>
								<input
									type="radio"
									name={`q${now}`}
									checked={picked[now] === i}
									onChange={() =>
										setPicked(picked.map((p, n) => (n === now ? i : p)))
									}
								/>
								{text}
							</label>
						))}
					</fieldset>
					<div className="actions">
						<Button
							size="lg"
							variant="dark"
							disabled={!submitted && (last ? left > 0 : picked[now] === null)}
							onClick={() => (last ? finish() : go(now + 1))}
						>
							{last ? (submitted ? "看结果" : "交卷") : "下一题"}
						</Button>
						{submitted ? (
							<p>
								{stateOf(now).text}。{q.why}
							</p>
						) : last && left > 0 ? (
							<p>还有 {left} 题没答</p>
						) : null}
					</div>
				</Reveal>
			)}
			<ol className="field-path" aria-label="题目">
				{QUESTIONS.map((x, i) => (
					<li key={x.title[0]} data-at={AT[i]}>
						<button
							type="button"
							className="field-stop"
							data-state={stateOf(i).state}
							aria-current={!result && now === i ? "step" : undefined}
							aria-label={`第 ${i + 1} 题，${stateOf(i).text}`}
							onClick={() => go(i)}
						>
							{i + 1}
						</button>
					</li>
				))}
				{result && passed ? (
					<li
						data-at={NEXT_AT}
						data-arriving={!arrived || undefined}
						aria-current={arrived ? "step" : undefined}
					>
						<b>第二章</b>
						<small>刚解锁</small>
					</li>
				) : null}
			</ol>
			<div ref={walker} className="field-walker" data-at="9">
				<Mascot
					size="perch"
					look="left"
					mode={submitted && passed ? "happy" : "follow"}
					still
				/>
			</div>
		</main>
	);
}
