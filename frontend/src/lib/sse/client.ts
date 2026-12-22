import { type SseFrame, SseProtocolError, splitSseFrames } from "./parse";

export type SseFailureKind = "aborted" | "network" | "timeout" | "protocol";

/** Raised while reading a stream; HTTP status errors stay with each API module. */
export class SseStreamError extends Error {
	constructor(
		readonly kind: SseFailureKind,
		message: string,
	) {
		super(message);
		this.name = "SseStreamError";
	}
}

export interface ReadSseOptions {
	signal?: AbortSignal;
	/** No bytes (heartbeats included) for this long means the connection is dead. */
	idleTimeoutMs?: number;
}

const STREAM_BROKEN = "实时连接已中断，请稍后重试";

export function isAbortError(error: unknown): boolean {
	if (error instanceof SseStreamError) return error.kind === "aborted";
	return error instanceof DOMException && error.name === "AbortError";
}

function abortedError(): SseStreamError {
	return new SseStreamError("aborted", "已停止");
}

async function readChunk(
	reader: ReadableStreamDefaultReader<Uint8Array>,
	options: ReadSseOptions,
): Promise<ReadableStreamReadResult<Uint8Array>> {
	const { signal, idleTimeoutMs } = options;
	if (signal?.aborted) throw abortedError();
	let timer: ReturnType<typeof setTimeout> | undefined;
	let onAbort: (() => void) | undefined;
	const guards = new Promise<never>((_, reject) => {
		if (idleTimeoutMs) {
			timer = setTimeout(
				() => reject(new SseStreamError("timeout", STREAM_BROKEN)),
				idleTimeoutMs,
			);
		}
		if (signal) {
			onAbort = () => reject(abortedError());
			signal.addEventListener("abort", onAbort, { once: true });
		}
	});
	try {
		return await Promise.race([reader.read(), guards]);
	} catch (error) {
		if (error instanceof SseStreamError) throw error;
		if (signal?.aborted || isAbortError(error)) throw abortedError();
		throw new SseStreamError("network", STREAM_BROKEN);
	} finally {
		if (timer) clearTimeout(timer);
		if (signal && onAbort) signal.removeEventListener("abort", onAbort);
	}
}

/**
 * 给“等响应”加上期限：超过 ms 没有返回就取消请求并报超时；外部 signal 中止时一并取消。
 * 返回后计时停止，之后的读流由 readSseFrames 的 idleTimeoutMs 负责。
 */
export async function withDeadline<T>(
	run: (signal: AbortSignal) => Promise<T>,
	ms: number,
	outer?: AbortSignal,
): Promise<T> {
	if (outer?.aborted) throw abortedError();
	const controller = new AbortController();
	const cancel = () => controller.abort();
	let timedOut = false;
	const timer = setTimeout(() => {
		timedOut = true;
		cancel();
	}, ms);
	// 不在返回后摘掉：响应体还没读完时，外部中止要能断开连接。
	outer?.addEventListener("abort", cancel, { once: true });
	const interrupted = new Promise<never>((_, reject) => {
		controller.signal.addEventListener(
			"abort",
			() =>
				reject(
					timedOut
						? new SseStreamError("timeout", STREAM_BROKEN)
						: abortedError(),
				),
			{ once: true },
		);
	});
	try {
		return await Promise.race([run(controller.signal), interrupted]);
	} finally {
		clearTimeout(timer);
	}
}

/**
 * Yields every complete SSE frame of a response body. Stopping early (break,
 * return, abort, timeout) cancels the body, which closes the connection and
 * lets the server stop its work.
 */
export async function* readSseFrames(
	body: ReadableStream<Uint8Array>,
	options: ReadSseOptions = {},
): AsyncGenerator<SseFrame, void, undefined> {
	const reader = body.getReader();
	const decoder = new TextDecoder();
	let buffer = "";
	try {
		while (true) {
			const { done, value } = await readChunk(reader, options);
			buffer += done
				? decoder.decode()
				: decoder.decode(value, { stream: true });
			if (done && buffer.trim()) buffer += "\n\n";
			const { frames, rest } = splitSseFrames(buffer);
			buffer = rest;
			for (const frame of frames) yield frame;
			if (done) return;
		}
	} finally {
		await reader.cancel().catch(() => undefined);
		reader.releaseLock();
	}
}

export { SseProtocolError };
