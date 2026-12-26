// @card group="动效" page height=800 subtitle="从生成到学完一章：每个动作都从上一个动作停下的地方开始"
import {
	Button,
	deliver,
	getMotionTier,
	Mascot,
	moveAlong,
	nudge,
	originProps,
	PageStage,
	play,
	SlideToSubmit,
	Surface,
	sendTo,
	takeBack,
	wavePage,
	writeText,
} from "onetree";
import {
	type ReactNode,
	type RefObject,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { flushSync } from "react-dom";

/** 减少动效时直接到位，不替人滑动页面。 */
const glide = () => (getMotionTier() === "minimal" ? "instant" : "smooth");

/** asking：已经请 AI 换来源，光还在飞，它还没接到。 */
type Media = "seed" | "asking" | "growing" | "ready" | "failed";
interface Unit {
	title: string;
	text: string;
	video: string;
	written: boolean;
	media: Media;
}
const fresh = (): Unit[] => [
	{
		title: "数列的极限",
		text: "数列越往后，越靠近一个固定的数，这个数就是它的极限。先看几个例子，再学怎样写出严格的说法。",
		video: "三分钟看懂极限",
		written: false,
		media: "seed",
	},
	{
		title: "函数的极限",
		text: "自变量靠近某一点时，函数值靠近哪个数？左右两边都靠近同一个数，极限才存在。",
		video: "从左边和右边靠近",
		written: false,
		media: "seed",
	},
	{
		title: "连续性",
		text: "极限值正好等于函数值，函数在这一点就连续。图上看，就是笔不用离开纸面。",
		video: "哪些函数会断开",
		written: false,
		media: "seed",
	},
];
const ANSWERS = [
	"函数在这一点有定义就行",
	"极限存在，并且等于函数值",
	"左右极限都存在就行",
];
const RIGHT = 1;
const FAILS_AT = 1;
const QUIZ = "journey-quiz";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const centre = (el: Element | null | undefined) => {
	const r = el?.getBoundingClientRect();
	return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
};

/** 内容第一次出现时播一次：正文写出来，消息长出来。 */
function Enter({
	as: Tag,
	how,
	className,
	children,
}: {
	as: "p" | "div";
	how: (el: HTMLElement) => unknown;
	className?: string;
	children: ReactNode;
}) {
	const el = useRef<HTMLElement>(null);
	const run = useRef(how);
	useLayoutEffect(() => {
		if (el.current) void run.current(el.current);
	}, []);
	return (
		<Tag ref={el as RefObject<never>} className={className}>
			{children}
		</Tag>
	);
}

/** 视频的位置：从虚线框长成卡片，是同一个元素，不删掉再放一张新的。 */
function Video({ unit, onRetry }: { unit: Unit; onRetry: () => void }) {
	return (
		<div
			className="journey-media ot-plot"
			data-state={unit.media}
			tabIndex={-1}
		>
			<p className="pv-note ot-plot-wait">
				{unit.media === "seed" ? "视频还没找" : "正在找视频"}
			</p>
			{unit.media === "failed" ? (
				<div className="journey-card">
					<p>没找到合适的视频</p>
					<Button size="sm" variant="secondary" onClick={onRetry}>
						换个来源
					</Button>
				</div>
			) : unit.media === "ready" ? (
				<div className="journey-card">
					<span className="journey-play" aria-hidden="true" />
					<p>{unit.video}</p>
				</div>
			) : null}
		</div>
	);
}

function Section({
	unit,
	index,
	write,
	onRetry,
}: {
	unit: Unit;
	index: number;
	write: (el: HTMLElement) => unknown;
	onRetry: () => void;
}) {
	return (
		<section className="journey-section" data-section={index}>
			<div>
				<h2 className="h5">{unit.title}</h2>
				<div className="journey-text">
					<p
						className="ot-seed"
						data-written={unit.written || undefined}
						aria-hidden="true"
					/>
					{unit.written ? (
						<Enter as="p" how={write}>
							{unit.text}
						</Enter>
					) : null}
				</div>
			</div>
			<Video unit={unit} onRetry={onRetry} />
		</section>
	);
}

type Phase = "idle" | "running" | "paused" | "ready";
const LABEL: Record<Phase, string> = {
	idle: "生成本章内容",
	running: "暂停生成",
	paused: "继续生成",
	ready: "已生成",
};

/** 一次生成：交给 AI、逐节写、局部失败、暂停和继续、送出结果。 */
function useGenerate(
	page: RefObject<HTMLElement>,
	ai: RefObject<HTMLDivElement>,
) {
	const [units, setUnits] = useState(fresh);
	const [phase, setPhase] = useState<Phase>("idle");
	const [look, setLook] = useState<{ x: number; y: number } | null>(null);
	/** 说给读屏软件听的进展。 */
	const [said, setSaid] = useState("");
	const live = useRef(units);
	live.current = units;
	/** 这一轮生成；暂停就撤回它，飞着的请求掉头，写着的那句写完。 */
	const run = useRef(new AbortController());
	/** 每节的视频各找各的：继续、暂停都不会弄丢正在重试的那一个。 */
	const searches = useRef(units.map(() => 0));
	const failedOnce = useRef(false);
	const sectionOf = (i: number) =>
		page.current?.querySelector<HTMLElement>(`[data-section="${i}"]`);
	const patch = (i: number, next: Partial<Unit>) => {
		live.current = live.current.map((u, n) =>
			n === i ? { ...u, ...next } : u,
		);
		setUnits(live.current);
	};
	const watch = (i: number, part = "") => {
		const el = sectionOf(i);
		setLook(centre(part ? el?.querySelector(part) : el));
	};
	const video = async (i: number, fails = false) => {
		searches.current[i] += 1;
		const mine = searches.current[i];
		patch(i, { media: "growing" });
		await wait(800);
		if (searches.current[i] !== mine) return false;
		patch(i, { media: fails ? "failed" : "ready" });
		if (fails) setSaid(`第 ${i + 1} 节没找到合适的视频，可以换个来源。`);
		return !fails;
	};
	const start = async () => {
		run.current = new AbortController();
		const { signal } = run.current;
		const todo = live.current.findIndex(
			(u) => !u.written || u.media === "seed",
		);
		setPhase("running");
		if (!ai.current) return;
		const caught = await sendTo(ai.current, {
			stage: page.current ?? undefined,
			signal,
		});
		if (!caught || signal.aborted) return;
		// 接住了就转头去看要写的那一节，再动笔。
		watch(Math.max(0, todo));
		await wait(260);
		for (const i of live.current.keys()) {
			if (signal.aborted) return;
			const { written, media } = live.current[i];
			if (written && media !== "seed") continue;
			sectionOf(i)?.scrollIntoView({ block: "nearest", behavior: glide() });
			watch(i);
			if (!written) {
				setSaid(`正在写第 ${i + 1} 节。`);
				patch(i, { written: true });
				await wait(1150);
			}
			if (signal.aborted) return;
			if (live.current[i].media === "seed") {
				watch(i, ".journey-media");
				const fails = i === FAILS_AT && !failedOnce.current;
				if (fails) failedOnce.current = true;
				await video(i, fails);
			}
		}
		// 有一节还在换来源：等它有了结果才算写完。
		while (live.current.some(waiting)) await wait(80);
		if (signal.aborted) return;
		await wait(320);
		if (signal.aborted) return;
		setSaid("三节都写好了。");
		setPhase("ready");
	};
	const waiting = (u: Unit) => u.media === "growing" || u.media === "asking";
	const pause = () => {
		run.current.abort();
		setPhase("paused");
		setSaid("已暂停，写好的留着。");
		// 写完的留着，正在长的退回占位。
		live.current.forEach((u, i) => {
			if (!waiting(u)) return;
			searches.current[i] += 1;
			patch(i, { media: "seed" });
		});
	};
	const retry = async (i: number) => {
		const box = sectionOf(i)?.querySelector<HTMLElement>(".journey-media");
		// 按钮会跟着卡片的内容换掉：焦点留在这张卡上。
		box?.focus({ preventScroll: true });
		const button = centre(box);
		// 原来的卡片先淡掉，AI 接到了再从头长。
		patch(i, { media: "asking" });
		await Promise.all([
			ai.current && sendTo(ai.current, { from: button ?? undefined }),
			wait(180),
		]);
		// 飞过去的这会儿按了暂停：不再找。
		if (live.current[i].media !== "asking") return;
		watch(i, ".journey-media");
		const found = await video(i);
		if (found) setSaid(`第 ${i + 1} 节的视频找到了。`);
		if (found && ai.current) nudge(ai.current);
	};
	const write = (el: HTMLElement) =>
		writeText(el, { signal: run.current.signal });
	return { units, phase, look, setLook, said, start, pause, retry, write };
}

const MESSAGE = {
	none: "读完做一次测验，通过后解锁第 4 章。",
	failed: "有一个视频没找到，可以在那一节换个来源。",
	growing: "正在给那一节换一个视频。",
};

function Message({
	ai,
	stage,
	left,
	onQuiz,
	onHide,
}: {
	ai: RefObject<HTMLDivElement>;
	stage: RefObject<HTMLElement>;
	left: "none" | "failed" | "growing";
	onQuiz: () => void;
	onHide: () => void;
}) {
	const first = useRef(left);
	const hide = async (button: HTMLElement) => {
		const box = button.closest<HTMLElement>(".journey-message");
		if (box && ai.current) await takeBack(box, ai.current);
		onHide();
	};
	return (
		<Enter
			as="div"
			className="journey-message"
			how={(el) =>
				ai.current && deliver(el, ai.current, stage.current ?? undefined)
			}
		>
			<p className="h5">三节都写好了</p>
			<Enter
				key={left}
				as="p"
				className="journey-status"
				how={(el) =>
					left !== first.current &&
					ai.current &&
					play(el, "reveal", { from: ai.current })
				}
			>
				{MESSAGE[left]}
			</Enter>
			<div className="pv-row">
				<Button {...originProps(QUIZ)} onClick={onQuiz}>
					章节测验
				</Button>
				<Button variant="ghost" onClick={(e) => hide(e.currentTarget)}>
					收起
				</Button>
			</div>
		</Enter>
	);
}

/** AI 看着哪里：没开始时看按钮，写的时候看那一节，写好了看自己送出的消息或没找到的那个视频。 */
function useAttention(
	{ phase, look, setLook, units }: ReturnType<typeof useGenerate>,
	head: RefObject<HTMLElement>,
) {
	const failed = units.findIndex((u) => u.media === "failed");
	useEffect(() => {
		if (phase === "running") return;
		const target =
			phase === "ready"
				? failed < 0
					? ".journey-message"
					: `[data-section="${failed}"] .journey-media`
				: null;
		setLook(centre(target ? document.querySelector(target) : head.current));
	}, [phase, failed, setLook, head]);
	return look;
}

function Chapter({ onPass }: { onPass: (from: Element) => void }) {
	const page = useRef<HTMLElement>(null);
	const ai = useRef<HTMLDivElement>(null);
	const head = useRef<HTMLDivElement>(null);
	const work = useGenerate(page, ai);
	const { units, phase, said, start, pause, retry, write } = work;
	const look = useAttention(work, head);
	const [hidden, setHidden] = useState(false);
	const [quiz, setQuiz] = useState(false);
	const [answer, setAnswer] = useState(-1);
	const [grading, setGrading] = useState<"no" | "busy" | "passed">("no");
	const [failures, setFailures] = useState(0);
	/** 滑块走回起点、摇过以后，才写出原因。 */
	const [why, setWhy] = useState(false);
	const left = units.some((u) => u.media === "growing" || u.media === "asking")
		? "growing"
		: units.some((u) => u.media === "failed")
			? "failed"
			: "none";
	const submit = async () => {
		setGrading("busy");
		setWhy(false);
		await wait(1300);
		if (answer !== RIGHT) {
			setGrading("no");
			setFailures((n) => n + 1);
			await wait(560);
			setWhy(true);
			return;
		}
		setGrading("passed");
		// 分数看清了再翻页。
		await wait(950);
		const thumb = document.querySelector(".slide-submit-thumb");
		if (thumb) onPass(thumb);
	};
	const locked = grading !== "no";
	const openQuiz = () => {
		setAnswer(-1);
		setFailures(0);
		setWhy(false);
		setQuiz(true);
	};
	return (
		<>
			<p className="sr-only" role="status">
				{said}
			</p>
			<PageStage routeKey="chapter">
				<main ref={page} className="journey">
					<header className="journey-head">
						<div>
							<p className="pv-note">高等数学</p>
							<h1 tabIndex={-1} className="h2">
								第 3 章　极限与连续
							</h1>
						</div>
						<div ref={head}>
							<Button
								variant={phase === "ready" ? "secondary" : "primary"}
								aria-disabled={phase === "ready" || undefined}
								onClick={
									phase === "ready"
										? undefined
										: phase === "running"
											? pause
											: start
								}
							>
								{LABEL[phase]}
							</Button>
						</div>
					</header>
					{units.map((unit, i) => (
						<Section
							key={unit.title}
							unit={unit}
							index={i}
							write={write}
							onRetry={() => retry(i)}
						/>
					))}
					{phase === "ready" && hidden ? (
						// 消息收起以后，测验放到这一章末尾：读完三节，下一步就在眼前。
						<Enter
							as="div"
							className="journey-next"
							how={(el) =>
								play(el, "reveal", { from: ai.current ?? undefined })
							}
						>
							<Button {...originProps(QUIZ)} onClick={openQuiz}>
								章节测验
							</Button>
						</Enter>
					) : null}
				</main>
			</PageStage>
			<aside className="journey-ai">
				{phase === "ready" && !hidden ? (
					<Message
						ai={ai}
						stage={page}
						left={left}
						onQuiz={openQuiz}
						onHide={() => {
							flushSync(() => setHidden(true));
							const next =
								page.current?.querySelector<HTMLElement>(".journey-next");
							next?.querySelector("button")?.focus({ preventScroll: true });
							next?.scrollIntoView({ block: "nearest", behavior: glide() });
						}}
					/>
				) : null}
				<div ref={ai}>
					<Mascot
						size="perch"
						still
						lookAt={look}
						mode={phase === "ready" && left === "none" ? "happy" : "follow"}
					/>
				</div>
			</aside>
			<Surface
				open={quiz}
				origin={QUIZ}
				title="章节测验"
				onClose={() => setQuiz(false)}
				busy={locked}
				footer={
					<SlideToSubmit
						label="提交测验"
						origin="journey-submit"
						onSubmit={submit}
						busy={grading === "busy"}
						busyText="正在批改"
						done={grading === "passed"}
						doneText="100 分，第 3 章学完了"
						disabled={answer < 0}
						disabledText="先选一个答案"
						failureKey={failures}
					/>
				}
			>
				<fieldset className="choice-list" disabled={locked}>
					<legend>函数在一点连续，需要满足什么？</legend>
					{ANSWERS.map((text, i) => (
						<label key={text} className="choice">
							<input
								type="radio"
								name="answer"
								checked={answer === i}
								onChange={() => setAnswer(i)}
							/>
							{text}
						</label>
					))}
				</fieldset>
				<p role="status" className="journey-why">
					{why ? (
						<span className="ot-reveal">
							这题答错了。想想极限值和函数值的关系，改好后再提交。
						</span>
					) : null}
				</p>
			</Surface>
		</>
	);
}

const STOPS = [
	{ at: 5, name: "第 2 章　函数", note: "学完了" },
	{ at: 9, name: "第 3 章　极限与连续", note: "测验 100 分" },
	{ at: 13, name: "第 4 章　导数与微分", note: "刚解锁" },
	{ at: 16, name: "第 5 章　微分中值定理" },
];

function Done({ onAgain }: { onAgain: () => void }) {
	const walker = useRef<HTMLDivElement>(null);
	const say = useRef<HTMLParagraphElement>(null);
	/** 站名给角色让位的那一站；走在路上时哪一站都不是。 */
	const [now, setNow] = useState<number | null>(9);
	const [spoken, setSpoken] = useState(false);
	useEffect(() => {
		let live = true;
		const run = async () => {
			// 浪过去以后，角色才从学完的这一站走到刚解锁的下一站。
			await wait(1350);
			if (!live || !walker.current) return;
			let near = false;
			const arrived = moveAlong(walker.current, 13, {
				// 快到了，站名先让开，不等角色压上去。
				onNear: () => {
					near = true;
					if (live) setNow(13);
				},
			});
			await wait(160);
			if (live && !near) setNow(null);
			await arrived;
			if (live) setSpoken(true);
		};
		void run();
		return () => {
			live = false;
		};
	}, []);
	useLayoutEffect(() => {
		if (spoken && say.current && walker.current)
			void deliver(say.current, walker.current);
	}, [spoken]);
	return (
		<main className="field" data-full data-mood="gold">
			<div className="field-body">
				<h1 tabIndex={-1} className="field-title">
					第 3 章学完了
				</h1>
				<p className="field-lead">测验 100 分。第 4 章会用到这一章的极限。</p>
				<div className="actions">
					<Button size="lg" variant="dark" onClick={onAgain}>
						从头再看一遍
					</Button>
				</div>
			</div>
			<ol className="field-path" aria-label="这门课的进度">
				{STOPS.map((s) => (
					<li
						key={s.at}
						data-at={s.at}
						data-state={s.at <= 9 ? "done" : undefined}
						aria-current={s.at === now ? "step" : undefined}
					>
						<b>
							{s.name.split("　").map((part) => (
								<span key={part} className="phrase">
									{part}&ensp;
								</span>
							))}
						</b>
						{s.note ? <small>{s.note}</small> : null}
					</li>
				))}
			</ol>
			<div ref={walker} className="field-walker" data-at="9">
				<Mascot size="perch" look="left" mode="happy" still />
				{spoken ? (
					<p ref={say} className="journey-say" role="status">
						下一章在这里
					</p>
				) : null}
			</div>
		</main>
	);
}

export default function Preview() {
	const [page, setPage] = useState<"chapter" | "done">("chapter");
	const turn = (from?: Element) =>
		wavePage({
			from,
			swap: () => {
				flushSync(() => setPage("done"));
				scrollTo({ top: 0, behavior: "instant" });
				document
					.querySelector<HTMLElement>(".field-title")
					?.focus({ preventScroll: true });
			},
		});
	// 回到开头没有新的后果：旧页淡掉就好，浪留给学完的那一刻。
	const again = () => {
		const back = () => {
			flushSync(() => setPage("chapter"));
			document.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
		};
		if (getMotionTier() === "full" && "startViewTransition" in document)
			document.startViewTransition(back);
		else back();
	};
	return page === "chapter" ? (
		<Chapter onPass={turn} />
	) : (
		<Done onAgain={again} />
	);
}
