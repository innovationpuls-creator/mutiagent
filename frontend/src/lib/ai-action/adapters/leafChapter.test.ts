import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_INVALID_EVENT } from "../../../api/http";
import {
	type ActionFrame,
	type ActionState,
	EMPTY_ACTION_STATE,
} from "../types";
import {
	LEAF_RESTART_EVENT,
	LEAF_STEPS,
	leafChapterAdapter,
	leafChapterFromSnapshot,
	reduceLeafChapter,
	resetLeafAdapterWarnings,
	VIDEO_SKIPPED_REASON,
} from "./leafChapter";

const CONTRACTS = resolve(__dirname, "../../../../../contracts/sse");
const EXPECTED_DIR = resolve(__dirname, "__fixtures__");
const UPDATE = process.env.UPDATE_EXPECTED === "1";

function readFrames(file: string): ActionFrame[] {
	return readFileSync(resolve(CONTRACTS, file), "utf8")
		.trim()
		.split("\n")
		.map((line) => JSON.parse(line) as ActionFrame);
}

/** 期望文件只记“给人看的”结果：每个单元的状态与原因、终态与提示。 */
function summarize(state: ActionState) {
	return {
		outcome: state.outcome,
		notice: state.notice,
		groups: state.groups,
		units: Object.fromEntries(
			Object.values(state.units).map((unit) => [
				unit.id,
				unit.reason ? `${unit.state} · ${unit.reason}` : unit.state,
			]),
		),
	};
}

const fixtures = readdirSync(CONTRACTS).filter(
	(f) => f.startsWith("leaf-chapter-") && f.endsWith(".jsonl"),
);

describe("CT-2 适配器读完每份共享夹具的结果与期望文件一致", () => {
	it("夹具清单不为空", () => expect(fixtures.length).toBeGreaterThanOrEqual(7));
	for (const file of fixtures) {
		it(file, () => {
			const state = readFrames(file).reduce(
				reduceLeafChapter,
				EMPTY_ACTION_STATE,
			);
			const expectedPath = resolve(
				EXPECTED_DIR,
				file.replace(".jsonl", ".expected.json"),
			);
			if (UPDATE) {
				writeFileSync(
					expectedPath,
					`${JSON.stringify(summarize(state), null, "\t")}\n`,
				);
				return;
			}
			expect(summarize(state)).toEqual(
				JSON.parse(readFileSync(expectedPath, "utf8")),
			);
		});
	}
});

describe("归约语义", () => {
	it("视频不可用记为“跳过”并说人话，不算失败", () => {
		const state = readFrames("leaf-chapter-video-unavailable.jsonl").reduce(
			reduceLeafChapter,
			EMPTY_ACTION_STATE,
		);
		expect(state.units["1.1:video"]).toMatchObject({
			state: "skipped",
			reason: VIDEO_SKIPPED_REASON,
		});
		expect(state.outcome).toBe("succeeded");
	});

	it("重置帧把已有单元退回种子，小节列表不变", () => {
		const done = readFrames("leaf-chapter-generate.jsonl").reduce(
			reduceLeafChapter,
			EMPTY_ACTION_STATE,
		);
		const reset = reduceLeafChapter(done, {
			event: LEAF_RESTART_EVENT,
			data: {},
		});
		expect(reset.groups).toEqual(done.groups);
		expect(Object.keys(reset.units)).toEqual(Object.keys(done.units));
		expect(Object.values(reset.units).every((u) => u.state === "seed")).toBe(
			true,
		);
	});

	it("自动重试成功后，先前失败的单元变为就绪", () => {
		const frames = readFrames("leaf-chapter-retry.jsonl");
		const failedAt = frames.findIndex((f) => f.data.status === "error");
		const mid = frames
			.slice(0, failedAt + 1)
			.reduce(reduceLeafChapter, EMPTY_ACTION_STATE);
		expect(mid.units["1.1:markdown"]?.state).toBe("failed");
		const end = frames.reduce(reduceLeafChapter, EMPTY_ACTION_STATE);
		expect(end.units["1.1:markdown"]?.state).toBe("ready");
	});

	it("无关小节的单元在别的小节变化时保持同一引用", () => {
		const frames = readFrames("leaf-chapter-partial.jsonl");
		let state = EMPTY_ACTION_STATE;
		let before: unknown;
		for (const frame of frames) {
			if (frame.data.section_id === "1.2" && frame.data.status === "error")
				before = state.units["1.1:compose"];
			state = reduceLeafChapter(state, frame);
		}
		expect(before).toBeDefined();
		expect(state.units["1.1:compose"]).toBe(before);
	});

	it("可续跑：暂停、部分失败、可重试的失败；授权过期这类不可重试的不行", () => {
		const resumable = (phase: ActionState["phase"], retryable = true) =>
			leafChapterAdapter.canResume({
				...EMPTY_ACTION_STATE,
				phase,
				notice: { kind: "error", message: "", retryable },
			});
		expect([
			resumable("paused"),
			resumable("partial"),
			resumable("failed"),
		]).toEqual([true, true, true]);
		expect([
			resumable("failed", false),
			resumable("running"),
			resumable("settled"),
		]).toEqual([false, false, false]);
	});
});

