import { cubicBezier, spring } from "framer-motion";
import { afterEach, describe, expect, it, vi } from "vitest";
import { springTokens } from "../../styles/motion-tokens";
import { createMotionBudget } from "./budget";
import {
	degradeTier,
	getMotionTier,
	reportFrameDuration,
	resetMotionEnvironmentForTest,
} from "./environment";
import { compositorTransition, riseTransition } from "./pose";
import {
	SHAKE_KEYFRAMES,
	SHAKE_TRANSITION,
	VERBS,
	type Verb,
	verbMotion,
} from "./verbs";

/** 用 framer-motion 自己的弹簧求解器，逐毫秒求落定时间与过冲（验收 MQ 4.1）。 */
type SpringName = {
	[K in keyof typeof springTokens]: (typeof springTokens)[K] extends {
		type: "spring";
	}
		? K
		: never;
}[keyof typeof springTokens];

function measure(token: SpringName, distance: number) {
	const { visualDuration, bounce } = springTokens[token];
	const gen = spring({ keyframes: [0, distance], visualDuration, bounce });
	let settledAt = 0;
	let overshoot = 0;
	let reversals = 0;
	let lastDir = 0;
	let prev = 0;
	for (let t = 0; t <= 3000; t += 1) {
		const { value } = gen.next(t);
		overshoot = Math.max(overshoot, value - distance);
		const dir = Math.sign(value - prev);
		if (dir !== 0 && lastDir !== 0 && dir !== lastDir) reversals += 1;
		if (dir !== 0) lastDir = dir;
		prev = value;
		if (Math.abs(value - distance) >= 0.5) settledAt = t + 1;
	}
	return { settledAt, overshootRatio: overshoot / distance, reversals };
}

// 动词 → [弹簧, 落定上限 ms, 过冲上限比例, 回摆上限]；典型位移取 120px（叶茂页内）与 320px（表面升起）。
const BUDGET: Array<[string, SpringName, number, number, number, number]> = [
	["press", "press", 24, 200, 0.02, 1],
	["travel/gaze", "gaze", 120, 400, 0.005 / 120, 0],
	["reveal", "settle", 120, 350, 0.5 / 120, 0],
	["grow", "grow", 120, 700, 0.04, 1],
	["rise", "land", 320, 550, 0.03, 1],
	["arrive", "land", 320, 700, 0.04, 1],
	["leave", "leave", 120, 260, 0.5 / 120, 0],
	["turn", "turn", 320, 1000, 0, 0],
];

describe("spring tokens meet MQ 4.1", () => {
	it.each(
		BUDGET,
	)("%s", (_name, token, distance, maxMs, maxOvershoot, maxReversals) => {
		const m = measure(token, distance);
		expect(m.settledAt).toBeLessThanOrEqual(maxMs);
		expect(m.overshootRatio).toBeLessThanOrEqual(maxOvershoot + 1e-9);
		expect(m.reversals).toBeLessThanOrEqual(maxReversals);
	});

	it("shake settles within 300ms with at most 3 reversals", () => {
		expect(SHAKE_TRANSITION.duration).toBeLessThanOrEqual(0.3);
		let reversals = 0;
		for (let i = 2; i < SHAKE_KEYFRAMES.length; i += 1) {
			const before = Math.sign(SHAKE_KEYFRAMES[i - 1] - SHAKE_KEYFRAMES[i - 2]);
			const after = Math.sign(SHAKE_KEYFRAMES[i] - SHAKE_KEYFRAMES[i - 1]);
			if (before !== 0 && after !== 0 && before !== after) reversals += 1;
		}
		expect(reversals).toBeLessThanOrEqual(3);
		expect(SHAKE_KEYFRAMES.at(-1)).toBe(0);
	});

	it("飞回起点（return）：≤260ms、≤进场 60%、400px 回程逐帧位移 ≤40px、最后一帧 ≤8px、不过冲", () => {
		const { duration, ease } = springTokens.return;
		expect(duration * 1000).toBeLessThanOrEqual(260);
		expect(duration * 1000).toBeLessThanOrEqual(
			0.6 * measure("land", 320).settledAt,
		);
		const curve = cubicBezier(...ease);
		const frame = 1000 / 60;
		let peak = 0;
		let prev = 0;
		let last = 0;
		for (let t = frame; t <= duration * 1000 + frame; t += frame) {
			const value = 400 * curve(Math.min(1, t / (duration * 1000)));
			expect(value).toBeLessThanOrEqual(400);
			peak = Math.max(peak, value - prev);
			last = value - prev || last;
			prev = value;
		}
		expect(peak).toBeLessThanOrEqual(40);
		// 到达时减速：落回起点前一帧离起点不超过 MQ-4 的 8px。
		expect(last).toBeLessThanOrEqual(8);
	});

	it("exit is at most 60% of the matching enter", () => {
		const leave = measure("leave", 120).settledAt;
		expect(leave).toBeLessThanOrEqual(0.6 * measure("settle", 120).settledAt);
		expect(measure("leave", 320).settledAt).toBeLessThanOrEqual(
			0.6 * measure("land", 320).settledAt,
		);
	});
});

