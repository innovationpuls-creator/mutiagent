import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { leafPayload } from "./studentFixtures";

const CONTRACTS = resolve(
	dirname(fileURLToPath(import.meta.url)),
	"../../../contracts/sse",
);

export interface Frame {
	event: string;
	data: Record<string, unknown>;
}

/** 读取网关契约夹具（真实接口录出来的帧），课程号换成页面上的课程。 */
export function contractFrames(name: string, courseId: string): Frame[] {
	return readFileSync(resolve(CONTRACTS, `${name}.jsonl`), "utf8")
		.split("\n")
		.filter((line) => line.trim())
		.map((line) => JSON.parse(line) as Frame)
		.map((frame) =>
			frame.data.course_id
				? { ...frame, data: { ...frame.data, course_id: courseId } }
				: frame,
		);
}

/**
 * 把章节生成接口换成测试可控的流：测试一帧一帧地推，页面像接真实网关一样读。
 * Playwright 的 route.fulfill 不能分段返回，所以在页面里替换 fetch 的这一条路径。
 */
export async function installLeafStream(page: Page) {
	await page.addInitScript(() => {
		type Ctl = ReadableStreamDefaultController<Uint8Array>;
		const state = {
			requests: [] as Array<{ url: string; body: string }>,
			controller: null as Ctl | null,
			openedFor: 0,
			aborted: 0,
			status: 200,
			errorBody: "",
		};
		(window as unknown as { __leafStream: typeof state }).__leafStream = state;
		const native = window.fetch.bind(window);
		window.fetch = (input, init) => {
			const url =
				typeof input === "string"
					? input
					: input instanceof URL
						? input.href
						: input.url;
			if (!/\/api\/leaf\/courses\/[^/]+\/chapters\/[^/]+\/generate$/.test(url))
				return native(input, init);
			state.requests.push({ url, body: String(init?.body ?? "") });
			if (state.status !== 200) {
				return Promise.resolve(
					new Response(state.errorBody, {
						status: state.status,
						headers: { "Content-Type": "application/json" },
					}),
				);
			}
			const body = new ReadableStream<Uint8Array>({
				start(controller) {
					state.controller = controller;
					state.openedFor = state.requests.length;
				},
			});
			init?.signal?.addEventListener("abort", () => {
				state.aborted += 1;
				try {
					state.controller?.error(new DOMException("aborted", "AbortError"));
				} catch {
					/* already closed */
				}
			});
			return Promise.resolve(
				new Response(body, {
					status: 200,
					headers: { "Content-Type": "text/event-stream" },
				}),
			);
		};
	});
}

/** 推帧前等页面真正发出这次请求（点击到 fetch 之间隔着几个异步步骤）。 */
export async function pushFrames(page: Page, frames: Frame[]) {
	await page.waitForFunction(() => {
		const s = (
			window as unknown as {
				__leafStream: { requests: unknown[]; openedFor: number };
			}
		).__leafStream;
		return s.requests.length > 0 && s.openedFor === s.requests.length;
	});
	await page.evaluate((list) => {
		const s = (
			window as unknown as {
				__leafStream: {
					controller: ReadableStreamDefaultController<Uint8Array>;
				};
			}
		).__leafStream;
		const encoder = new TextEncoder();
		for (const f of list)
			s.controller.enqueue(
				encoder.encode(
					`event: ${f.event}\ndata: ${JSON.stringify(f.data)}\n\n`,
				),
			);
	}, frames);
}

/** 服务器收尾关流；页面读到终止帧后可能已先行取消，这时无需再关。 */
export async function endStream(page: Page) {
	await page.evaluate(() => {
		const s = (
			window as unknown as {
				__leafStream: {
					controller: ReadableStreamDefaultController<Uint8Array>;
				};
			}
		).__leafStream;
		try {
			s.controller.close();
		} catch {
			/* the reader already cancelled after the terminal frame */
		}
	});
}

export const streamRequests = (page: Page) =>
	page.evaluate(
		() =>
			(
				window as unknown as {
					__leafStream: { requests: Array<{ url: string; body: string }> };
				}
			).__leafStream.requests,
	);

export const streamAborts = (page: Page) =>
	page.evaluate(
		() =>
			(window as unknown as { __leafStream: { aborted: number } }).__leafStream
				.aborted,
	);

/** 生成验收用的课程：第一章两个小节，起步时什么都没生成。 */
export const COURSE = "year_3_course_2";

type Progress = Record<string, Record<string, "completed" | "failed" | null>>;

export function chapterPayload(
	options: { composed?: string[]; progress?: Progress } = {},
) {
	const base = leafPayload(COURSE);
	const [chapter, first] = base.sections;
	const second = {
		...first,
		section_id: "1.2",
		title: "任务拆分",
		order_index: 3,
	};
	const composedTemplate = base.section_composed_markdowns["1.1"];
	const composed = Object.fromEntries(
		(options.composed ?? []).map((id) => [
			id,
			{
				...composedTemplate,
				section_id: id,
				title: id === "1.1" ? "学习目标" : "任务拆分",
			},
		]),
	);
	return {
		...base,
		sections: [chapter, first, second],
		section_composed_markdowns: composed,
		section_progress: options.progress ?? {},
	};
}

export async function serveLeaf(
	page: Page,
	next: () => ReturnType<typeof chapterPayload>,
) {
	let calls = 0;
	await page.route(`**/api/leaf/courses/${COURSE}`, async (route) => {
		calls += 1;
		await route.fulfill({
			status: 200,
			contentType: "application/json",
			body: JSON.stringify(next()),
		});
	});
	return () => calls;
}

/**
 * 在页面内按固定间隔推帧（像网络分块到达），返回总时长；避免每帧一次 CDP 往返把测量本身变成负载。
 */
export async function streamFramesInPage(
	page: Page,
	frames: Frame[],
	intervalMs: number,
) {
	await page.evaluate(
		async ({ list, interval }) => {
			const s = (
				window as unknown as {
					__leafStream: {
						controller: ReadableStreamDefaultController<Uint8Array>;
					};
				}
			).__leafStream;
			const encoder = new TextEncoder();
			for (const f of list) {
				s.controller.enqueue(
					encoder.encode(
						`event: ${f.event}\ndata: ${JSON.stringify(f.data)}\n\n`,
					),
				);
				await new Promise((r) => setTimeout(r, interval));
			}
		},
		{ list: frames, interval: intervalMs },
	);
}
