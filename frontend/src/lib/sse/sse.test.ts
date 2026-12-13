import { describe, expect, it, vi } from "vitest";
import {
	frameJson,
	isAbortError,
	readSseFrames,
	SseProtocolError,
	SseStreamError,
	splitSseFrames,
} from "./index";

function streamOf(chunks: string[], opts: { hang?: boolean } = {}) {
	const encoder = new TextEncoder();
	let cancelled = false;
	const body = new ReadableStream<Uint8Array>({
		start(controller) {
			for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
			if (!opts.hang) controller.close();
		},
		cancel() {
			cancelled = true;
		},
	});
	return { body, wasCancelled: () => cancelled };
}

async function collect(body: ReadableStream<Uint8Array>, options = {}) {
	const out = [];
	for await (const frame of readSseFrames(body, options)) out.push(frame);
	return out;
}

describe("splitSseFrames", () => {
	it("parses event and multi-line data, keeps the incomplete tail", () => {
		const { frames, rest } = splitSseFrames(
			'event: a\ndata: {"x":1}\n\nevent:b\ndata: l1\ndata: l2\n\nevent: c\nda',
		);
		expect(frames).toEqual([
			{ event: "a", data: '{"x":1}' },
			{ event: "b", data: "l1\nl2" },
		]);
		expect(rest).toBe("event: c\nda");
	});

	it("ignores heartbeats and comments, defaults the event name, accepts CRLF", () => {
		const { frames } = splitSseFrames(
			": keep-alive\n\r\ndata: 1\r\n\r\n: note\nevent: x\ndata: 2\n\n",
		);
		expect(frames).toEqual([
			{ event: "message", data: "1" },
			{ event: "x", data: "2" },
		]);
	});

	it("frameJson raises a protocol error on bad JSON", () => {
		expect(() => frameJson({ event: "e", data: "{" })).toThrow(
			SseProtocolError,
		);
	});
});

describe("readSseFrames", () => {
	it("yields frames split across arbitrary chunk boundaries and a final frame without blank line", async () => {
		const { body } = streamOf([
			"event: a\nda",
			"ta: 1\n",
			"\nevent: b\ndata: 2",
		]);
		expect(await collect(body)).toEqual([
			{ event: "a", data: "1" },
			{ event: "b", data: "2" },
		]);
	});

	it("decodes multi-byte characters split between chunks", async () => {
		const bytes = new TextEncoder().encode("data: 生长\n\n");
		const body = new ReadableStream<Uint8Array>({
			start(c) {
				c.enqueue(bytes.slice(0, 7));
				c.enqueue(bytes.slice(7));
				c.close();
			},
		});
		expect(await collect(body)).toEqual([{ event: "message", data: "生长" }]);
	});

	it("cancels the body when the consumer stops early", async () => {
		const { body, wasCancelled } = streamOf(["data: 1\n\ndata: 2\n\n"], {
			hang: true,
		});
		for await (const _ of readSseFrames(body)) break;
		expect(wasCancelled()).toBe(true);
	});

	it("rejects with an aborted error and cancels the body on abort", async () => {
		const { body, wasCancelled } = streamOf(["data: 1\n\n"], { hang: true });
		const controller = new AbortController();
		const seen: string[] = [];
		const run = (async () => {
			for await (const frame of readSseFrames(body, {
				signal: controller.signal,
			})) {
				seen.push(frame.data);
				controller.abort();
			}
		})();
		await expect(run).rejects.toSatisfy(isAbortError);
		expect(seen).toEqual(["1"]);
		expect(wasCancelled()).toBe(true);
	});

	it("fails fast when already aborted", async () => {
		const { body } = streamOf(["data: 1\n\n"]);
		const controller = new AbortController();
		controller.abort();
		await expect(
			collect(body, { signal: controller.signal }),
		).rejects.toSatisfy(isAbortError);
	});

	it("times out when the connection goes silent", async () => {
		vi.useFakeTimers();
		try {
			const { body } = streamOf([], { hang: true });
			const run = collect(body, { idleTimeoutMs: 1000 });
			const check = expect(run).rejects.toSatisfy(
				(e: unknown) => e instanceof SseStreamError && e.kind === "timeout",
			);
			await vi.advanceTimersByTimeAsync(1001);
			await check;
		} finally {
			vi.useRealTimers();
		}
	});

	it("maps a broken body to a network error", async () => {
		const body = new ReadableStream<Uint8Array>({
			pull(c) {
				c.error(new TypeError("network down"));
			},
		});
		await expect(collect(body)).rejects.toSatisfy(
			(e: unknown) => e instanceof SseStreamError && e.kind === "network",
		);
	});
});
