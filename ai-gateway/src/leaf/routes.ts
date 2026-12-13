import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { Hono } from "hono";
import { type AuthVariables, jwtAuth } from "../auth.js";
import type { BackendClient } from "../backendClient.js";
import { runResourceAgent, type ResourceOutcome } from "../chat/resourceAgent.js";
import { GatewayError } from "../errors.js";
import type { ModelRuntime } from "../models/runtime.js";
import type { Logger } from "../observability.js";
import { createSseResponse } from "../sse.js";
import type { WebConfig } from "../tools/web.js";

export interface LeafRouteDeps {
	jwtSecret: string;
	backend: BackendClient;
	runtime: ModelRuntime;
	logger: Logger;
	heartbeatMs: number;
	web: WebConfig;
	/** 开发环境走查：每一帧追加写入该目录下的 jsonl（与契约夹具同格式）。 */
	frameLogDir?: string;
}

/** Event names of the chapter generation stream (contracts/sse/leaf-chapter-*.jsonl). */
export const LEAF_GENERATION_EVENTS = [
	"agent_calling",
	"agent_progress",
	"agent_result",
	"generation_completed",
	"generation_error",
] as const;

const MAX_FOCUS_CHARS = 2000;
const MAX_ID_CHARS = 120;

const frame = (event: string, payload: Record<string, unknown>) =>
	`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;

async function readBody(request: Request): Promise<{ mode: "generate" | "regenerate"; focus: string }> {
	let raw: unknown = {};
	try {
		const text = await request.text();
		raw = text ? JSON.parse(text) : {};
	} catch {
		throw new GatewayError(422, undefined, "请求体必须是 JSON");
	}
	const body = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
	const mode = body.mode === undefined ? "generate" : body.mode;
	if (mode !== "generate" && mode !== "regenerate") throw new GatewayError(422, undefined, "mode 只能是 generate 或 regenerate");
	const focus = typeof body.focus === "string" ? body.focus.trim() : "";
	if (focus.length > MAX_FOCUS_CHARS) throw new GatewayError(422, undefined, `focus 不能超过 ${MAX_FOCUS_CHARS} 字`);
	return { mode, focus };
}

function requireId(value: string | undefined, name: string): string {
	const id = (value ?? "").trim();
	if (!id || id.length > MAX_ID_CHARS) throw new GatewayError(422, undefined, `${name} 无效`);
	return id;
}

type FrameSink = (event: string, payload: Record<string, unknown>) => void;

/** 走查日志：一行一帧 `{event, data}`，可直接交给 scripts/check-leaf-log.ts 与夹具比较。 */
function frameLog(dir: string | undefined, courseId: string, chapterId: string): FrameSink | null {
	if (!dir) return null;
	mkdirSync(dir, { recursive: true });
	const safe = (value: string) => value.replace(/[^\w.-]/g, "_");
	const file = join(dir, `leaf-${safe(courseId)}-${safe(chapterId)}-${Date.now()}.jsonl`);
	return (event, payload) => appendFileSync(file, `${JSON.stringify({ event, data: payload })}\n`);
}

/** Terminal event: the whole outcome in one typed frame, so the page never parses chat text. */
export function completionPayload(outcome: ResourceOutcome): Record<string, unknown> {
	const base = { outcome: outcome.kind, message: outcome.text };
	if (outcome.kind === "refused" || outcome.kind === "busy") return base;
	if (outcome.kind === "needs_focus") return { ...base, chapter_section_id: outcome.chapterSectionId };
	return {
		...base,
		chapter_section_id: outcome.chapterSectionId,
		succeeded: outcome.kind === "completed" ? outcome.succeeded : [],
		failed: outcome.failed.map((f) => ({ section_id: f.sectionId, phase: f.phase, reason: f.reason })),
	};
}

export function errorPayload(error: unknown): Record<string, unknown> {
	if (error instanceof GatewayError) {
		return {
			message: error.detail,
			retryable: error.status === 503,
			...(error.errorCode ? { error_code: error.errorCode } : {}),
			...(error.extras.provider ? { provider: error.extras.provider } : {}),
			...(error.extras.action ? { action: error.extras.action } : {}),
		};
	}
	return { message: "本章内容生成中断，请稍后继续。", retryable: true };
}

/**
 * `POST /api/leaf/courses/:courseId/chapters/:chapterId/generate`
 *
 * Runs the chapter resource agent directly (no chat turn). Closing the connection
 * aborts the run; the agent releases the chapter lock in its `finally`, and a later
 * `generate` call resumes from the saved per-phase checkpoints.
 */
export function leafRoutes(deps: LeafRouteDeps) {
	const app = new Hono<{ Variables: AuthVariables }>();

	app.post("/courses/:courseId/chapters/:chapterId/generate", jwtAuth(deps.jwtSecret, deps.backend), async (c) => {
		const { userUid } = c.get("auth");
		const courseId = requireId(c.req.param("courseId"), "courseId");
		const chapterId = requireId(c.req.param("chapterId"), "chapterId");
		const { mode, focus } = await readBody(c.req.raw);

		const log = frameLog(deps.frameLogDir, courseId, chapterId);
		return createSseResponse(
			async (writer) => {
				const send: FrameSink = (event, payload) => {
					log?.(event, payload);
					writer.sendRaw(frame(event, payload));
				};
				try {
					const handle = await deps.runtime.agentStream(userUid, "path_outline");
					const outcome = await runResourceAgent({
						handle,
						backend: deps.backend,
						userUid,
						courseId,
						chapterRef: chapterId,
						mode,
						regenerationFocus: focus,
						web: deps.web,
						signal: writer.signal,
						emit: (event, payload) => send(event, payload ?? {}),
					});
					send("generation_completed", completionPayload(outcome));
				} catch (error) {
					if (writer.closed || writer.signal.aborted) return;
					deps.logger.warn(`leaf_generation_failed name=${error instanceof Error ? error.name : "unknown"}`);
					send("generation_error", errorPayload(error));
				}
			},
			{ heartbeatMs: deps.heartbeatMs },
		);
	});

	return app;
}
