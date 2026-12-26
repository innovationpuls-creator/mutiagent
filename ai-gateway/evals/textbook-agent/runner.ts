/** One attempt of one query by one group, on the product's own agent loop. */
import type { Api, Model, MutableModels, ThinkingLevel } from "@earendil-works/pi-ai";
import { runAgent } from "../../src/chat/agentRunner.js";
import { BackendBusinessError } from "../../src/errors.js";
import type { AgentStreamHandle } from "../../src/models/runtime.js";
import { type Group, type Session, submitTool, systemPrompt } from "./groups.js";
import type { Library, SectionRef } from "./library.js";

/** A stream that hangs longer than this counts as a transport error. */
const ATTEMPT_TIMEOUT_MS = 600_000;
/** Tool arguments are model-written; never let a long passage into the log. */
const MAX_ARG_CHARS = 200;

export interface EvalQuery {
	id: string;
	type: string;
	text: string;
}

/** One model call. `input` excludes cached tokens; `output` includes reasoning. */
export interface TurnRecord {
	input: number;
	cache_read: number;
	cache_write: number;
	output: number;
	reasoning: number | null;
	latency_ms: number;
	/** Taken from the request body that was really sent, not from the configuration. */
	sent: { model: unknown; reasoning: unknown } | null;
}

export interface StepRecord {
	/** 1-based model call that asked for this tool. */
	turn: number;
	tool: string;
	args: unknown;
	is_error: boolean;
	result_chars: number;
}

export interface RunRecord {
	type: "run";
	group: string;
	query_id: string;
	repeat: number;
	/** 1 plus the retries after transport errors and rate limits. */
	attempts: number;
	started_at: string;
	elapsed_ms: number;
	/** Only `submitted` can score; the other two are failed runs. */
	status: "submitted" | "not_submitted" | "model_error";
	error?: string;
	selected: SectionRef[];
	rejected_submissions: number;
	turns: TurnRecord[];
	steps: StepRecord[];
}

export interface EvalModel {
	models: Pick<MutableModels, "streamSimple">;
	model: Model<Api>;
	thinking: Exclude<ThinkingLevel, "off">;
}

/** `fatal` stops the whole evaluation; the other kinds are retried. Neither is scored. */
export type RetryKind = "rate_limit" | "transport" | "fatal";

export class AttemptFailed extends Error {
	constructor(
		readonly kind: RetryKind,
		message: string,
		/** Input tokens the discarded attempt already used. */
		readonly inputTokens = 0,
	) {
		super(message);
	}
}

const FATAL =
	/^(401|403|404)\b|oauth|invalid_grant|unauthori[sz]ed|token (is |has )?expired|refresh token|model_not_found|model\b.{0,60}(not supported|does not exist|not found)|no api key|ENOENT|EACCES/i;
const RATE_LIMIT = /^429\b|rate.?limit|usage limit|too many requests|quota/i;
const TRANSPORT =
	/^(408|409|425|5\d\d)\b|timeout|timed out|etimedout|econnreset|econnrefused|enotfound|fetch failed|network|overloaded|socket|websocket|terminated|aborted|server.?error|service unavailable|stream (closed|ended)|bad gateway|gateway time-?out|internal (server )?error|error occurred while processing|upstream/i;

/** `model` is a failure of the run itself: it is recorded and counts as a miss. */
export function errorKind(message: string): RetryKind | "model" {
	if (FATAL.test(message)) return "fatal";
	if (RATE_LIMIT.test(message)) return "rate_limit";
	return TRANSPORT.test(message) ? "transport" : "model";
}

export const redact = (message: string): string =>
	message
		.replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, "[redacted]")
		.replace(/\b(bearer\s+|sk-|rt_)[\w.-]{8,}/gi, "[redacted]")
		.slice(0, 200);

export const inputTokensOf = (turns: TurnRecord[]): number => turns.reduce((sum, turn) => sum + turn.input + turn.cache_read + turn.cache_write, 0);

const clip = (value: unknown): unknown => {
	if (typeof value === "string") return value.slice(0, MAX_ARG_CHARS);
	if (Array.isArray(value)) return value.map(clip);
	if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, clip(item)]));
	return value;
};

const resultText = (result: unknown): string =>
	((result as { content?: Array<{ text?: string }> })?.content ?? []).map((part) => part.text ?? "").join("");

/**
 * A broken library must not score: product tools turn a failed search into ordinary text,
 * so the failure has to be noticed here.
 */
