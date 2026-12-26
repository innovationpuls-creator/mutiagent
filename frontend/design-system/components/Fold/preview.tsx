// @card group="内容" height=423 subtitle="布局一步到位，下面的内容滑开让位"
import { Fold, FoldArrow, installFold } from "onetree";
import { useEffect, useRef, useState } from "react";

const CHAPTERS = [
	{ id: "1", title: "第 1 章　函数", parts: ["映射与函数", "初等函数"] },
	{
		id: "2",
		title: "第 2 章　极限与连续",
		parts: ["数列的极限", "函数的极限", "连续性"],
	},
];

function Chapter({
	title,
	parts,
	first,
}: {
	title: string;
	parts: string[];
	first: boolean;
}) {
	const [open, setOpen] = useState(first);
	const button = useRef<HTMLButtonElement>(null);
	return (
		<div className="fold-item">
			<button
				ref={button}
				type="button"
				className="fold-head"
				aria-expanded={open}
				onClick={() => setOpen(!open)}
			>
				<span>{title}</span>
				<FoldArrow open={open} size={18} />
			</button>
			<Fold open={open} triggerRef={button}>
				<ul className="fold-body">
					{parts.map((part) => (
						<li key={part}>{part}</li>
					))}
				</ul>
			</Fold>
		</div>
	);
}

export default function Preview() {
	useEffect(() => installFold(), []);
	return (
		<div className="pv fold-list">
			{CHAPTERS.map((c, i) => (
				<Chapter key={c.id} title={c.title} parts={c.parts} first={i === 1} />
			))}
			<details className="fold-item">
				<summary className="fold-head">原生 details 也走同一套动效</summary>
				<p className="fold-body">页面上调用一次 installFold() 就生效。</p>
			</details>
		</div>
	);
}
