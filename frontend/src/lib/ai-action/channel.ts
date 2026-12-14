import type { ActionFrame } from "./types";

/**
 * 帧通道：请求由页面自己发（例如测验提交要先存草稿、失败后按提交编号查询结果），
 * 页面把读到的帧推进来，运行时照常消费。运行时管状态，页面管请求的持久性。
 */
export interface FrameChannel {
	push(frame: ActionFrame): void;
	/** 不再有帧（流结束）。 */
	end(): void;
	frames(signal: AbortSignal): AsyncIterable<ActionFrame>;
}

export function createFrameChannel(): FrameChannel {
	const queue: ActionFrame[] = [];
	let ended = false;
	let wake: (() => void) | null = null;
	const poke = () => {
		wake?.();
		wake = null;
	};
	return {
		push(frame) {
			if (ended) return;
			queue.push(frame);
			poke();
		},
		end() {
			ended = true;
			poke();
		},
		async *frames(signal) {
			const onAbort = () => poke();
			signal.addEventListener("abort", onAbort, { once: true });
			try {
				while (!signal.aborted) {
					const next = queue.shift();
					if (next) {
						yield next;
						continue;
					}
					if (ended) return;
					await new Promise<void>((resolve) => {
						wake = resolve;
					});
				}
			} finally {
				signal.removeEventListener("abort", onAbort);
			}
		},
	};
}