describe("CT-6 未知或残缺的帧不崩溃", () => {
	let warn: ReturnType<typeof vi.spyOn>;
	beforeEach(() => {
		resetLeafAdapterWarnings();
		warn = vi.spyOn(console, "warn").mockImplementation(() => {});
	});
	afterEach(() => warn.mockRestore());

	const base = readFrames("leaf-chapter-generate.jsonl")
		.slice(0, 3)
		.reduce(reduceLeafChapter, EMPTY_ACTION_STATE);
	const broken: ActionFrame[] = [
		{ event: "mystery_event", data: {} },
		{
			event: "agent_result",
			data: {
				kind: "course_resource_section",
				phase: "video",
				status: "completed",
			},
		},
		{
			event: "agent_result",
			data: {
				kind: "course_resource_section",
				section_id: "1.1",
				phase: "lyrics",
				status: "completed",
			},
		},
		{
			event: "agent_progress",
			data: {
				kind: "course_resource_section",
				section_id: "1.1",
				phase: "video",
				status: "dancing",
			},
		},
		{
			event: "agent_calling",
			data: { kind: "course_resource_chapter", section_ids: "1.1" },
		},
		{ event: "agent_result", data: { kind: "something_else" } },
		{ event: "generation_completed", data: { outcome: "exploded" } },
	];

	for (const frame of broken) {
		it(`${frame.event} ${JSON.stringify(frame.data)}`, () => {
			expect(() => reduceLeafChapter(base, frame)).not.toThrow();
			expect(reduceLeafChapter(base, frame)).toBe(base);
			expect(warn).toHaveBeenCalledTimes(1);
		});
	}
});

describe("RT-5 快照基线", () => {
	const input = {
		sectionIds: ["1.1", "1.2", "1.3"],
		progress: {
			"1.1": {
				markdown: "completed",
				video: "completed",
				animation: "completed",
				compose: "completed",
			},
			"1.2": { markdown: "completed", video: "completed", animation: "failed" },
		} as const,
		errors: {
			"1.2": {
				phase: "animation",
				message: "小节 1.2 的动画生成失败：动画结构不合格。",
				retryable: true,
			},
		},
		composed: new Set(["1.1"]),
		regenerating: new Set<string>(),
	};

	it("刷新后每个小节每个阶段如实恢复，整体为“已暂停”", () => {
		const state = leafChapterFromSnapshot(input);
		expect(state.phase).toBe("paused");
		expect(state.groups).toEqual(["1.1", "1.2", "1.3"]);
		const table = Object.fromEntries(
			Object.values(state.units).map((u) => [u.id, u.state]),
		);
		expect(table).toMatchObject({
			"1.1:compose": "ready",
			"1.2:markdown": "ready",
			"1.2:animation": "failed",
			"1.2:compose": "seed",
			"1.3:markdown": "seed",
		});
		expect(state.units["1.2:animation"]?.reason).toBe(
			"小节 1.2 的动画生成失败：动画结构不合格。",
		);
	});

	it("每个没拼装的小节都有失败步骤：跑完但有失败，整体为“部分完成”", () => {
		expect(
			leafChapterFromSnapshot({ ...input, sectionIds: ["1.1", "1.2"] }).phase,
		).toBe("partial");
	});

	it("重新生成中途停下：旧讲解还在的小节按检查点算，不当作已完成", () => {
		const composed = new Set(["1.1", "1.2", "1.3"]);
		const paused = leafChapterFromSnapshot({
			...input,
			composed,
			regenerating: new Set(["1.2", "1.3"]),
		});
		expect(paused.phase).toBe("paused");
		expect(paused.units["1.1:compose"]?.state).toBe("ready");
		expect(paused.units["1.2:animation"]?.state).toBe("failed");
		expect(paused.units["1.3:compose"]?.state).toBe("seed");

		// 一个阶段都没跑完就停下，也是“已暂停”，不是“还没生成”。
		const untouched = leafChapterFromSnapshot({
			...input,
			composed,
			sectionIds: ["1.3"],
			regenerating: new Set(["1.3"]),
		});
		expect(untouched.phase).toBe("paused");
	});

	it("全部拼装完成为“已完成”，一无所有为“空闲”", () => {
		expect(
			leafChapterFromSnapshot({ ...input, sectionIds: ["1.1"] }).phase,
		).toBe("settled");
		expect(
			leafChapterFromSnapshot({ ...input, sectionIds: ["1.3"] }).phase,
		).toBe("idle");
		expect(
			Object.keys(
				leafChapterFromSnapshot({ ...input, sectionIds: ["1.3"] }).units,
			),
		).toEqual(LEAF_STEPS.map((step) => `1.3:${step}`));
	});
});

