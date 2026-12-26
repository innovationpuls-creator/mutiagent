import { execFile, execFileSync } from "node:child_process";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { createModels } from "@earendil-works/pi-ai";
import { type FauxResponseStep, fauxAssistantMessage, fauxProvider, fauxToolCall } from "@earendil-works/pi-ai/providers/faux";
import { describe, expect, it } from "vitest";
import { groupDigest } from "../evals/textbook-agent/evaluate.js";
import { GROUPS, submitTool, systemPrompt } from "../evals/textbook-agent/groups.js";
import type { Library } from "../evals/textbook-agent/library.js";
import { type Job, RunLog, type RunConfig, execute, planJobs, waitMs } from "../evals/textbook-agent/plan.js";
import { AttemptFailed, type EvalQuery, type RunRecord, errorKind, redact, runQuery } from "../evals/textbook-agent/runner.js";
import { NAVIGATION_RULE } from "../src/chat/textbookNavigation.js";
import { BackendBusinessError } from "../src/errors.js";

/** Scripted replies check the harness only; they say nothing about any model. */
const QUERY: EvalQuery = { id: "q1", type: "concept", text: "二叉树" };
const LONG_TEXT = "textbook sentence that must never reach the log. ".repeat(40);
const SECTIONS = [
	{ section_id: "s1", title: "One" },
	{ section_id: "s2", title: "Two" },
];
const BOOK = { textbook_id: "tb", title: "Trees", tags: [], section_count: 2 };
const [B, E] = [GROUPS[0]!, GROUPS[1]!];

function fakeLibrary(searchMode: "vector" | "full_text" = "vector"): Library {
	return {
		outline: async (id) => (id === "tb" ? { textbook_id: "tb", title: "Trees", sections: SECTIONS, total: 2, offset: 0 } : undefined),
		backend: {
			listPublishedTextbooks: async () => ({ textbooks: [BOOK], total: 1, offset: 0, published_total: 1, unfiltered_fallback: false }),
			openTextbook: async () => {
				throw new BackendBusinessError(404, "教材不存在。");
			},
			openChapter: async () => {
				throw new Error("connection refused");
			},
			readSection: async (textbook_id, section_id) => ({
				textbook_id,
				textbook_title: "Trees",
				section_id,
				title: "One",
				chapter: 1,
				text: LONG_TEXT,
				total_chars: LONG_TEXT.length,
				offset: 0,
			}),
			searchSections: async () => ({
				mode: searchMode,
				results: [
					{ textbook_id: "tb", textbook_title: "Trees", chapter: 1, chapter_label: "第 1 章", section_id: "s2", section_title: "Two", snippet: LONG_TEXT, score: 1 },
				],
				published_total: 1,
				searchable_total: 1,
			}),
		},
	};
}

const call = (name: string, args: Parameters<typeof fauxToolCall>[1]) => fauxAssistantMessage(fauxToolCall(name, args), { stopReason: "toolUse" });
const submit = (...ids: string[]) => call("submit_sections", { sections: ids.map((section_id) => ({ textbook_id: "tb", section_id })) });
const failure = (errorMessage: string) => fauxAssistantMessage("", { stopReason: "error", errorMessage });

async function run(group: typeof B, responses: FauxResponseStep[], library = fakeLibrary()) {
	const faux = fauxProvider({ models: [{ id: "scripted", reasoning: true }] });
	const models = createModels();
	models.setProvider(faux.provider);
	const reasoning: unknown[] = [];
	faux.setResponses(
		responses.map((response) => (context, options, state, model) => {
			reasoning.push(options?.reasoning);
			return typeof response === "function" ? response(context, options, state, model) : response;
		}),
	);
	const record = await runQuery({ group, query: QUERY, repeat: 1, library, evalModel: { models, model: faux.getModel(), thinking: "medium" } });
	return { record, reasoning };
}

