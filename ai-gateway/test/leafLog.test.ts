import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";
import { checkAgainstFixtures, type Frame } from "../src/leaf/contractCheck.js";

const DIR = new URL("../../contracts/sse/", import.meta.url);
const read = (name: string): Frame[] =>
	readFileSync(new URL(name, DIR), "utf8")
		.trim()
		.split("\n")
		.map((line) => JSON.parse(line) as Frame);
const fixtures = readdirSync(DIR)
	.filter((f) => f.startsWith("leaf-chapter-") && f.endsWith(".jsonl"))
	.flatMap(read);

describe("RW-2 走查日志与夹具比较", () => {
	it("每份夹具自身都能通过（比较器不误报）", () => {
		for (const file of readdirSync(DIR).filter((f) => f.startsWith("leaf-chapter-") && f.endsWith(".jsonl"))) {
			expect(checkAgainstFixtures(read(file), fixtures), file).toEqual([]);
		}
	});

	it("编号和文案不同的真实章节只要形状一致就通过", () => {
		const real = read("leaf-chapter-generate.jsonl").map((f) => ({
			event: f.event,
			data: {
				...f.data,
				...(f.data.course_id ? { course_id: "year_3_course_9" } : {}),
				...(typeof f.data.message === "string" ? { message: "真实模型的说明文字" } : {}),
			},
		}));
		expect(checkAgainstFixtures(real, fixtures)).toEqual([]);
	});

	it("新字段、阶段顺序错误、缺终止帧都会被指出", () => {
		const frames = read("leaf-chapter-generate.jsonl");
		const extra = frames.map((f, i) => (i === 1 ? { ...f, data: { ...f.data, surprise: 1 } } : f));
		expect(checkAgainstFixtures(extra, fixtures).join()).toContain("第 2 帧的形状不在夹具里");
		const composeFirst: Frame[] = [
			{ event: "agent_result", data: { ...frames[3]?.data, phase: "compose", section_id: "9.9" } },
			...frames,
		];
		expect(checkAgainstFixtures(composeFirst, fixtures).join()).toContain("9.9: 文案未完成就拼装");
		expect(checkAgainstFixtures(frames.slice(0, -1), fixtures).join()).toContain("终止帧");
	});
});

describe("LEAF_SSE_LOG_DIR", () => {
	it("只在开发环境生效", () => {
		const dir = mkdtempSync(join(tmpdir(), "leaf-log-"));
		expect(loadConfig({ LEAF_SSE_LOG_DIR: dir }, () => {}).leafSseLogDir).toBe(dir);
		expect(
			loadConfig(
				{
					APP_ENV: "production",
					LEAF_SSE_LOG_DIR: dir,
					JWT_SECRET: "a-real-secret",
					INTERNAL_API_TOKEN: "a-real-token",
					PYTHON_BACKEND_URL: "http://backend",
				},
				() => {},
			).leafSseLogDir,
		).toBeUndefined();
	});
});