describe("请求：经 L0 读流，失败时抛带中文说明的 ActionRequestError", () => {
	afterEach(() => vi.unstubAllGlobals());

	async function collect(
		params = {
			token: "t",
			courseId: "c 1",
			chapterId: "1",
			mode: "generate" as const,
		},
	) {
		const out: ActionFrame[] = [];
		for await (const frame of leafChapterAdapter.start(
			params,
			new AbortController().signal,
		))
			out.push(frame);
		return out;
	}

	it("POST 到专用接口，带 mode，逐帧产出已解析的 JSON", async () => {
		const body = readFileSync(
			resolve(CONTRACTS, "leaf-chapter-busy.jsonl"),
			"utf8",
		)
			.trim()
			.split("\n")
			.map((line) => {
				const { event, data } = JSON.parse(line) as ActionFrame;
				return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
			})
			.join(": keep-alive\n\n");
		const fetchMock = vi.fn(async () => new Response(body, { status: 200 }));
		vi.stubGlobal("fetch", fetchMock);
		const frames = await collect();
		expect(frames).toEqual(readFrames("leaf-chapter-busy.jsonl"));
		const [url, init] = fetchMock.mock.calls[0] as unknown as [
			string,
			RequestInit,
		];
		expect(url).toMatch(/\/api\/leaf\/courses\/c%201\/chapters\/1\/generate$/);
		expect(JSON.parse(String(init.body))).toEqual({ mode: "generate" });
	});

	it("侧重点随 regenerate 一起发送", async () => {
		const fetchMock = vi.fn(async () => new Response("", { status: 200 }));
		vi.stubGlobal("fetch", fetchMock);
		await collect({
			token: "t",
			courseId: "c",
			chapterId: "1",
			mode: "regenerate",
			focus: "多举例",
		} as never);
		const [, init] = fetchMock.mock.calls[0] as unknown as [
			string,
			RequestInit,
		];
		expect(JSON.parse(String(init.body))).toEqual({
			mode: "regenerate",
			focus: "多举例",
		});
	});

	function streamOf(file: string) {
		const body = readFileSync(resolve(CONTRACTS, file), "utf8")
			.trim()
			.split("\n")
			.map((line) => {
				const frame = JSON.parse(line) as ActionFrame;
				return `event: ${frame.event}\ndata: ${JSON.stringify(frame.data)}\n\n`;
			})
			.join("");
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => new Response(body, { status: 200 })),
		);
	}

	const regenerate = {
		token: "t",
		courseId: "c",
		chapterId: "1",
		mode: "regenerate",
	} as never;

	it("重新生成：服务端开跑时先发一次本地重置帧，进度从零数起", async () => {
		streamOf("leaf-chapter-generate.jsonl");
		const frames = await collect(regenerate);
		const events = frames.map((frame) => frame.event);
		expect(events.filter((event) => event === LEAF_RESTART_EVENT)).toHaveLength(
			1,
		);
		expect(events.indexOf(LEAF_RESTART_EVENT)).toBe(
			events.indexOf("agent_calling") - 1,
		);
	});

	it("重新生成被拒（忙）时不重置，旧进度原样保留", async () => {
		streamOf("leaf-chapter-busy.jsonl");
		const frames = await collect(regenerate);
		expect(frames.some((frame) => frame.event === LEAF_RESTART_EVENT)).toBe(
			false,
		);
	});

	it("首次生成不发重置帧", async () => {
		streamOf("leaf-chapter-generate.jsonl");
		const frames = await collect();
		expect(frames.some((frame) => frame.event === LEAF_RESTART_EVENT)).toBe(
			false,
		);
	});

	it("非 2xx：读出后端 detail、错误码与建议动作", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(
				async () =>
					new Response(
						JSON.stringify({
							detail: "尚未配置可用的个人模型",
							error_code: "MODEL_NOT_CONFIGURED",
							action: "open_model_settings",
						}),
						{
							status: 428,
						},
					),
			),
		);
		await expect(collect()).rejects.toMatchObject({
			name: "ActionRequestError",
			message: "尚未配置可用的个人模型",
			status: 428,
			code: "MODEL_NOT_CONFIGURED",
			action: "open_model_settings",
		});
	});

	it.each([
		[401, { detail: "无效的认证凭证", error_code: "AUTH_INVALID" }, 1],
		[403, { detail: "账号已被禁用", error_code: "ACCOUNT_DISABLED" }, 1],
		[428, { detail: "尚未配置", error_code: "MODEL_NOT_CONFIGURED" }, 0],
	])("%i：登录失效或账号禁用时通知退出登录，其他错误不通知", async (status, body, times) => {
		const authInvalid = vi.fn();
		window.addEventListener(AUTH_INVALID_EVENT, authInvalid);
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => new Response(JSON.stringify(body), { status })),
		);
		await expect(collect()).rejects.toMatchObject({
			message: body.detail,
			status,
		});
		window.removeEventListener(AUTH_INVALID_EVENT, authInvalid);
		expect(authInvalid).toHaveBeenCalledTimes(times);
	});

	it("非 2xx 且没有可读说明时给出通用中文提示", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => new Response("oops", { status: 502 })),
		);
		await expect(collect()).rejects.toMatchObject({
			message: "这次没能发起生成，请稍后再试。",
			status: 502,
		});
	});
});