function watched(library: Library, session: Session): Library {
	const watch = async <T>(call: Promise<T>): Promise<T> => {
		try {
			return await call;
		} catch (error) {
			// A 404 for an id the model made up is part of the run.
			if (!(error instanceof BackendBusinessError)) session.broken ??= `教材接口出错：${String(error)}`;
			throw error;
		}
	};
	const { backend } = library;
	return {
		outline: (textbookId, offset) => watch(library.outline(textbookId, offset)),
		backend: {
			listPublishedTextbooks: (page) => watch(backend.listPublishedTextbooks(page)),
			openTextbook: (textbookId) => watch(backend.openTextbook(textbookId)),
			openChapter: (textbookId, chapter, offset) => watch(backend.openChapter(textbookId, chapter, offset)),
			readSection: (textbookId, sectionId, offset) => watch(backend.readSection(textbookId, sectionId, offset)),
			async searchSections(query) {
				const found = await watch(backend.searchSections(query));
				if (found.mode !== "vector") session.broken ??= "搜索退回了全文检索，请检查嵌入服务";
				return found;
			},
		},
	};
}

/** Pi's stream with usage recording; no retries inside Pi, no fallback model. */
function recordingHandle({ models, model, thinking }: EvalModel, turns: TurnRecord[]): AgentStreamHandle & { failure?: string } {
	const handle: AgentStreamHandle & { failure?: string } = {
		model,
		supportsTools: true,
		// Only the runtime's own fallback logic reads this; the eval has no scenes.
		resolved: undefined as never,
		streamFn: (_model, context, options) => {
			const startedAt = performance.now();
			let sent: TurnRecord["sent"] = null;
			let status = 0;
			const stream = models.streamSimple(model, context as never, {
				...options,
				reasoning: thinking,
				maxRetries: 0,
				// Over WebSocket Pi reports no HTTP status, and Codex error texts carry none either.
				transport: "sse",
				onResponse: (response) => {
					status = response.status;
				},
				onPayload: (payload) => {
					const body = payload as { model?: unknown; reasoning?: unknown };
					sent = { model: body.model, reasoning: body.reasoning };
					return undefined;
				},
			});
			void stream.result().then((message) => {
				if (message.stopReason === "error" || message.stopReason === "aborted") {
					const reason = message.errorMessage ?? message.stopReason;
					handle.failure = status >= 400 ? `${status} ${reason}` : reason;
				}
				const usage = message.usage;
				turns.push({
					input: usage.input,
					cache_read: usage.cacheRead,
					cache_write: usage.cacheWrite,
					output: usage.output,
					reasoning: usage.reasoning ?? null,
					latency_ms: Math.round(performance.now() - startedAt),
					sent,
				});
			});
			return stream;
		},
	};
	return handle;
}

/** Throws `AttemptFailed` when the attempt must not be scored. */
export async function runQuery(input: {
	group: Group;
	query: EvalQuery;
	repeat: number;
	library: Library;
	evalModel: EvalModel;
}): Promise<Omit<RunRecord, "attempts">> {
	const { group, query } = input;
	const session: Session = { outlines: new Map(), rejected: 0 };
	const library = watched(input.library, session);
	const turns: TurnRecord[] = [];
	const steps: StepRecord[] = [];
	const handle = recordingHandle(input.evalModel, turns);
	// Tools run one at a time, so one pending call is enough.
	let pending: unknown;
	const startedAt = new Date();
	const clock = performance.now();
	let failure: string | undefined;
	try {
		await runAgent({
			handle,
			systemPrompt: systemPrompt(group),
			tools: [...group.tools(library, session), submitTool(session)],
			history: [],
			userText: query.text,
			maxTurns: group.maxTurns,
			signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
			onToolStart: (_name, args) => {
				pending = clip(args);
			},
			onToolEnd: (tool, result, isError) => {
				steps.push({ turn: turns.length, tool, args: pending, is_error: isError, result_chars: resultText(result).length });
			},
			shouldStop: () => session.submitted !== undefined || session.broken !== undefined,
		});
	} catch (error) {
		// Anything that is not the model failing is a bug here: let it stop the evaluation.
		if (!handle.failure) throw error;
		failure = handle.failure;
	}
	if (session.broken) throw new AttemptFailed("fatal", session.broken, inputTokensOf(turns));
	const kind = failure === undefined ? undefined : errorKind(failure);
	if (kind !== undefined && kind !== "model") throw new AttemptFailed(kind, redact(failure!), inputTokensOf(turns));
	return {
		type: "run",
		group: group.id,
		query_id: query.id,
		repeat: input.repeat,
		started_at: startedAt.toISOString(),
		elapsed_ms: Math.round(performance.now() - clock),
		status: session.submitted ? "submitted" : failure === undefined ? "not_submitted" : "model_error",
		...(failure === undefined || session.submitted ? {} : { error: redact(failure) }),
		selected: session.submitted ?? [],
		rejected_submissions: session.rejected,
		turns,
		steps,
	};
}
