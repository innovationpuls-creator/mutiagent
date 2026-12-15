import { stagger, type useAnimate } from "framer-motion";
import { useEffect } from "react";
import { motionTokens, storyMotion } from "../../styles/motion-tokens";
import { BRANCHES, SUBS } from "./sandtableLayout";

type Animate = ReturnType<typeof useAnimate>[1];
type Run = (...args: Parameters<Animate>) => void;

interface Timeline {
	run: Run;
	wait: (ms: number) => Promise<void>;
	setStageIndex: (index: number) => void;
}

const SHOWN = { opacity: 1, filter: "blur(0px)", scale: 1 };

/** 终端一行：行本身淡入，字符按间隔逐个出现。 */
function typeLine({ run }: Timeline, id: string, gap = 0.018) {
	run(`#${id}`, { opacity: 1 }, storyMotion.type);
	run(
		`.term-char-${id}`,
		{ opacity: 1 },
		{ ...storyMotion.type, delay: stagger(gap) },
	);
}

/** 减少动效或设备吃力时：直接摆出终态。 */
function showFinal(run: Run) {
	run(".node-el", SHOWN, storyMotion.snap);
	run(".task-item", { opacity: 1, x: 0 }, storyMotion.snap);
	run(".check-icon", { opacity: 1, scale: 1 }, storyMotion.snap);
	run(".sandtable-line", { pathLength: 1 }, storyMotion.snap);
	for (const s of SUBS) {
		run(
			`#${s.id}`,
			{ x: s.dx, y: s.dy, scale: 1, opacity: 1 },
			storyMotion.snap,
		);
	}
	run(".sub-line-path", { opacity: 0.4 }, storyMotion.snap);
	run("#tree-trunk", { pathLength: 1 }, storyMotion.snap);
	run(".tree-branch", { pathLength: 1 }, storyMotion.snap);
	for (const b of BRANCHES) {
		run(
			`#${b.id}`,
			{ x: b.dx, y: b.dy, scale: 1, opacity: 1 },
			storyMotion.snap,
		);
	}
	run(".term-line", { opacity: 1 }, storyMotion.snap);
	run(".term-char", { opacity: 1 }, storyMotion.snap);
	run(".terminal-cursor", { opacity: 1 }, storyMotion.snap);
}

function reset(run: Run) {
	run(
		".node-el",
		{ opacity: 0, filter: "blur(10px)", scale: 0.88 },
		storyMotion.snap,
	);
	run(".task-item", { opacity: 0, x: -10 }, storyMotion.snap);
	run(".check-icon", { opacity: 0, scale: 0 }, storyMotion.snap);
	run(".sandtable-line", { pathLength: 0 }, storyMotion.snap);
	run(".sub-dot", { opacity: 0, scale: 0, x: 0, y: 0 }, storyMotion.snap);
	run(".sub-line-path", { opacity: 0 }, storyMotion.snap);
	run("#tree-trunk", { pathLength: 0 }, storyMotion.snap);
	run(".tree-branch", { pathLength: 0 }, storyMotion.snap);
	run(".tree-leaf", { opacity: 0, scale: 0, x: 0, y: 0 }, storyMotion.snap);
	run(".term-line", { opacity: 0 }, storyMotion.snap);
	run(".term-char", { opacity: 0 }, storyMotion.snap);
	run(".terminal-cursor", { opacity: 0 }, storyMotion.snap);
	run(
		"#pulse-line",
		{ opacity: 0, pathLength: 0, pathOffset: 0 },
		storyMotion.snap,
	);
}

/** PLANNER：任务拆解清单。 */
async function playPlanner(t: Timeline) {
	const { run, wait } = t;
	t.setStageIndex(0);
	typeLine(t, "term-1");
	run(".terminal-cursor", { opacity: 1 }, storyMotion.type);
	run("#line-0", { pathLength: 1 }, storyMotion.draw);
	await wait(600);
	run("#planner-node", SHOWN, storyMotion.settle);
	await wait(860);
	run(
		".task-item",
		{ opacity: 1, x: 0 },
		{ ...storyMotion.taskIn, delay: stagger(0.16) },
	);
	await wait(1250);
	run(
		".check-icon",
		{ opacity: 1, scale: 1 },
		{ ...storyMotion.check, delay: stagger(0.2) },
	);
	await wait(1350);
	typeLine(t, "term-2");
	await wait(940);
}

