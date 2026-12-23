/** AI 角色的唯一状态来源（docs/ui-design/12 §6）。 */
export type Mood = "idle" | "listening" | "working" | "worried" | "happy";

export interface Cue {
	readonly id: number;
	readonly type: "receive" | "deliver";
	readonly anchor: string;
}

export interface Presence {
	readonly mood: Mood;
	readonly gaze: string | null;
	readonly cue: Cue | null;
}

/** 视线每秒最多换 2 次目标（MQ-9）。 */
export const GAZE_MIN_INTERVAL_MS = 500;
/** “开心”是一瞬间的回应，之后自然回到平静。 */
export const HAPPY_HOLD_MS = 2400;

const PRIORITY: Record<Mood, number> = {
	idle: 0,
	happy: 1,
	listening: 2,
	working: 3,
	worried: 4,
};

export interface PresenceClock {
	now(): number;
	setTimeout(callback: () => void, ms: number): unknown;
	clearTimeout(handle: unknown): void;
}

const realClock: PresenceClock = {
	now: () => performance.now(),
	setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms),
	clearTimeout: (handle) =>
		globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
};

const IDLE: Presence = Object.freeze({ mood: "idle", gaze: null, cue: null });

export class PresenceStore {
	private presence: Presence = IDLE;
	private readonly listeners = new Set<() => void>();
	private readonly moods = new Map<string, Mood>();
	private readonly happyTimers = new Map<string, unknown>();
	private readonly delivered = new Set<string>();
	private cueId = 0;
	private gazeChangedAt = Number.NEGATIVE_INFINITY;
	private pendingGaze: { target: string | null } | null = null;
	private gazeTimer: unknown = null;

	constructor(private readonly clock: PresenceClock = realClock) {}

	readonly getSnapshot = (): Presence => this.presence;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	/** 每个来源（某个动作、聊天）各报一个情绪，取最需要被看见的那个。 */
	setMood(source: string, mood: Mood | null) {
		this.clearHappy(source);
		if (mood === null || mood === "idle") this.moods.delete(source);
		else this.moods.set(source, mood);
		if (mood === "happy") {
			const timer = this.clock.setTimeout(
				() => this.expireHappy(source),
				HAPPY_HOLD_MS,
			);
			this.happyTimers.set(source, timer);
		}
		this.set({ mood: this.effectiveMood() });
	}

	/** 视线节流：窗口内的多次请求只保留最后一个，窗口结束时生效（MQ-9）。 */
	lookAt(target: string | null) {
		if (target === this.presence.gaze && !this.pendingGaze) return;
		const wait = this.gazeChangedAt + GAZE_MIN_INTERVAL_MS - this.clock.now();
		if (wait <= 0) {
			this.pendingGaze = null;
			this.applyGaze(target);
			return;
		}
		this.pendingGaze = { target };
		this.gazeTimer ??= this.clock.setTimeout(() => this.flushGaze(), wait);
	}

	/** 接收 / 送达提示；同一个动作只送达一次。 */
	cue(type: Cue["type"], anchor: string, actionId: string) {
		if (type === "deliver") {
			if (this.delivered.has(actionId)) return;
			this.delivered.add(actionId);
		}
		this.cueId += 1;
		this.set({ cue: { id: this.cueId, type, anchor } });
	}

	/** 新一轮动作开始时允许再次送达。 */
	rearm(actionId: string) {
		this.delivered.delete(actionId);
	}

	reset() {
		for (const timer of this.happyTimers.values())
			this.clock.clearTimeout(timer);
		if (this.gazeTimer) this.clock.clearTimeout(this.gazeTimer);
		this.happyTimers.clear();
		this.moods.clear();
		this.delivered.clear();
		this.pendingGaze = null;
		this.gazeTimer = null;
		this.gazeChangedAt = Number.NEGATIVE_INFINITY;
		this.set(IDLE);
	}

	private set(next: Partial<Presence>) {
		const merged = { ...this.presence, ...next };
		const current = this.presence;
		if (
			merged.mood === current.mood &&
			merged.gaze === current.gaze &&
			merged.cue === current.cue
		)
			return;
		this.presence = merged;
		for (const listener of this.listeners) listener();
	}

	private effectiveMood(): Mood {
		let best: Mood = "idle";
		for (const mood of this.moods.values())
			if (PRIORITY[mood] > PRIORITY[best]) best = mood;
		return best;
	}

	private clearHappy(source: string) {
		if (!this.happyTimers.has(source)) return;
		this.clock.clearTimeout(this.happyTimers.get(source));
		this.happyTimers.delete(source);
	}

	private expireHappy(source: string) {
		this.happyTimers.delete(source);
		if (this.moods.get(source) === "happy") this.moods.delete(source);
		this.set({ mood: this.effectiveMood() });
	}

	private applyGaze(target: string | null) {
		this.gazeChangedAt = this.clock.now();
		this.set({ gaze: target });
	}

	private flushGaze() {
		this.gazeTimer = null;
		const pending = this.pendingGaze;
		this.pendingGaze = null;
		if (pending && pending.target !== this.presence.gaze)
			this.applyGaze(pending.target);
	}
}

export function createPresenceStore(clock?: PresenceClock): PresenceStore {
	return new PresenceStore(clock);
}

export const presenceStore = createPresenceStore();
