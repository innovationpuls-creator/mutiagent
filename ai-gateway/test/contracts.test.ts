/**
 * CT-1 / CT-3 / CT-4（docs/ui-design/13 §2）：章节生成接口的共享契约。
 *
 * 每个场景用脚本模型真实跑一遍网关接口，把输出与 contracts/sse/leaf-chapter-<场景>.jsonl 逐条比对。
 * 同一小节（或整章）内的帧顺序必须完全一致；不同小节并发交错的先后不比，因为前端按单元归约、与交错无关。
 * 重新生成夹具：UPDATE_CONTRACTS=1 npx vitest run test/contracts.test.ts
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { modelOAuthExpired } from "../src/errors.js";
import { errorPayload } from "../src/leaf/routes.js";
import { CHAT_USER, parseSse, type SseFrame, setupChatHarness } from "./chatHarness.js";
import { SECTION_BRIEFS, signToken, testConfig } from "./helpers.js";

const h = setupChatHarness();
const DIR = new URL("../../contracts/sse/", import.meta.url);
const UPDATE = process.env.UPDATE_CONTRACTS === "1";
const DOC = "## 学习目标\n- 能解释概念\n\n## 核心概念\n正文";
const HTML = "<div class='section-animation'>demo</div>";
const VIDEO = "https://www.bilibili.com/video/BV1xx411c7mD";
const WEB = { webSearchBaseUrl: "https://search.test", webSearchApiKey: "k" };
/** 手写夹具：无法用脚本模型稳定复现的终态。 */
const HANDWRITTEN = new Set(["leaf-chapter-oauth-expired.jsonl"]);

interface ScriptOptions {
	badMarkdown?: Record<string, number>;
}

function scriptModel(opts: ScriptOptions = {}) {
	const bad = { ...(opts.badMarkdown ?? {}) };
	h.primary.respond = (body) => {
		const names = (body.tools ?? []).map((t: any) => t.function.name as string);
		const sent = JSON.stringify(body.messages);
		if (names.includes("submit_videos")) {
			if (!sent.includes("web_search")) return { tool: "web_search", args: { query: "概念 site:bilibili.com/video" } };
			if (!sent.includes("时间复杂度入门讲解")) return { tool: "verify_video", args: { url: VIDEO } };
			return { tool: "submit_videos", args: { videos: [{ brief_id: "v1", url: VIDEO }] } };
		}
		if (names.includes("submit_section_markdown")) {
			const sid = /小节 ([\d.]+)/.exec(sent)?.[1] ?? "?";
			if ((bad[sid] ?? 0) > 0) {
				bad[sid] = (bad[sid] ?? 0) - 1;
				return { tool: "submit_section_markdown", args: { markdown: "只有一句话", ...SECTION_BRIEFS } };
			}
			return { tool: "submit_section_markdown", args: { markdown: DOC, ...SECTION_BRIEFS } };
		}
		if (names.includes("submit_section_animations")) {
			return { tool: "submit_section_animations", args: { animations: [{ animation_id: "anim_1", title: "演示", html: HTML }] } };
		}
		return { text: "（未预期的调用）" };
	};
}

interface Scenario {
	file: string;
	web?: boolean;
	arrange?: () => void;
	script?: ScriptOptions;
}

const SCENARIOS: Scenario[] = [
	{ file: "leaf-chapter-generate.jsonl", web: true },
	{ file: "leaf-chapter-video-unavailable.jsonl", web: false },
	{ file: "leaf-chapter-retry.jsonl", web: true, script: { badMarkdown: { "1.1": 3 } } },
	{ file: "leaf-chapter-partial.jsonl", web: true, arrange: () => h.backend.resource.animationBroken.add("1.2") },
	{
		file: "leaf-chapter-failed.jsonl",
		web: true,
		arrange: () => {
			h.backend.resource.animationBroken.add("1.1");
			h.backend.resource.animationBroken.add("1.2");
		},
	},
	{
		file: "leaf-chapter-resume.jsonl",
		web: true,
		arrange: () => {
			h.backend.resource.checkpoints.set("1.1", { markdown: "completed", video: "completed", animation: "completed" });
			h.backend.resource.checkpoints.set("1.2", { markdown: "completed" });
		},
	},
	{ file: "leaf-chapter-busy.jsonl", arrange: () => (h.backend.resource.locked = true) },
	{
		file: "leaf-chapter-needs-focus.jsonl",
		arrange: () => (h.backend.resource.prepareOverride = { status: "needs_focus", chapter_section_id: "1" } as never),
	},
	{
		file: "leaf-chapter-refused.jsonl",
		arrange: () => (h.backend.resource.prepareOverride = { status: "refused", message: "通过章节测验后会开放下一章内容生成。" } as never),
	},
];

const FREE_TEXT = new Set(["message", "reason", "label"]);

/** 去掉自由文本后的可比形状；数组里的对象也一并规整。 */
function shape(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(shape);
	if (value && typeof value === "object") {
		return Object.fromEntries(
			Object.entries(value as Record<string, unknown>)
				.filter(([key]) => !FREE_TEXT.has(key))
				.sort(([a], [b]) => a.localeCompare(b))
				.map(([key, v]) => [key, shape(v)]),
		);
	}
	return value;
}

/** 视频和动画同时进行，谁先完成不固定，所以各自成列比对；其余步骤有先后，按小节比对。 */
const PARALLEL_PHASES = new Set(["video", "animation"]);

