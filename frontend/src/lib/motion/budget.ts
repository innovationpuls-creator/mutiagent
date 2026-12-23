/**
 * 幅度预算（设计稿 §7.5、§8.1）：
 * - 同一时刻只允许一个幅度 ≥ 3 的主运动；
 * - 翻页只给登记过的里程碑；
 * - 同一动作最多送达一次；10 秒内最多前倾一次。
 * 超出预算的请求被降级，开发环境告警。
 */
export type TurnMilestone = "login-to-sprout" | "chapter-complete";

const LEAN_COOLDOWN_MS = 10_000;

export interface MotionBudget {
	acquireMajor(label: string): (() => void) | null;
	activeMajorCount(): number;
	allowTurn(milestone: string): milestone is TurnMilestone;
	allowArrive(actionId: string): boolean;
	allowLean(): boolean;
	reset(): void;
}

const MILESTONES: ReadonlySet<string> = new Set<TurnMilestone>([
	"login-to-sprout",
	"chapter-complete",
]);

function warn(message: string) {
	if (import.meta.env?.DEV) console.warn(`[motion-budget] ${message}`);
}

export function createMotionBudget(
	now: () => number = () => performance.now(),
): MotionBudget {
	let major: string | null = null;
	let lastLean = Number.NEGATIVE_INFINITY;
	const arrived = new Set<string>();
	return {
		acquireMajor(label) {
			if (major !== null) {
				warn(`“${label}”被降级：“${major}”仍在进行`);
				return null;
			}
			major = label;
			let released = false;
			return () => {
				if (released) return;
				released = true;
				if (major === label) major = null;
			};
		},
		activeMajorCount: () => (major === null ? 0 : 1),
		allowTurn(milestone): milestone is TurnMilestone {
			if (MILESTONES.has(milestone)) return true;
			warn(`翻页只给登记过的里程碑，“${milestone}”已降级`);
			return false;
		},
		allowArrive(actionId) {
			if (arrived.has(actionId)) {
				warn(`动作“${actionId}”已经送达过一次`);
				return false;
			}
			arrived.add(actionId);
			return true;
		},
		allowLean() {
			const t = now();
			if (t - lastLean < LEAN_COOLDOWN_MS) return false;
			lastLean = t;
			return true;
		},
		reset() {
			major = null;
			lastLean = Number.NEGATIVE_INFINITY;
			arrived.clear();
		},
	};
}

export const motionBudget = createMotionBudget();
