import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, render } from "@testing-library/react";
import { Profiler, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { leafChapterAdapter } from "./adapters/leafChapter";
import { createActionStore } from "./store";
import type { ActionAdapter, ActionFrame } from "./types";
import { useActionState, useActionUnit } from "./useAiAction";

const frames = readFileSync(
	resolve(__dirname, "../../../../contracts/sse/leaf-chapter-partial.jsonl"),
	"utf8",
)
	.trim()
	.split("\n")
	.map((line) => JSON.parse(line) as ActionFrame);

/** 按固定间隔逐帧回放夹具。 */
function replayAdapter(intervalMs: number): ActionAdapter<null> {
	return {
		...leafChapterAdapter,
		start: async function* () {
			for (const frame of frames) {
				await new Promise((r) => setTimeout(r, intervalMs));
				yield frame;
			}
		},
	} as unknown as ActionAdapter<null>;
}

const renders = new Map<string, number>();
function Section({
	store,
	id,
}: {
	store: ReturnType<typeof createActionStore>;
	id: string;
}) {
	const compose = useActionUnit("k", `${id}:compose`, store);
	const animation = useActionUnit("k", `${id}:animation`, store);
	renders.set(id, (renders.get(id) ?? 0) + 1);
	return (
		<span data-testid={id}>{`${compose?.state}/${animation?.state}`}</span>
	);
}

function Phase({ store }: { store: ReturnType<typeof createActionStore> }) {
	return <output>{useActionState("k", store)?.phase ?? "none"}</output>;
}

afterEach(() => {
	vi.useRealTimers();
	renders.clear();
});

describe("hooks", () => {
	it("RT-8 / PF-6 某节变化时其他小节组件不重渲染；以每秒 40 个事件回放时提交次数 ≤ 帧数", async () => {
		vi.useFakeTimers();
		const store = createActionStore();
		let commits = 0;
		const wrap = (node: ReactNode) => (
			<Profiler id="leaf" onRender={() => (commits += 1)}>
				{node}
			</Profiler>
		);
		const view = render(
			wrap(
				<>
					<Phase store={store} />
					<Section store={store} id="1.1" />
					<Section store={store} id="1.2" />
				</>,
			),
		);
		const intervalMs = 1000 / 40;
		act(() => {
			store.start("k", replayAdapter(intervalMs), null);
		});
		const rendersAfterStart = new Map(renders);
		let rendersOf11AfterItsCompose = 0;
		for (const frame of frames) {
			await act(async () => {
				await vi.advanceTimersByTimeAsync(intervalMs);
			});
			if (frame.data.section_id === "1.1" && frame.data.phase === "compose")
				rendersOf11AfterItsCompose = renders.get("1.1") ?? 0;
		}
		expect(view.getByTestId("1.1").textContent).toBe("ready/ready");
		expect(view.getByTestId("1.2").textContent).toBe("seed/failed");
		// 1.1 拼装完成之后，只有 1.2 在变：1.1 的渲染次数不再增加。
		expect(renders.get("1.1")).toBe(rendersOf11AfterItsCompose);
		const frameBudget = Math.ceil((frames.length * intervalMs) / (1000 / 60));
		expect(commits).toBeLessThanOrEqual(frameBudget);
		expect(
			(renders.get("1.2") ?? 0) - (rendersAfterStart.get("1.2") ?? 0),
		).toBeGreaterThan(0);
	});

	it("RT-3 续跑时已完成单元的组件重渲染 0 次", async () => {
		vi.useFakeTimers();
		const store = createActionStore();
		render(<Section store={store} id="1.1" />);
		act(() => {
			store.start("k", replayAdapter(1), null);
		});
		await act(async () => {
			await vi.advanceTimersByTimeAsync(frames.length + 5);
		});
		const before = renders.get("1.1");
		const resume = frames.filter((f) => f.data.section_id !== "1.1");
		const adapter = {
			...leafChapterAdapter,
			start: async function* () {
				yield* resume;
			},
		} as unknown as ActionAdapter<null>;
		await act(async () => {
			store.start("k", adapter, null);
			await vi.advanceTimersByTimeAsync(5);
		});
		expect(renders.get("1.1")).toBe(before);
	});
});