function byUnit(frames: SseFrame[]): Record<string, unknown[]> {
	const groups: Record<string, unknown[]> = {};
	for (const frame of frames) {
		const { section_id: sectionId, phase } = frame.data;
		const lane = PARALLEL_PHASES.has(String(phase)) ? `:${phase}` : "";
		const key = typeof sectionId === "string" ? `section:${sectionId}${lane}` : "chapter";
		const list = groups[key] ?? [];
		list.push({ event: frame.event, data: shape(frame.data) });
		groups[key] = list;
	}
	return groups;
}

/** 拆列比对后仍要守住的先后：文案 → 视频和动画 → 拼装（自动重试会再走一轮，只看拼装前最后一轮）。 */
function expectPhaseOrder(frames: SseFrame[]): void {
	for (const [index, frame] of frames.entries()) {
		if (frame.data.phase !== "compose") continue;
		const before = frames.slice(0, index).filter((f) => f.data.section_id === frame.data.section_id);
		for (const phase of ["markdown", "video", "animation"]) {
			const last = before.filter((f) => f.data.phase === phase).at(-1);
			expect(last?.event, `${String(frame.data.section_id)} 拼装前 ${phase} 应已结束`).toBe("agent_result");
		}
	}
}

function readFixture(file: string): SseFrame[] {
	return readFileSync(new URL(file, DIR), "utf8")
		.trim()
		.split("\n")
		.map((line) => JSON.parse(line) as SseFrame);
}

async function runScenario(scenario: Scenario): Promise<SseFrame[]> {
	h.backend.resource.sections = ["1.1", "1.2"];
	if (scenario.web) h.app = createApp({ config: testConfig(WEB), backend: h.backend, logSink: () => {} });
	scenario.arrange?.();
	scriptModel(scenario.script);
	const response = await h.app.request("/api/leaf/courses/course-os/chapters/1/generate", {
		method: "POST",
		headers: { "Content-Type": "application/json", Authorization: `Bearer ${await signToken(CHAT_USER)}` },
		body: "{}",
	});
	expect(response.status).toBe(200);
	return parseSse(await response.text());
}

describe("CT-1 网关输出与共享夹具逐条一致", () => {
	const realFetch = globalThis.fetch;
	beforeEach(() => {
		h.reset();
		vi.stubGlobal("fetch", async (input: any, init?: any) => {
			const url = String(input?.url ?? input);
			if (!url.startsWith("https://search.test")) return realFetch(input, init);
			return new Response(JSON.stringify({ results: [{ title: "时间复杂度", url: VIDEO, summary: "讲解" }] }), { status: 200 });
		});
	});
	afterEach(() => vi.unstubAllGlobals());

	for (const scenario of SCENARIOS) {
		it(scenario.file, async () => {
			const frames = await runScenario(scenario);
			if (UPDATE) {
				writeFileSync(new URL(scenario.file, DIR), `${frames.map((f) => JSON.stringify(f)).join("\n")}\n`);
				return;
			}
			const fixture = readFixture(scenario.file);
			expect(byUnit(frames)).toEqual(byUnit(fixture));
			expectPhaseOrder(frames);
			expect(frames.at(-1)).toEqual(fixture.at(-1));
		});
	}
});

describe("CT-3 / CT-4 夹具覆盖", () => {
	const fixtures = readdirSync(DIR).filter((f) => f.startsWith("leaf-chapter-") && f.endsWith(".jsonl"));
	const all = fixtures.flatMap(readFixture);

	it("CT-4 每个场景都有夹具，手写夹具单独登记", () => {
		const expected = new Set([...SCENARIOS.map((s) => s.file), ...HANDWRITTEN]);
		expect(new Set(fixtures)).toEqual(expected);
		expect(fixtures.length).toBeGreaterThanOrEqual(7);
	});

	it("手写的授权过期终态与网关 errorPayload 的输出一致", () => {
		const last = readFixture("leaf-chapter-oauth-expired.jsonl").at(-1);
		expect(last).toEqual({ event: "generation_error", data: errorPayload(modelOAuthExpired("openai-codex")) });
	});

	it("CT-3 资源智能体能发出的每种 事件 × phase × status 组合都出现在夹具里", () => {
		const source = readFileSync(new URL("../src/chat/resourceAgent.ts", import.meta.url), "utf8");
		const literal = [...source.matchAll(/phaseEvent\(\s*section,\s*"(\w+)",\s*"(\w+)"/g)].map(([, phase, status]) => ({ phase, status }));
		// 失败事件的 phase 来自 SectionStageError（未知异常按文案阶段记）。
		const errorPhases = new Set(["markdown", ...[...source.matchAll(/new SectionStageError\("(\w+)"/g)].map(([, p]) => p)]);
		expect(source).toMatch(/phaseEvent\(section, phase, "error"/);
		const required = [...literal, ...[...errorPhases].map((phase) => ({ phase, status: "error" }))].map(({ phase, status }) =>
			[status === "running" ? "agent_progress" : "agent_result", phase, status].join("|"),
		);
		const seen = new Set(
			all.filter((f) => f.data.kind === "course_resource_section").map((f) => [f.event, f.data.phase, f.data.status].join("|")),
		);
		const missing = [...new Set(required)].filter((combo) => !seen.has(combo));
		expect(missing).toEqual([]);
		for (const outcome of ["completed", "failed", "busy", "needs_focus", "refused"]) {
			expect(all.some((f) => f.event === "generation_completed" && f.data.outcome === outcome), outcome).toBe(true);
		}
		expect(all.some((f) => f.event === "generation_error")).toBe(true);
	});
});
