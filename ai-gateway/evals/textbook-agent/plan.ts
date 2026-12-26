/** Run order, the append-only log, and retries. */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { GROUPS, type Group } from "./groups.js";
import { AttemptFailed, type EvalQuery, type RunRecord, inputTokensOf } from "./runner.js";

export const SEED = 20261225;
export const REPEATS = 2;
/** This many consecutive transport errors of one run stop the evaluation. */
const MAX_TRANSPORT_ERRORS = 8;
/** This many failed runs in a row are not about the queries: they are not scored. */
const MAX_FAILED_RUNS = 5;

/** First line of the log; runs with another configuration never mix. */
export interface RunConfig {
	provider: string;
	model: string;
	thinking_requested: string;
	pi_ai_version: string;
	queries_sha256: string;
	/** Last commit that changed the product code the tools come from. */
	product_commit: string;
	/** Last commit that changed the evaluation code. */
	harness_commit: string;
	/** For the record only; not compared, so that committing a log does not block resuming. */
	head: string;
	seed: number;
	repeats: number;
	groups: Record<string, { sha256: string; max_turns: number }>;
	/** What the search index was built with. */
	index: Record<string, unknown>;
}

export interface Job {
	group: Group;
	query: EvalQuery;
	repeat: number;
}

/** mulberry32: small, seeded, the same order on every machine. */
function random(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function shuffle<T>(items: readonly T[], next: () => number): T[] {
	const result = [...items];
	for (let i = result.length - 1; i > 0; i--) {
		const j = Math.floor(next() * (i + 1));
		[result[i], result[j]] = [result[j]!, result[i]!];
	}
	return result;
}

/** (query, repeat) pairs in random order; the two groups of a pair stay adjacent, in random order. */
export function planJobs(queries: readonly EvalQuery[], repeats = REPEATS, seed = SEED): Job[] {
	const next = random(seed);
	const pairs = queries.flatMap((query) => Array.from({ length: repeats }, (_, index) => ({ query, repeat: index + 1 })));
	return shuffle(pairs, next).flatMap(({ query, repeat }) => shuffle(GROUPS, next).map((group) => ({ group, query, repeat })));
}

const jobKey = (group: string, queryId: string, repeat: number): string => `${group}|${queryId}|${repeat}`;

/** Append-only JSONL: the configuration, then finished runs and retries. */
export class RunLog {
	private readonly done = new Set<string>();

	constructor(
		private readonly path: string,
		config: RunConfig,
	) {
		if (!existsSync(path)) {
			mkdirSync(dirname(path), { recursive: true });
			writeFileSync(path, `${JSON.stringify({ type: "config", config })}\n`);
			return;
		}
		const text = readFileSync(path, "utf8");
		// A process killed while writing leaves half a line; that run is simply redone.
		const complete = text.slice(0, text.lastIndexOf("\n") + 1);
		if (complete !== text) writeFileSync(path, complete);
		const [header, ...lines] = complete.trimEnd().split("\n");
		const previous = (JSON.parse(header!) as { config: RunConfig }).config;
		const comparable = ({ head: _head, ...rest }: RunConfig): string => JSON.stringify(rest);
		if (comparable(previous) !== comparable(config)) {
			throw new Error(`${path} 是用另一套配置跑的，不能续跑。请换一个 --out。`);
		}
		for (const line of lines) {
			const entry = JSON.parse(line) as RunRecord | { type: "retry" };
			if (entry.type === "run") this.done.add(jobKey(entry.group, entry.query_id, entry.repeat));
		}
	}

	remaining(jobs: Job[]): Job[] {
		return jobs.filter((job) => !this.done.has(jobKey(job.group.id, job.query.id, job.repeat)));
	}

	append(entry: object): void {
		appendFileSync(this.path, `${JSON.stringify(entry)}\n`);
	}
}

/** How long a rate limit asks to wait, or an exponential backoff. */
export function waitMs(kind: "rate_limit" | "transport", message: string, retry: number): number {
	const asked = /try again in ~?\s*(\d+(?:\.\d+)?)\s*(h|hour|m|min|s|sec)/i.exec(message);
	if (kind === "rate_limit" && asked) {
		const unit = asked[2]!.toLowerCase().startsWith("h") ? 3_600_000 : asked[2]!.toLowerCase().startsWith("m") ? 60_000 : 1000;
		return Math.ceil(Number(asked[1]) * unit) + 5000;
	}
	const [first, last] = kind === "rate_limit" ? [60_000, 900_000] : [5000, 300_000];
	return Math.min(last, first * 2 ** (retry - 1));
}

/**
 * Run the jobs with a fixed number of workers. A rate limit pauses all of them. Returns why
 * the evaluation stopped early, or `undefined` when every job is in the log.
 */
export async function execute(
	jobs: Job[],
	options: {
		concurrency: number;
		log: RunLog;
		attempt(job: Job): Promise<Omit<RunRecord, "attempts">>;
		sleep?(ms: number): Promise<void>;
		progress?(message: string): void;
	},
): Promise<string | undefined> {
	const { log, attempt, progress = () => {} } = options;
	const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
	const queue = [...jobs];
	let stopped: string | undefined;
	/** Settles when every rate limit seen so far is over; all workers wait for it. */
	let pause: Promise<unknown> = Promise.resolve();
	/** Model errors wait here until another run shows the model still works. */
	let held: RunRecord[] = [];
	let finished = 0;
	const keep = (records: RunRecord[]): void => {
		for (const record of records) log.append(record);
	};

	const run = async (job: Job): Promise<void> => {
		const name = `${job.group.id} ${job.query.id} #${job.repeat}`;
		let transport = 0;
		for (let attempts = 1; stopped === undefined; attempts++) {
			for (let seen: Promise<unknown> | undefined; seen !== pause; ) {
				seen = pause;
				await seen;
			}
			if (stopped !== undefined) return;
			try {
				const record = { ...(await attempt(job)), attempts };
				finished += 1;
				progress(`[${finished}/${jobs.length}] ${name}：${record.status}，${record.selected.length} 个小节，${record.steps.length} 次工具调用`);
				if (record.status !== "model_error") {
					keep([...held, record]);
					held = [];
					return;
				}
				held.push(record);
				if (held.length < MAX_FAILED_RUNS) return;
				stopped ??= `连续 ${MAX_FAILED_RUNS} 次模型错误，这些运行不计分：${record.error}`;
				for (const failed of held) {
					const { group, query_id, repeat, error } = failed;
					const input_tokens = inputTokensOf(failed.turns);
					log.append({ type: "retry", group, query_id, repeat, kind: "model_error_streak", message: error, input_tokens, wait_ms: null, at: new Date().toISOString() });
				}
				held = [];
				return;
			} catch (error) {
				if (!(error instanceof AttemptFailed)) {
					stopped ??= error instanceof Error ? error.message : String(error);
					return;
				}
				transport = error.kind === "transport" ? transport + 1 : 0;
				const wait =
					error.kind === "fatal" || transport >= MAX_TRANSPORT_ERRORS
						? undefined
						: waitMs(error.kind, error.message, error.kind === "transport" ? transport : attempts);
				log.append({
					type: "retry",
					group: job.group.id,
					query_id: job.query.id,
					repeat: job.repeat,
					kind: error.kind,
					message: error.message,
					input_tokens: error.inputTokens,
					wait_ms: wait ?? null,
					at: new Date().toISOString(),
				});
				if (wait === undefined) {
					stopped ??= error.message;
					return;
				}
				progress(`${name}：${error.kind}，${Math.round(wait / 1000)} 秒后重试：${error.message}`);
				if (error.kind === "rate_limit") pause = Promise.all([pause, sleep(wait)]);
				else await sleep(wait);
			}
		}
	};

	const worker = async (): Promise<void> => {
		for (let job = queue.shift(); job && stopped === undefined; job = queue.shift()) await run(job);
	};
	await Promise.all(Array.from({ length: options.concurrency }, worker));
	keep(held);
	return stopped;
}
