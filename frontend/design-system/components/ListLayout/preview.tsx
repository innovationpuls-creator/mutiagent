// @card group="版式" page height=620 subtitle="列表页：导航、深墨块、列表、进度条、操作结果"
import { Button, flipList, StatusBadge } from "onetree";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";

const COURSES = [
	{
		id: "math",
		name: "高等数学",
		note: "第 3 章，极限与连续",
		state: "learning",
	},
	{ id: "phys", name: "大学物理", note: "第 1 章，质点运动", state: "todo" },
	{ id: "code", name: "程序设计", note: "12 章都学完了", state: "done" },
] as const;
const STATE = {
	learning: { tone: "accent", text: "正在学" },
	todo: { tone: "neutral", text: "没开始" },
	done: { tone: "success", text: "学完了" },
} as const;

export default function Preview() {
	const list = useRef<HTMLDivElement>(null);
	const undo = useRef<HTMLButtonElement>(null);
	/** 移除过的课。只有最近一门留着提示，撤销它以后，前一门的提示再回来。 */
	const [removed, setRemoved] = useState<string[]>([]);
	const last = removed.at(-1);
	const change = (id: string | null) => {
		if (!list.current) return;
		const back = last;
		flipList(list.current, () =>
			flushSync(() =>
				setRemoved((all) => (id ? [...all, id] : all.slice(0, -1))),
			),
		);
		// 被点的按钮跟着那一行消失了：焦点交给“撤销”，撤销后交还给那一行。
		const target = id
			? undo.current
			: list.current.querySelector<HTMLElement>(`[data-id="${back}"] button`);
		target?.focus({ preventScroll: true });
	};
	const gone = COURSES.find((c) => c.id === last);
	return (
		<>
			<nav className="site-nav" aria-label="主导航">
				<span className="site-brand">one-tree</span>
				<a href="#home">首页</a>
				<a href="#path" aria-current="page">
					路径
				</a>
				<a href="#practice">测验</a>
				<a href="#progress">进度</a>
			</nav>
			<main className="page">
				<section className="brand-ink" data-hero>
					<h1 className="h2">第 3 章　极限与连续</h1>
					<p>还剩两节和一次测验，大约 40 分钟。</p>
					<Button>继续学习</Button>
				</section>
				<section>
					<header className="section-head">
						<h2>我的课程</h2>
						<p className="body-sm">共 {COURSES.length - removed.length} 门</p>
					</header>
					<div ref={list} className="list">
						{COURSES.filter(
							(c) => c.id === last || !removed.includes(c.id),
						).map((c) =>
							c.id === last ? (
								// 提示就在那一行原来的位置，撤销也在那里。
								<p key={`gone-${c.id}`} className="notice">
									已移除“{c.name}”。
									<Button
										ref={undo}
										variant="ghost"
										size="sm"
										onClick={() => change(null)}
									>
										撤销
									</Button>
								</p>
							) : (
								<div key={c.id} data-id={c.id} className="list-row">
									<div>
										<p>{c.name}</p>
										<p className="pv-note">{c.note}</p>
									</div>
									<StatusBadge tone={STATE[c.state].tone}>
										{STATE[c.state].text}
									</StatusBadge>
									<Button
										variant="ghost"
										size="sm"
										aria-label={`移除${c.name}`}
										onClick={() => change(c.id)}
									>
										移除
									</Button>
								</div>
							),
						)}
					</div>
					<p className="sr-only" role="status">
						{gone ? `已移除“${gone.name}”，可以撤销。` : ""}
					</p>
				</section>
				<section>
					<header className="section-head">
						<h2>这学期的进度</h2>
						<p className="body-sm">15 / 32 章</p>
					</header>
					<div
						className="progress-bar"
						role="progressbar"
						aria-label="这学期的进度"
						aria-valuenow={47}
						aria-valuemin={0}
						aria-valuemax={100}
					>
						<i
							className="motion-fill"
							style={{ "--fill": 0.47 } as React.CSSProperties}
						/>
					</div>
				</section>
			</main>
		</>
	);
}