describe("compositorTransition：弹簧换成合成线程可跑的时长 + 缓动", () => {
	it.each(
		BUDGET,
	)("%s：曲线与弹簧一致，时长不超过落定上限", (_n, token, distance, maxMs, maxOvershoot) => {
		const t = compositorTransition(springTokens[token]) as {
			duration: number;
			ease: (p: number) => number;
		};
		expect(t.duration * 1000).toBeLessThanOrEqual(maxMs);
		expect(t.ease(0)).toBe(0);
		expect(t.ease(1)).toBe(1);
		let peak = 0;
		for (let i = 0; i <= 100; i += 1) peak = Math.max(peak, t.ease(i / 100));
		expect((peak - 1) * distance).toBeLessThanOrEqual(
			maxOvershoot * distance + 1e-6,
		);
		// 与弹簧本身逐点一致
		const gen = spring({
			keyframes: [0, 1],
			visualDuration: springTokens[token].visualDuration,
			bounce: springTokens[token].bounce,
		});
		expect(t.ease(0.5)).toBeCloseTo(gen.next(t.duration * 500).value, 6);
	});

	it("补间原样返回", () => {
		expect(compositorTransition(springTokens.return)).toBe(springTokens.return);
	});
});

describe("verbMotion", () => {
	it("minimal tier never allows transform and fades within 120ms", () => {
		for (const verb of Object.keys(VERBS) as Verb[]) {
			const m = verbMotion(verb, "minimal");
			expect(m.allowTransform).toBe(false);
			const duration = (m.transition as { duration?: number }).duration ?? 0;
			expect(duration).toBeLessThanOrEqual(0.12);
		}
	});

	it("lite tier drops arrive and turn to a fade", () => {
		expect(verbMotion("arrive", "lite").allowTransform).toBe(false);
		expect(verbMotion("turn", "lite").allowTransform).toBe(false);
		expect(verbMotion("grow", "lite").allowTransform).toBe(true);
	});

	it("full tier uses the verb's springs", () => {
		expect(verbMotion("rise", "full").transition).toBe(springTokens.land);
		expect(verbMotion("rise", "full", "exit").transition).toBe(
			springTokens.return,
		);
		expect(verbMotion("grow", "full", "exit").transition).toBe(
			springTokens.leave,
		);
	});
});

describe("motion environment", () => {
	afterEach(() => resetMotionEnvironmentForTest());

	it("reduced motion wins over everything", () => {
		resetMotionEnvironmentForTest({ reducedMotion: true });
		expect(getMotionTier()).toBe("minimal");
	});

	it("three consecutive long frames degrade to lite; a short frame resets the streak", () => {
		resetMotionEnvironmentForTest();
		reportFrameDuration(80);
		reportFrameDuration(80);
		reportFrameDuration(10);
		reportFrameDuration(80);
		expect(getMotionTier()).toBe("full");
		reportFrameDuration(80);
		reportFrameDuration(80);
		expect(getMotionTier()).toBe("lite");
	});

	it("never upgrades within a session", () => {
		resetMotionEnvironmentForTest();
		degradeTier("lite");
		degradeTier("full");
		expect(getMotionTier()).toBe("lite");
	});
});

describe("motion budget", () => {
	it("allows one major motion at a time", () => {
		const budget = createMotionBudget(() => 0);
		const release = budget.acquireMajor("quiz");
		expect(release).not.toBeNull();
		expect(budget.acquireMajor("toast")).toBeNull();
		release?.();
		release?.();
		expect(budget.activeMajorCount()).toBe(0);
		expect(budget.acquireMajor("toast")).not.toBeNull();
	});

	it("turn only for registered milestones", () => {
		const budget = createMotionBudget();
		const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		expect(budget.allowTurn("chapter-complete")).toBe(true);
		expect(budget.allowTurn("open-settings")).toBe(false);
		warn.mockRestore();
	});

	it("arrive once per action and lean at most once per 10s", () => {
		let now = 0;
		const budget = createMotionBudget(() => now);
		const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		expect(budget.allowArrive("a")).toBe(true);
		expect(budget.allowArrive("a")).toBe(false);
		expect(budget.allowLean()).toBe(true);
		now = 9_999;
		expect(budget.allowLean()).toBe(false);
		now = 10_000;
		expect(budget.allowLean()).toBe(true);
		warn.mockRestore();
	});
});

describe("riseTransition：飞得远时按距离加长，单帧位移不超过上限（MQ-2）", () => {
	type Tween = { duration: number; ease: (t: number) => number };
	const maxStepPx = (t: Tween, distance: number) => {
		const frames = Math.ceil((t.duration * 1000) / (1000 / 60));
		let peak = 0;
		for (let i = 1; i <= frames; i += 1) {
			const a = t.ease(Math.min(1, (i - 1) / frames));
			const b = t.ease(Math.min(1, i / frames));
			peak = Math.max(peak, (b - a) * distance);
		}
		return peak;
	};

	it("近距离（≤ 弹簧安全范围）保持原来的弹簧曲线", () => {
		const base = compositorTransition(springTokens.land) as Tween;
		const short = riseTransition(springTokens.land, 120) as Tween;
		expect(short.duration).toBe(base.duration);
		expect(short.ease).toBe(base.ease);
	});

	it.each([
		400, 650, 750,
	])("%ipx：单帧 ≤40px、≤500ms、两端速度为 0（不过冲）", (d) => {
		const t = riseTransition(springTokens.land, d) as Tween;
		expect(maxStepPx(t, d)).toBeLessThanOrEqual(40);
		expect(t.duration).toBeLessThanOrEqual(0.5);
		expect(t.ease(0.001)).toBeLessThan(0.0001);
		expect(Math.max(...[0.25, 0.5, 0.75, 1].map(t.ease))).toBeLessThanOrEqual(
			1,
		);
	});

	it("补间原样返回", () => {
		const tween = { duration: 0.2, ease: "linear" } as const;
		expect(riseTransition(tween, 900)).toBe(tween);
	});
});
