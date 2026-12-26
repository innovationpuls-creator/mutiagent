// @card group="动效" page height=920 subtitle="九个动词，点播放看效果"
import { Button, Mascot, play, VERBS } from "onetree";
import { type ReactNode, useRef, useState } from "react";

type Verb = keyof typeof VERBS;

const LABEL: Record<Verb, string> = {
	press: "按下",
	travel: "移动",
	gaze: "注视",
	shake: "轻摇",
	reveal: "显现",
	grow: "生长",
	rise: "升起",
	arrive: "送达",
	turn: "翻页",
};

/** 中文和字母之间空一格。 */
const spaced = (text: string) => (/^[A-Z]/.test(text) ? ` ${text}` : text);

function Row({
	verb,
	demo,
	onPlay,
}: {
	verb: Verb;
	demo: ReactNode;
	onPlay: () => void;
}) {
	const { level, usedFor, notFor } = VERBS[verb];
	return (
		<li className="verb-row">
			<div>
				<p className="h5">
					{LABEL[verb]} <code className="code">{verb}</code>
				</p>
				<p className="pv-note">幅度 {level}</p>
			</div>
			<div className="verb-text">
				<p>用于{spaced(usedFor)}</p>
				<p className="pv-note">不用于{spaced(notFor)}</p>
			</div>
			<div className="verb-demo">{demo}</div>
			<Button
				size="sm"
				variant="secondary"
				aria-label={`播放${LABEL[verb]}`}
				onClick={onPlay}
			>
				播放
			</Button>
		</li>
	);
}

function BlockRow({ verb }: { verb: Verb }) {
	const el = useRef<HTMLDivElement>(null);
	return (
		<Row
			verb={verb}
			demo={<div ref={el} className="verb-block" data-verb={verb} />}
			onPlay={() => el.current && play(el.current, verb)}
		/>
	);
}

function TravelRow() {
	const el = useRef<HTMLDivElement>(null);
	const [right, setRight] = useState(false);
	const move = () => {
		const pill = el.current;
		if (!pill) return;
		const from = pill.getBoundingClientRect();
		pill.dataset.right = String(!right);
		setRight(!right);
		void play(pill, "travel", { from });
	};
	return (
		<Row
			verb="travel"
			demo={
				<div className="verb-track">
					<div ref={el} className="verb-pill" data-right={right} />
				</div>
			}
			onPlay={move}
		/>
	);
}

function GazeRow() {
	const box = useRef<HTMLDivElement>(null);
	const [side, setSide] = useState(0);
	const [point, setPoint] = useState<{ x: number; y: number } | null>(null);
	const look = () => {
		const r = box.current?.getBoundingClientRect();
		if (!r) return;
		const next = side === 1 ? -1 : 1;
		setSide(next);
		setPoint({ x: r.left + r.width / 2 + next * 400, y: r.top + r.height / 2 });
	};
	return (
		<Row
			verb="gaze"
			demo={
				<div ref={box} className="verb-mascot">
					<Mascot size="md" still lookAt={point ?? { x: 0, y: 0 }} />
				</div>
			}
			onPlay={look}
		/>
	);
}

function ArriveRow() {
	const el = useRef<HTMLDivElement>(null);
	const source = useRef<HTMLDivElement>(null);
	return (
		<Row
			verb="arrive"
			demo={
				<>
					<div ref={source} className="verb-mascot verb-source">
						<Mascot size="md" look="right" still />
					</div>
					<div ref={el} className="verb-block" />
				</>
			}
			onPlay={() =>
				el.current &&
				play(el.current, "arrive", { from: source.current ?? undefined })
			}
		/>
	);
}

export default function Preview() {
	return (
		<ul className="pv verb-list">
			<BlockRow verb="press" />
			<TravelRow />
			<GazeRow />
			<BlockRow verb="shake" />
			<BlockRow verb="reveal" />
			<BlockRow verb="grow" />
			<BlockRow verb="rise" />
			<ArriveRow />
			<BlockRow verb="turn" />
		</ul>
	);
}
