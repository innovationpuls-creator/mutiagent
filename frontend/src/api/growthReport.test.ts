import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { streamGrowthReport } from "./growthReport";

const report = {
	overview: "学习表现待验证",
	generated_at: "2026-09-05T00:00:00Z",
	coverage: "无测验记录",
	stats: { passed_chapters: 0, tested_chapters: 0, attempts: 0 },
	strengths: [],
	improvements: [],
	actions: [],
	evidence: [],
};
function respond(chunks: string[]) {
	const bytes = new TextEncoder().encode(chunks.join(""));
	vi.stubGlobal(
		"fetch",
		vi.fn().mockResolvedValue(
			new Response(
				new ReadableStream({
					start(controller) {
						for (let i = 0; i < bytes.length; i += 7)
							controller.enqueue(bytes.slice(i, i + 7));
						controller.close();
					},
				}),
			),
		),
	);
}
afterEach(() => vi.unstubAllGlobals());
describe("growth report stream", () => {
	it("decodes split UTF-8, CRLF and stage events", async () => {
		respond([
			'event: report_stage\r\ndata: {"stage":"writing"}\r\n\r\n',
			`event: report_completed\r\ndata: ${JSON.stringify(report)}\r\n\r\n`,
		]);
		const onFrame = vi.fn();
		expect(
			await streamGrowthReport("token", new AbortController().signal, onFrame),
		).toEqual(report);
		// 每一帧都交给运行时；完成帧只在报告通过校验后才交出（正文由页面持有）。
		expect(onFrame.mock.calls.map(([f]) => f)).toEqual([
			{ event: "report_stage", data: { stage: "writing" } },
			{ event: "report_completed", data: {} },
		]);
	});
	it("CT：网关真实输出（共享契约夹具）能被解析成完整报告", async () => {
		const file = resolve(
			__dirname,
			"../../../contracts/sse/canopy-report-pass.jsonl",
		);
		const frames = readFileSync(file, "utf8")
			.trim()
			.split("\n")
			.map((line) => JSON.parse(line) as { event: string; data: unknown });
		respond(
			frames.map(
				(f) => `event: ${f.event}\ndata: ${JSON.stringify(f.data)}\n\n`,
			),
		);
		const parsed = await streamGrowthReport(
			"token",
			new AbortController().signal,
			vi.fn(),
		);
		expect(parsed.stats.passed_chapters).toBeGreaterThanOrEqual(0);
		expect(parsed.coverage).toBeTruthy();
	});
	it("rejects a truncated stream", async () => {
		respond(['event: report_stage\ndata: {"stage":"analyzing"}\n\n']);
		await expect(
			streamGrowthReport("token", new AbortController().signal, vi.fn()),
		).rejects.toThrow("中断");
	});
	it("rejects invalid completed data without reporting success", async () => {
		respond(["event: report_completed\ndata: {}\n\n"]);
		const onFrame = vi.fn();
		await expect(
			streamGrowthReport("token", new AbortController().signal, onFrame),
		).rejects.toThrow("格式");
		expect(onFrame).not.toHaveBeenCalled();
	});
	it("surfaces a server generation error", async () => {
		respond(['event: report_error\ndata: {"message":"暂时不可用"}\n\n']);
		await expect(
			streamGrowthReport("token", new AbortController().signal, vi.fn()),
		).rejects.toThrow("暂时不可用");
	});
});
