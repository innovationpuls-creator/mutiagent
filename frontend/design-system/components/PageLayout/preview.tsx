// @card group="版式" page height=1632 subtitle="首页：背景上的弧线就是进度，AI 角色站在现在这一步"
import { Lock } from "lucide-react";
import {
	Button,
	CoverArt,
	courseMarkOf,
	coverSeed,
	Mascot,
	moveAlong,
} from "onetree";
import { useEffect, useRef, useState } from "react";

const STOPS = [
	{ at: 6, name: "第一章内容", note: "2 节都学完了", state: "done" },
	{ at: 9, name: "第一章测验", note: "3 题，约 10 分钟", state: "now" },
	{ at: 12, name: "第二章 分析真实代码", note: "测验通过后解锁" },
	{ at: 14, name: "第二章测验" },
	{ at: 16, name: "第三章 递归与分治" },
];
const COURSES = [
	{
		id: "year_1_course_2",
		tone: "coral",
		name: "数学基础与复杂度分析",
		note: "正在学第一章，共 4 周",
		action: "继续",
	},
	{
		id: "year_1_course_1",
		tone: "sage",
		name: "数据结构接口：栈、队列与集合",
		note: "学完了，测验 92 分",
		action: "回看",
	},
	{
		id: "year_1_course_3",
		tone: "mist",
		name: "基于数组的结构",
		note: "学完上一门后解锁",
	},
] as const;

export default function Preview() {
	const walker = useRef<HTMLDivElement>(null);
	const [happy, setHappy] = useState(false);
	useEffect(() => {
		// 打开页面时，从刚学完的那一站走到现在这一站，只走一次。
		if (walker.current) void moveAlong(walker.current, 9);
	}, []);
	const { icon: Book } = courseMarkOf("");
	return (
		<>
			<nav className="site-nav" data-over aria-label="主导航">
				<span className="site-brand">one-tree</span>
				<a href="#home" aria-current="page">
					首页
				</a>
				<a href="#path">路径</a>
				<a href="#practice">测验</a>
				<a href="#progress">进度</a>
			</nav>
			<main>
				<section className="field" data-fade>
					<div className="field-body">
						<h1 className="field-title">做第一章测验</h1>
						<p className="field-lead">
							共 3 题，超过 70 分通过，通过后解锁第二章。
						</p>
						<div className="actions">
							<Button
								size="lg"
								variant="dark"
								onPointerEnter={() => setHappy(true)}
								onPointerLeave={() => setHappy(false)}
							>
								开始测验
							</Button>
							<Button size="lg" variant="ghost">
								回看第一章
							</Button>
						</div>
					</div>
					<ol className="field-path" aria-label="这门课的进度">
						{STOPS.map((s) => (
							<li
								key={s.at}
								data-at={s.at}
								data-state={s.state}
								aria-current={s.state === "now" ? "step" : undefined}
							>
								<b>
									{s.name.split(" ").map((part) => (
										<span key={part} className="phrase">
											{part}&ensp;
										</span>
									))}
								</b>
								{s.note ? <small>{s.note}</small> : null}
							</li>
						))}
					</ol>
					<div ref={walker} className="field-walker" data-at="6">
						<Mascot
							size="perch"
							look="left"
							mode={happy ? "happy" : "follow"}
							still
						/>
					</div>
				</section>
				<section className="page">
					<h2 className="stage-head">这学期的课</h2>
					<div className="list">
						{COURSES.map((c) => (
							<article key={c.id} className="course-row">
								<CoverArt tone={c.tone} seed={coverSeed(c.id)} size="banner">
									{c.tone === "mist" ? <Lock /> : <Book />}
								</CoverArt>
								<h3>{c.name}</h3>
								<p>{c.note}</p>
								{"action" in c ? (
									<Button
										variant="secondary"
										aria-label={`${c.action}${c.name}`}
									>
										{c.action}
									</Button>
								) : null}
							</article>
						))}
					</div>
				</section>
			</main>
		</>
	);
}
