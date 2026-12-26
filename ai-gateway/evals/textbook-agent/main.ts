/**
 * 教材查找对比评测：main 分支的看目录流程（B）对现在的先搜索流程（E）。
 * 规则见 backend/benchmarks/section_retrieval/PLAN.md。
 *
 *   DATABASE_URL=<评测库> EMBEDDING_…=… npm run -s eval:textbook-agent -- --confirm-quota --out <日志.jsonl>
 *
 * 日志可续跑：用同一条命令重跑，已完成的运行不会再跑。
 */
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import type { Api, Model } from "@earendil-works/pi-ai";
import { builtinModels } from "@earendil-works/pi-ai/providers/all";
import { fileCredentialStore } from "./credentials.js";
import { evaluate, loadQueries } from "./evaluate.js";
import { GROUPS } from "./groups.js";
import { REPEATS, planJobs } from "./plan.js";
import type { EvalModel } from "./runner.js";

const PROVIDER = "openai-codex";
const MODEL = "gpt-6-luna";
const THINKING = "medium";
/** The account's quota is shared with its owner; never go faster than this. */
const MAX_CONCURRENCY = 2;
/** The evaluation login, apart from the product's. Pi writes refreshed tokens back to it. */
const AUTH_FILE = join(homedir(), ".config", "onetree-eval", "auth.json");

function evalModel(): EvalModel {
	if (!existsSync(AUTH_FILE)) throw new Error(`没有评测用的登录文件：${AUTH_FILE}`);
	const models = builtinModels({ credentials: fileCredentialStore(AUTH_FILE) });
	const model = models.getModel(PROVIDER, MODEL) as Model<Api> | undefined;
	if (!model) throw new Error(`Pi SDK 里没有 ${PROVIDER}/${MODEL}`);
	return { models, model, thinking: THINKING };
}

async function main(): Promise<void> {
	const { values: options } = parseArgs({
		options: {
			out: { type: "string" },
			concurrency: { type: "string", default: String(MAX_CONCURRENCY) },
			"confirm-quota": { type: "boolean", default: false },
		},
	});
	const queries = loadQueries();
	const jobs = planJobs(queries);
	if (!options["confirm-quota"]) {
		throw new Error(
			`这会用评测账号的 ChatGPT 额度跑 ${jobs.length} 次（${queries.length} 条查询 × ${GROUPS.length} 组 × ${REPEATS} 次），预计输入约 400 万 token。确认后加 --confirm-quota。`,
		);
	}
	if (!options.out) throw new Error("请用 --out 指定日志文件（.jsonl）");
	const concurrency = Number(options.concurrency);
	if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > MAX_CONCURRENCY) {
		throw new Error(`--concurrency 只能是 1 到 ${MAX_CONCURRENCY}`);
	}
	// `npm run` moves into ai-gateway; resolve the path where the user typed it.
	const out = resolve(process.env.INIT_CWD ?? process.cwd(), options.out);
	await evaluate({ evalModel: evalModel(), out, concurrency });
}

main().catch((error: unknown) => {
	console.error(error instanceof Error ? error.message : error);
	process.exitCode = 1;
});
