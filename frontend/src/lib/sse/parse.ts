/** One SSE frame as sent by the gateway and the backend: `event:` name plus joined `data:` lines. */
export interface SseFrame {
	event: string;
	data: string;
}

const DEFAULT_EVENT = "message";

function fieldValue(line: string, field: string): string | null {
	if (!line.startsWith(`${field}:`)) return null;
	const value = line.slice(field.length + 1);
	return value.startsWith(" ") ? value.slice(1) : value;
}

function parseFrame(block: string): SseFrame | null {
	let event = DEFAULT_EVENT;
	const data: string[] = [];
	for (const line of block.split("\n")) {
		if (line === "" || line.startsWith(":")) continue;
		const name = fieldValue(line, "event");
		if (name !== null) {
			event = name.trim() || DEFAULT_EVENT;
			continue;
		}
		const value = fieldValue(line, "data");
		if (value !== null) data.push(value);
	}
	// Comment-only blocks (": keep-alive") and frames without data carry nothing.
	if (data.length === 0) return null;
	return { event, data: data.join("\n") };
}

/**
 * Splits an SSE text buffer into complete frames. The trailing incomplete
 * block is returned as `rest` so the caller can prepend the next chunk.
 */
export function splitSseFrames(buffer: string): {
	frames: SseFrame[];
	rest: string;
} {
	const normalized = buffer.replace(/\r\n?/g, "\n");
	const blocks = normalized.split("\n\n");
	const rest = blocks.pop() ?? "";
	const frames: SseFrame[] = [];
	for (const block of blocks) {
		const frame = parseFrame(block);
		if (frame) frames.push(frame);
	}
	return { frames, rest };
}

/** Parses a frame's data as JSON; a malformed payload is a protocol error. */
export function frameJson(frame: SseFrame): unknown {
	try {
		return JSON.parse(frame.data);
	} catch {
		throw new SseProtocolError(`无法解析的实时事件：${frame.event}`);
	}
}

export class SseProtocolError extends Error {
	readonly kind = "protocol";
}
