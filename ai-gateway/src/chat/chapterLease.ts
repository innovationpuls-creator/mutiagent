/**
 * Keeps a chapter generation lease alive while a run is working on it.
 *
 * The backend frees a lease that has not been renewed for two minutes, so a run
 * that dies (crash, redeploy) never leaves the chapter locked for long. Renewing
 * every 30 seconds tolerates three failed calls in a row before the lease lapses.
 */
export const LEASE_RENEW_INTERVAL_MS = 30_000;

export const LEASE_LOST_TEXT = "这一章已在另一处重新发起生成，本次已停下；已完成的部分都保存好了。";

export interface ChapterLease {
	stop(): void;
}

export function keepChapterLease(options: {
	/** Resolves false when another live run now holds the chapter. */
	renew: () => Promise<boolean>;
	onLost: () => void;
	intervalMs?: number;
}): ChapterLease {
	let stopped = false;
	let inFlight = false;
	const timer = setInterval(() => {
		if (stopped || inFlight) return;
		inFlight = true;
		options
			.renew()
			.then((renewed) => {
				if (renewed || stopped) return;
				stop();
				options.onLost();
			})
			.catch(() => {
				// A transient failure: the lease outlives a few missed renewals.
			})
			.finally(() => {
				inFlight = false;
			});
	}, options.intervalMs ?? LEASE_RENEW_INTERVAL_MS);
	const stop = () => {
		stopped = true;
		clearInterval(timer);
	};
	return { stop };
}