/** RESEARCHER：子代理从中心弹射（近临界阻尼，落位不过冲）。 */
async function playResearcher(t: Timeline) {
	const { run, wait } = t;
	t.setStageIndex(1);
	typeLine(t, "term-3");
	run("#line-1", { pathLength: 1 }, storyMotion.draw);
	await wait(600);
	run("#researcher-node", SHOWN, storyMotion.settle);
	await wait(700);
	for (const s of SUBS) {
		run(
			`#${s.id}`,
			{ x: s.dx, y: s.dy, scale: 1, opacity: 1 },
			motionTokens.lazy,
		);
		await wait(95);
	}
	await wait(220);
	run(
		".sub-line-path",
		{ opacity: 0.45 },
		{ ...storyMotion.linkIn, delay: stagger(0.08) },
	);
	typeLine(t, "term-4", 0.016);
	await wait(1555);
	await wait(1640);
}

/** PATH ENGINE：主干生长、分支展开、叶子弹射。 */
async function playPath(t: Timeline) {
	const { run, wait } = t;
	t.setStageIndex(2);
	typeLine(t, "term-5");
	await wait(500);
	run("#line-2", { pathLength: 1 }, storyMotion.draw);
	await wait(600);
	run("#path-node", SHOWN, storyMotion.settle);
	await wait(700);
	run("#tree-trunk", { pathLength: 1 }, storyMotion.trunk);
	await wait(500);
	run(
		".tree-branch",
		{ pathLength: 1 },
		{ ...storyMotion.branch, delay: stagger(0.1) },
	);
	await wait(500);
	for (const b of BRANCHES) {
		run(
			`#${b.id}`,
			{ x: b.dx, y: b.dy, scale: 1, opacity: 1 },
			motionTokens.lazy,
		);
		await wait(120);
	}
	await wait(1840);
}

function pulse(run: Run) {
	run(
		"#pulse-line",
		{
			opacity: [0, 0.8, 0.8, 0],
			pathLength: [0, 0.3, 0.3, 0],
			pathOffset: [0, 0, 0.7, 1],
		},
		storyMotion.pulse,
	);
}

/** 一轮演示；任一阶段之间发现已卸载就返回 false。 */
async function playOnce(t: Timeline, alive: () => boolean) {
	const { run, wait } = t;
	reset(run);
	await wait(350);
	if (!alive()) return false;
	run("#user-input", SHOWN, storyMotion.emerge);
	await wait(600);
	for (const stage of [playPlanner, playResearcher, playPath]) {
		if (!alive()) return false;
		await stage(t);
	}
	if (!alive()) return false;
	pulse(run);
	await wait(2800);
	if (!alive()) return false;
	// 退场只动 opacity（docs/07）。
	run(
		".hide-on-reset",
		{ opacity: 0 },
		{ ...storyMotion.fadeAll, delay: stagger(0.02) },
	);
	await wait(350);
	return true;
}

/**
 * 登录页沙盘的循环演示。装饰性循环只在 full 档播放；
 * 减少动效或设备吃力时直接摆出终态。
 */
export function useSandtableTimeline({
	animate,
	scope,
	ambient,
	setStageIndex,
}: {
	animate: Animate;
	scope: { current: Element | null };
	ambient: boolean;
	setStageIndex: (index: number) => void;
}) {
	useEffect(() => {
		const run: Run = (...args) => {
			if (!scope.current) return;
			animate(...args);
		};
		if (!ambient) {
			showFinal(run);
			return;
		}
		let alive = true;
		const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
		const timeline: Timeline = { run, wait, setStageIndex };
		void (async () => {
			// 不留空拍：先摆出完整的沙盘，停一会儿再淡出进入第一轮演示。
			showFinal(run);
			// 沙盘 1.2s 起淡入：让完整画面停留约 2 秒再开始演示。
			await wait(4200);
			if (!alive) return;
			run(
				".hide-on-reset",
				{ opacity: 0 },
				{ ...storyMotion.fadeAll, delay: stagger(0.02) },
			);
			await wait(350);
			while (alive && (await playOnce(timeline, () => alive))) {}
		})();
		return () => {
			alive = false;
		};
	}, [animate, setStageIndex, ambient, scope]);
}
