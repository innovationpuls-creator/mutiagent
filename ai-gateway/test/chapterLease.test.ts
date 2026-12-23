import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { keepChapterLease, LEASE_RENEW_INTERVAL_MS } from "../src/chat/chapterLease.js";

beforeEach(() => {
	vi.useFakeTimers();
});
afterEach(() => {
	vi.useRealTimers();
});

/** Let the renewal promise chain settle between timer ticks. */
const settle = () => vi.advanceTimersByTimeAsync(0);

describe("chapter lease renewal", () => {
	it("renews every 30 seconds until stopped", async () => {
		const renew = vi.fn(async () => true);
		const lease = keepChapterLease({ renew, onLost: vi.fn() });
		await vi.advanceTimersByTimeAsync(LEASE_RENEW_INTERVAL_MS * 3);
		expect(renew).toHaveBeenCalledTimes(3);
		lease.stop();
		await vi.advanceTimersByTimeAsync(LEASE_RENEW_INTERVAL_MS * 3);
		expect(renew).toHaveBeenCalledTimes(3);
	});

	it("reports a lost lease once and stops renewing", async () => {
		const renew = vi.fn(async () => false);
		const onLost = vi.fn();
		keepChapterLease({ renew, onLost, intervalMs: 10 });
		await vi.advanceTimersByTimeAsync(10);
		await settle();
		await vi.advanceTimersByTimeAsync(50);
		expect(onLost).toHaveBeenCalledTimes(1);
		expect(renew).toHaveBeenCalledTimes(1);
	});

	it("tolerates transient failures and keeps renewing", async () => {
		const renew = vi
			.fn<() => Promise<boolean>>()
			.mockRejectedValueOnce(new Error("backend down"))
			.mockResolvedValue(true);
		const onLost = vi.fn();
		keepChapterLease({ renew, onLost, intervalMs: 10 });
		await vi.advanceTimersByTimeAsync(30);
		expect(renew).toHaveBeenCalledTimes(3);
		expect(onLost).not.toHaveBeenCalled();
	});

	it("never overlaps a slow renewal with the next one", async () => {
		let release: (value: boolean) => void = () => {};
		const renew = vi.fn(() => new Promise<boolean>((resolve) => (release = resolve)));
		keepChapterLease({ renew, onLost: vi.fn(), intervalMs: 10 });
		await vi.advanceTimersByTimeAsync(50);
		expect(renew).toHaveBeenCalledTimes(1);
		release(true);
		await settle();
		await vi.advanceTimersByTimeAsync(10);
		expect(renew).toHaveBeenCalledTimes(2);
	});

	it("a renewal answered after stop does not report a loss", async () => {
		let release: (value: boolean) => void = () => {};
		const onLost = vi.fn();
		const lease = keepChapterLease({
			renew: () => new Promise<boolean>((resolve) => (release = resolve)),
			onLost,
			intervalMs: 10,
		});
		await vi.advanceTimersByTimeAsync(10);
		lease.stop();
		release(false);
		await settle();
		expect(onLost).not.toHaveBeenCalled();
	});
});