describe("the two groups", () => {
	it("E is the shipped rule, tools and turn limit; B keeps the old ones", () => {
		const names = (group: typeof B) => group.tools(fakeLibrary(), { outlines: new Map(), rejected: 0 }).map((tool) => tool.name);
		expect(names(B)).toEqual(["list_textbooks", "get_textbook_outline"]);
		expect(names(E)).toEqual(["list_textbooks", "open_textbook", "open_chapter", "read_section", "search_sections"]);
		expect([B.maxTurns, E.maxTurns]).toEqual([8, 16]);
		expect(systemPrompt(E)).toContain(`1. ${NAVIGATION_RULE}。最后调用 submit_sections 提交。`);
		expect(systemPrompt(B).split("\n").slice(2)).toEqual(systemPrompt(E).split("\n").slice(2));
	});

	it("fingerprints each group's prompt and tools for the log", () => {
		const [b, e] = [B, E].map((group) => groupDigest(group, fakeLibrary()));
		expect(b).toMatch(/^[0-9a-f]{64}$/);
		expect(e).not.toBe(b);
		expect(groupDigest(E, fakeLibrary())).toBe(e);
	});

	const main = "64b4771:ai-gateway/src/chat/intakeAgent.ts";
	const show = () => execFileSync("git", ["show", main], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
	const hasMain = (() => {
		try {
			return Boolean(show());
		} catch {
			return false;
		}
	})();

	// A shallow clone has no history to compare with.
	it.skipIf(!hasMain)("B's prompt sentence and tool descriptions are word for word those of 64b4771", () => {
		const source = show();
		expect(source).toContain(`${B.howToFind}最后调用 propose_or_revise_draft`);
		for (const tool of B.tools(fakeLibrary(), { outlines: new Map(), rejected: 0 })) {
			expect(source).toContain(`"${tool.description}"`);
		}
	});

	it("only accepts sections the model was shown, then drops what stays unseen", async () => {
		const session = { outlines: new Map([["tb", { textbook_id: "tb", title: "Trees", sections: [SECTIONS[0]!] }]]), rejected: 0 };
		const tool = submitTool(session);
		const sections = { sections: [{ textbook_id: "tb", section_id: "s9" }, { textbook_id: "tb", section_id: "s1" }] };
		for (let attempt = 0; attempt < 2; attempt++) expect(JSON.stringify(await tool.execute("id", sections))).toContain("s9");
		await tool.execute("id", sections);
		expect(session).toMatchObject({ rejected: 2, submitted: [{ textbook_id: "tb", section_id: "s1" }] });
	});
});

describe("one run", () => {
	it("B browses the catalog and records usage and steps", async () => {
		const { record, reasoning } = await run(B, [call("list_textbooks", {}), call("get_textbook_outline", { textbook_id: "tb" }), submit("s2")]);
		expect(record).toMatchObject({ status: "submitted", selected: [{ textbook_id: "tb", section_id: "s2" }] });
		expect(record.steps.map((step) => [step.turn, step.tool])).toEqual([
			[1, "list_textbooks"],
			[2, "get_textbook_outline"],
			[3, "submit_sections"],
		]);
		expect(record.turns).toHaveLength(3);
		expect(record.turns.every((turn) => turn.input + turn.cache_read + turn.cache_write > 0)).toBe(true);
		// The product loop asks for "off"; the evaluation overrides it on every call.
		expect(reasoning).toEqual(["medium", "medium", "medium"]);
	});

	it("E may submit what a search or a read showed, and keeps textbook text out of the log", async () => {
		const { record } = await run(E, [
			call("search_sections", { query: "tree ".repeat(100) }),
			call("read_section", { textbook_id: "tb", section_id: "s1" }),
			submit("s1", "s2"),
		]);
		expect(record.selected.map((section) => section.section_id)).toEqual(["s1", "s2"]);
		expect(JSON.stringify(record)).not.toContain("must never reach the log");
		expect((record.steps[0]!.args as { query: string }).query).toHaveLength(200);
	});

	it("stops at the group's turn limit without a result", async () => {
		const { record } = await run(B, Array.from({ length: 9 }, () => call("list_textbooks", {})));
		expect(record).toMatchObject({ status: "not_submitted", selected: [] });
		expect(record.turns).toHaveLength(8);
	});

	it("counts an ordinary model error as a failed run, with secrets removed", async () => {
		const { record } = await run(E, [failure("response failed: eyJhbGciOi.eyJzdWIiOi.c2lnbmF0dXJl")]);
		expect(record).toMatchObject({ status: "model_error", error: "response failed: [redacted]" });
	});

	it("does not score transport errors, rate limits or a broken library", async () => {
		await expect(run(E, [failure("429 Too Many Requests")])).rejects.toMatchObject({ kind: "rate_limit" });
		await expect(run(E, [failure("fetch failed")])).rejects.toMatchObject({ kind: "transport" });
		await expect(run(E, [failure("401 Unauthorized")])).rejects.toMatchObject({ kind: "fatal" });
		// The product tool turns a degraded search into ordinary text; the run must still not count.
		await expect(run(E, [call("search_sections", { query: "tree" }), submit("s2")], fakeLibrary("full_text"))).rejects.toThrow("全文检索");
		await expect(run(E, [call("open_chapter", { textbook_id: "tb", chapter: 1 }), submit()])).rejects.toThrow("connection refused");
		// A textbook id the model made up is an ordinary tool error.
		const { record } = await run(E, [call("open_textbook", { textbook_id: "nope" }), submit()]);
		expect(record.status).toBe("submitted");
	});

	it("tells error messages apart", () => {
		expect(errorKind("You have hit your ChatGPT usage limit (plus plan). Try again in ~5 min.")).toBe("rate_limit");
		expect(errorKind("503 upstream")).toBe("transport");
		expect(errorKind("<html>502 Bad Gateway</html>")).toBe("transport");
		expect(errorKind("The model `x` does not exist or you do not have access to it.")).toBe("fatal");
		expect(errorKind("401 Provided authentication token is expired.")).toBe("fatal");
		expect(errorKind("OAuth token refresh failed")).toBe("fatal");
		expect(errorKind("context_length_exceeded")).toBe("model");
		expect(redact("Bearer abcdefghijklmnop")).toBe("[redacted]");
		expect(waitMs("rate_limit", "Try again in ~5 min.", 1)).toBe(305_000);
		expect([1, 2, 10].map((retry) => waitMs("rate_limit", "429", retry))).toEqual([60_000, 120_000, 900_000]);
	});
});

const QUERIES = Array.from({ length: 165 }, (_, index) => ({ id: `q${index}`, type: "concept", text: "?" }));
const CONFIG = { provider: "p", model: "m", queries_sha256: "1", head: "a" } as RunConfig;

const record = (job: Job, status: RunRecord["status"] = "submitted"): Omit<RunRecord, "attempts"> => ({
	type: "run",
	group: job.group.id,
	query_id: job.query.id,
	repeat: job.repeat,
	started_at: "",
	elapsed_ms: 1,
	status,
	selected: [],
	rejected_submissions: 0,
	turns: [],
	steps: [],
});

const logPath = async () => join(await mkdtemp(join(tmpdir(), "eval-")), "runs.jsonl");
const entries = async (path: string) => (await readFile(path, "utf8")).trim().split("\n").map((line) => JSON.parse(line));

describe("the whole evaluation", () => {
	it("plans 660 runs in a fixed random order with the two groups of a pair together", () => {
		const jobs = planJobs(QUERIES);
		expect(jobs).toHaveLength(660);
		expect(new Set(jobs.map((job) => `${job.group.id} ${job.query.id} ${job.repeat}`)).size).toBe(660);
		for (let i = 0; i < jobs.length; i += 2) {
			expect([jobs[i]!.query.id, jobs[i]!.repeat]).toEqual([jobs[i + 1]!.query.id, jobs[i + 1]!.repeat]);
			expect(new Set([jobs[i]!.group.id, jobs[i + 1]!.group.id])).toEqual(new Set(["B", "E"]));
		}
		const bFirst = jobs.filter((job, i) => i % 2 === 0 && job.group.id === "B").length;
		expect(bFirst).toBeGreaterThan(100);
		expect(bFirst).toBeLessThan(230);
		expect(jobs.slice(0, 20).map((job) => job.query.id)).not.toEqual(QUERIES.slice(0, 20).map((query) => query.id));
		expect(planJobs(QUERIES).map((job) => job.query.id)).toEqual(jobs.map((job) => job.query.id));
	});

	it("pauses for a rate limit, logs it and resumes from the log", async () => {
		const path = await logPath();
		const jobs = planJobs(QUERIES.slice(0, 1));
		const waits: number[] = [];
		let calls = 0;
		const stopped = await execute(jobs.slice(0, 3), {
			concurrency: 2,
			log: new RunLog(path, CONFIG),
			sleep: async (ms) => void waits.push(ms),
			attempt: async (job) => {
				if (++calls === 1) throw new AttemptFailed("rate_limit", "429", 50);
				return record(job);
			},
		});
		expect(stopped).toBeUndefined();
		expect(waits).toEqual([60_000]);
		const written = await entries(path);
		expect(written.map((entry) => entry.type).sort()).toEqual(["config", "retry", "run", "run", "run"]);
		expect(written.find((entry) => entry.type === "retry")).toMatchObject({ kind: "rate_limit", input_tokens: 50, wait_ms: 60_000 });
		expect(written.filter((entry) => entry.type === "run").map((entry) => entry.attempts).sort()).toEqual([1, 1, 2]);

		// A half-written line is redone; another commit of the log itself is no new configuration.
		await writeFile(path, `${await readFile(path, "utf8")}{"type":"ru`);
		const log = new RunLog(path, { ...CONFIG, head: "b" });
		expect(log.remaining(jobs)).toEqual([jobs[3]]);
		expect(await entries(path)).toHaveLength(5);
		expect(() => new RunLog(path, { ...CONFIG, queries_sha256: "2" })).toThrow("另一套配置");
	});

	it("stops on a fatal error, on endless transport errors and on a row of failed runs", async () => {
		const jobs = planJobs(QUERIES.slice(0, 5));
		const stop = async (attempt: (job: Job) => Promise<Omit<RunRecord, "attempts">>) => {
			const path = await logPath();
			const reason = await execute(jobs, { concurrency: 1, log: new RunLog(path, CONFIG), sleep: async () => {}, attempt });
			return { reason, written: (await entries(path)).slice(1) };
		};

		const fatal = await stop(async () => {
			throw new AttemptFailed("fatal", "401");
		});
		expect(fatal).toMatchObject({ reason: "401", written: [{ type: "retry", wait_ms: null }] });
		const transport = await stop(async () => {
			throw new AttemptFailed("transport", "fetch failed");
		});
		expect(transport.reason).toBe("fetch failed");
		expect(transport.written).toHaveLength(8);
		// Five failures in a row are the model's trouble, not the queries': none of them is scored.
		const failed = await stop(async (job) => record(job, "model_error"));
		expect(failed.written.map((entry) => entry.kind)).toEqual(Array(5).fill("model_error_streak"));
		// Fewer than that, with a working run between, count as misses.
		let calls = 0;
		const some = await stop(async (job) => record(job, ++calls % 3 === 0 ? "submitted" : "model_error"));
		expect(some.reason).toBeUndefined();
		expect(some.written.filter((entry) => entry.type === "run")).toHaveLength(20);
		const bug = await stop(async () => {
			throw new Error("bug");
		});
		expect(bug).toMatchObject({ reason: "bug", written: [] });
	});

	it("refuses to start without --confirm-quota", async () => {
		const gateway = fileURLToPath(new URL("../", import.meta.url));
		const started = promisify(execFile)(process.execPath, ["--import", "tsx", "evals/textbook-agent/main.ts", "--out", "never.jsonl"], {
			cwd: gateway,
		});
		await expect(started).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining("660 次") });
	}, 30_000);
});
