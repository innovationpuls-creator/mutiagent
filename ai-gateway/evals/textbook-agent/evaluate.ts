/** The whole evaluation for a given model: tool server, checks, log and schedule. */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { GROUPS, type Group, submitTool, systemPrompt } from "./groups.js";
import { type Library, type LibraryServer, startLibrary } from "./library.js";
import { REPEATS, RunLog, type RunConfig, SEED, execute, planJobs } from "./plan.js";
import { type EvalModel, type EvalQuery, runQuery } from "./runner.js";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const QUERIES = join(ROOT, "backend/benchmarks/section_retrieval/queries.json");
const PRODUCT_CODE = ["ai-gateway/src", "backend/app"];
const HARNESS_CODE = ["ai-gateway/evals/textbook-agent", ...["tool_server", "corpus", "dataset"].map((name) => `backend/benchmarks/section_retrieval/${name}.py`)];

const sha256 = (value: string | Buffer): string => createHash("sha256").update(value).digest("hex");
const git = (...args: string[]): string => execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trim();

export function loadQueries(): EvalQuery[] {
	const rows = JSON.parse(readFileSync(QUERIES, "utf8")) as Array<{ id: string; type: string; query: string }>;
	// Only the question goes to the model; reasons and labels stay here.
	return rows.map(({ id, type, query }) => ({ id, type, text: query }));
}

/** Of the prompt and tool definitions, so that a changed group cannot resume an old log. */
export function groupDigest(group: Group, library: Library): string {
	const session = { outlines: new Map(), rejected: 0 };
	const tools = [...group.tools(library, session), submitTool(session)];
	return sha256(JSON.stringify([systemPrompt(group), tools.map(({ name, description, parameters }) => ({ name, description, parameters }))]));
}

function runConfig({ model, thinking }: EvalModel, library: LibraryServer): RunConfig {
	const changed = git("status", "--porcelain", "--", ...PRODUCT_CODE, ...HARNESS_CODE, QUERIES);
	if (changed) throw new Error(`代码或查询有未提交的改动，日志里的提交号会对不上：\n${changed}`);
	const pi = JSON.parse(readFileSync(join(ROOT, "ai-gateway/node_modules/@earendil-works/pi-ai/package.json"), "utf8")) as { version: string };
	return {
		provider: model.provider,
		model: model.id,
		thinking_requested: thinking,
		pi_ai_version: pi.version,
		queries_sha256: sha256(readFileSync(QUERIES)),
		product_commit: git("log", "-1", "--format=%H", "--", ...PRODUCT_CODE),
		harness_commit: git("log", "-1", "--format=%H", "--", ...HARNESS_CODE),
		head: git("rev-parse", "HEAD"),
		seed: SEED,
		repeats: REPEATS,
		groups: Object.fromEntries(GROUPS.map((group) => [group.id, { sha256: groupDigest(group, library), max_turns: group.maxTurns }])),
		index: library.index,
	};
}

/** E is only comparable while vectors answer for every published textbook. */
async function checkVectors(library: Library, when: string): Promise<void> {
	const { mode, searchable_total: searchable, published_total: published } = await library.backend.searchSections("binary heap");
	console.log(`${new Date().toISOString()} ${when}检查搜索：${mode}，可搜 ${searchable}/${published} 本`);
	if (mode !== "vector" || searchable !== published) throw new Error("向量检索不可用，请先修好嵌入服务或索引");
}

/** Run what is left of `queries` and append it to `out`; resumable. */
export async function evaluate(options: { evalModel: EvalModel; out: string; concurrency: number; queries?: EvalQuery[] }): Promise<void> {
	const { evalModel, out, concurrency, queries = loadQueries() } = options;
	const jobs = planJobs(queries);
	const library = await startLibrary();
	try {
		const log = new RunLog(out, runConfig(evalModel, library));
		const remaining = log.remaining(jobs);
		console.log(`共 ${jobs.length} 次运行，已完成 ${jobs.length - remaining.length} 次`);
		await checkVectors(library, "跑前");
		const stopped = await execute(remaining, {
			concurrency,
			log,
			attempt: (job) => runQuery({ ...job, library, evalModel }),
			progress: (message) => console.log(message),
		});
		if (stopped !== undefined) throw new Error(`${stopped}\n已停止，进度保存在 ${out}，处理后用同一条命令续跑。`);
		await checkVectors(library, "跑后");
	} finally {
		library.close();
	}
}
