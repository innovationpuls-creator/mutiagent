/**
 * 运动环境：把“减少动效”、设备能力和运行时卡顿汇总成一个档位，动词据此选择形态。
 * 档位在一次会话内只降不升，避免来回切换本身造成卡顿（设计稿 §8.6）。
 */
export type MotionTier = "full" | "lite" | "minimal";

const TIER_RANK: Record<MotionTier, number> = { full: 0, lite: 1, minimal: 2 };
const LONG_FRAME_MS = 50;
/** 这段时间里出现 LONG_FRAME_COUNT 个长帧才算设备跟不上；相隔很久的孤立长帧不算。 */
const LONG_FRAME_WINDOW_MS = 2000;
const LONG_FRAME_COUNT = 3;
const LOW_CORES = 4;
const LOW_MEMORY_GB = 4;

type Listener = () => void;

interface EnvironmentState {
	reducedMotion: boolean;
	runtimeTier: MotionTier;
}

const listeners = new Set<Listener>();
let state: EnvironmentState = { reducedMotion: false, runtimeTier: "full" };
let started = false;
let longFrames: number[] = [];

/**
 * 自己造成的长帧：换页视图过渡要截图、渲染整张新页面，帧本来就长，不说明设备慢。
 * 落在这些时段（以及结束后一小段余量）里的长帧不计入降档。
 */
const EXPECTED_TAIL_MS = 300;
const expected: { from: number; to: number }[] = [];

/** 开始一段“预期会有长帧”的时段，返回结束函数。 */
export function expectLongFrames(now = performance.now()): () => void {
	const span = { from: now, to: Number.POSITIVE_INFINITY };
	expected.push(span);
	return () => {
		span.to = performance.now() + EXPECTED_TAIL_MS;
	};
}

function isExpected(start: number, duration: number) {
	const cutoff = performance.now() - 10_000;
	for (let i = expected.length - 1; i >= 0; i--)
		if (expected[i].to < cutoff) expected.splice(i, 1);
	return expected.some((s) => start < s.to && start + duration > s.from);
}

/** 档位写到 <html data-motion-tier>：CSS 里的循环动画据此收敛，测试也从这里读。 */
function reflect() {
	if (typeof document === "undefined") return;
	const tier = state.reducedMotion ? "minimal" : state.runtimeTier;
	document.documentElement.dataset.motionTier = tier;
}

function emit() {
	reflect();
	for (const listener of listeners) listener();
}

function setState(next: Partial<EnvironmentState>) {
	state = { ...state, ...next };
	emit();
}

function deviceTier(): MotionTier {
	if (typeof navigator === "undefined") return "full";
	const cores = navigator.hardwareConcurrency ?? 8;
	const memory = (navigator as Navigator & { deviceMemory?: number })
		.deviceMemory;
	if (cores <= LOW_CORES || (memory !== undefined && memory <= LOW_MEMORY_GB)) {
		return "lite";
	}
	return "full";
}

/** 降档：只接受更低的档位。 */
export function degradeTier(tier: MotionTier) {
	if (TIER_RANK[tier] > TIER_RANK[state.runtimeTier]) {
		setState({ runtimeTier: tier });
	}
}

/**
 * 运行时长帧监测：2 秒内出现 3 个超过 50ms 的长帧即降到精简档。
 * 浏览器只上报长帧，等不到“正常帧”来清零，所以按时间判断是不是连着的。
 * 落在预期长帧时段里的不算。
 */
export function reportFrameDuration(ms: number, startTime = performance.now()) {
	if (ms <= LONG_FRAME_MS || isExpected(startTime, ms)) return;
	longFrames = longFrames.filter((at) => startTime - at < LONG_FRAME_WINDOW_MS);
	longFrames.push(startTime);
	if (longFrames.length >= LONG_FRAME_COUNT) degradeTier("lite");
}

function observeLongFrames() {
	if (typeof PerformanceObserver === "undefined") return;
	const types = PerformanceObserver.supportedEntryTypes ?? [];
	const type = types.includes("long-animation-frame")
		? "long-animation-frame"
		: types.includes("longtask")
			? "longtask"
			: null;
	if (!type) return;
	const observer = new PerformanceObserver((list) => {
		for (const entry of list.getEntries())
			reportFrameDuration(entry.duration, entry.startTime);
	});
	observer.observe({ type, buffered: false });
}

function start() {
	if (started || typeof window === "undefined") return;
	started = true;
	degradeTier(deviceTier());
	const query = window.matchMedia?.("(prefers-reduced-motion: reduce)");
	if (query) {
		state = { ...state, reducedMotion: query.matches };
		query.addEventListener?.("change", (event) =>
			setState({ reducedMotion: event.matches }),
		);
	}
	observeLongFrames();
	reflect();
}

export function getMotionTier(): MotionTier {
	start();
	return state.reducedMotion ? "minimal" : state.runtimeTier;
}

export function subscribeMotionTier(listener: Listener): () => void {
	start();
	listeners.add(listener);
	return () => listeners.delete(listener);
}

/** 仅供测试：重置为初始状态。 */
export function resetMotionEnvironmentForTest(
	next?: Partial<EnvironmentState>,
) {
	state = { reducedMotion: false, runtimeTier: "full", ...next };
	longFrames = [];
	expected.length = 0;
	started = true;
	emit();
}
