import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { CHAT_USER, parseSse, setupChatHarness } from "./chatHarness.js";
import { SECTION_BRIEFS, signToken, testConfig } from "./helpers.js";

const h = setupChatHarness();
beforeEach(() => {
	h.reset();
	scriptModel();
});

const DOC = "## 学习目标\n- 能解释概念\n\n## 核心概念\n正文";
const HTML = "<div class='section-animation'>demo</div>";
const URL_PATH = "/api/leaf/courses/course-os/chapters/1/generate";

function scriptModel() {
	h.primary.respond = (body) => {
		const names = (body.tools ?? []).map((t: any) => t.function.name as string);
		if (names.includes("submit_section_markdown")) return { tool: "submit_section_markdown", args: { markdown: DOC, ...SECTION_BRIEFS } };
		if (names.includes("submit_section_animations")) {
			return { tool: "submit_section_animations", args: { animations: [{ animation_id: "anim_1", title: "演示", html: HTML }] } };
		}
		if (names.includes("submit_videos")) {
			return h.backend.resource.videoMode === "unavailable"
				? { tool: "submit_videos", args: { videos: [], unavailable_reason: "没有合适的视频" } }
				: { tool: "submit_videos", args: { videos: [{ brief_id: "v1", url: "https://www.bilibili.com/video/BV1xx411c7mD" }] } };
		}
		return { text: "（未预期的调用）" };
	};
}

async function post(body: unknown = {}, opts: { token?: string | null; path?: string } = {}) {
	const token = opts.token === undefined ? await signToken(CHAT_USER) : opts.token;
	return h.app.request(opts.path ?? URL_PATH, {
		method: "POST",
		headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
		body: JSON.stringify(body),
	});
}

async function run(body: unknown = {}) {
	const response = await post(body);
	const text = await response.text();
	return { status: response.status, frames: parseSse(text) };
}

describe("POST /api/leaf/courses/:course/chapters/:chapter/generate", () => {
	it("requires a token and validates the body", async () => {
		expect((await post({}, { token: null })).status).toBe(401);
		expect((await post({ mode: "rewrite" })).status).toBe(422);
		expect((await post({ focus: "长".repeat(2001) })).status).toBe(422);
		expect(h.backend.resource.prepares).toEqual([]);
	});

	it("streams per-section phases and ends with one typed completion frame", async () => {
		const { status, frames } = await run();
		expect(status).toBe(200);
		const names = new Set(frames.map((f) => f.event));
		expect(names.has("session_started")).toBe(false);
		expect(names.has("text_chunk")).toBe(false);
		for (const section of ["1.1", "1.2", "1.3"]) {
			const compose = frames.find((f) => f.event === "agent_result" && f.data.section_id === section && f.data.phase === "compose");
			expect(compose?.data).toMatchObject({ kind: "course_resource_section", status: "completed", chapter_section_id: "1" });
		}
		const last = frames.at(-1);
		expect(last?.event).toBe("generation_completed");
		expect(last?.data).toMatchObject({ outcome: "completed", chapter_section_id: "1", succeeded: ["1.1", "1.2", "1.3"], failed: [] });
		expect(h.backend.resource.prepares).toEqual([{ chapterRef: "1", mode: "generate" }]);
		expect(h.backend.resource.finishes).toEqual([{ chapterId: "1", succeeded: ["1.1", "1.2", "1.3"], leaseId: "lease-1" }]);
	});

	it("passes the regeneration focus to every section", async () => {
		h.backend.resource.prepareOverride = null;
		await run({ mode: "regenerate", focus: "多一些代码例子" });
		expect(h.backend.resource.prepares).toEqual([{ chapterRef: "1", mode: "regenerate", focus: "多一些代码例子" }]);
		expect(new Set(h.backend.resource.markdownFocus)).toEqual(new Set(["多一些代码例子"]));
	});

	it("hands the focus over before any section runs, so a resume can keep it", async () => {
		h.backend.resource.prepareOverride = null;
		const prepare = vi.spyOn(h.backend, "prepareResourceGeneration");
		await run({ mode: "regenerate", focus: "多一些代码例子" });
		expect(prepare.mock.calls[0]?.slice(3)).toEqual(["regenerate", "多一些代码例子", false]);
		prepare.mockRestore();
	});

	it("reports busy and needs_focus as outcomes, not errors", async () => {
		h.backend.resource.locked = true;
		let { frames } = await run();
		expect(frames.at(-1)).toMatchObject({ event: "generation_completed", data: { outcome: "busy" } });
		h.backend.resource.locked = false;
		h.backend.resource.prepareOverride = { status: "needs_focus", chapter_section_id: "1" } as never;
		({ frames } = await run());
		expect(frames.at(-1)).toMatchObject({ event: "generation_completed", data: { outcome: "needs_focus", chapter_section_id: "1" } });
	});

	it("closing the stream aborts the run and releases the chapter lock", async () => {
		h.backend.resource.markdownDelayMs = { "1.1": 400, "1.2": 400, "1.3": 400 };
		const response = await post();
		const reader = (response.body as ReadableStream<Uint8Array>).getReader();
		await reader.read();
		await reader.cancel();
		const deadline = Date.now() + 3000;
		while (h.backend.resource.locked && Date.now() < deadline) await new Promise((r) => setTimeout(r, 20));
		expect(h.backend.resource.locked).toBe(false);
		expect(h.backend.resource.saves.filter((s: any) => s.phase === "compose")).toEqual([]);
	});


	it("LEAF_SSE_LOG_DIR 打开时把发给页面的每一帧原样写进 jsonl（走查用）", async () => {
		const dir = mkdtempSync(join(tmpdir(), "leaf-frames-"));
		h.app = createApp({ config: testConfig({ leafSseLogDir: dir }), backend: h.backend, logSink: () => {} });
		const { frames } = await run();
		const [file] = readdirSync(dir);
		expect(file).toMatch(/^leaf-course-os-1-\d+\.jsonl$/);
		const logged = readFileSync(join(dir, file ?? ""), "utf8")
			.trim()
			.split("\n")
			.map((line) => JSON.parse(line));
		expect(logged.map((f) => f.event)).toEqual(frames.map((f) => f.event));
		expect(logged.at(-1)).toEqual({ event: frames.at(-1)?.event, data: frames.at(-1)?.data });
	});
});
