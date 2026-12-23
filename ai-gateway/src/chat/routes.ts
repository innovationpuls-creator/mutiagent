import type { WebConfig } from "../tools/web.js";
import { Hono } from "hono";
import { type AuthVariables, jwtAuth } from "../auth.js";
import type { BackendClient } from "../backendClient.js";
import { BackendBusinessError, GatewayError } from "../errors.js";
import type { ModelRuntime } from "../models/runtime.js";
import type { Logger } from "../observability.js";
import {
	createSseResponse,
	errorEventFromGatewayError,
	errorEventPayload,
} from "../sse.js";
import { parseImageDataUrl } from "./agentRunner.js";
import { type ChatGraphDeps, SAVE_FAILED, buildChatGraph } from "./graph.js";
import type { GraphChunk } from "./types.js";

const MAX_MESSAGE_CHARS = 4000;
const MAX_SESSION_ID_CHARS = 80;
const MAX_TURN_ID_CHARS = 80;

export interface ChatRouteDeps {
	jwtSecret: string;
	backend: BackendClient;
	runtime: ModelRuntime;
	logger: Logger;
	heartbeatMs: number;
	web?: WebConfig;
}

interface ChatBody {
	turn_id?: string;
	session_id: string;
	message: string;
	image_attachment: string | null;
}

async function parseBody(request: Request): Promise<ChatBody> {
	let raw: unknown;
	try {
		raw = await request.json();
	} catch {
		throw new GatewayError(422, undefined, "请求体必须是 JSON");
	}
	const body = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
	const sessionId = body.session_id;
	const message = body.message;
	if (typeof sessionId !== "string" || sessionId.length < 1 || sessionId.length > MAX_SESSION_ID_CHARS) {
		throw new GatewayError(422, undefined, "session_id 无效");
	}
	if (typeof message !== "string" || message.length > MAX_MESSAGE_CHARS) {
		throw new GatewayError(422, undefined, `message 不能超过 ${MAX_MESSAGE_CHARS} 字`);
	}
	const turnId = body.turn_id;
	if (turnId !== undefined && (typeof turnId !== "string" || [...turnId].length < 1 || [...turnId].length > MAX_TURN_ID_CHARS)) {
		throw new GatewayError(422, undefined, "turn_id 长度需在 1–80 字符之间");
	}
	const image = body.image_attachment;
	if (image !== undefined && image !== null && typeof image !== "string") {
		throw new GatewayError(422, undefined, "image_attachment 无效");
	}
	// 只发图片时文字可以为空；这时图片必须能用，否则模型什么也收不到。
	if (!message.trim() && !parseImageDataUrl(image)) {
		throw new GatewayError(422, undefined, image ? "image_attachment 无效" : "文字和图片不能都为空");
	}
	return { session_id: sessionId, turn_id: turnId, message, image_attachment: (image as string | null | undefined) ?? null };
}

/** `POST /api/chat/message` — same path, auth and SSE contract as the Python route it replaces. */
export function chatRoutes(deps: ChatRouteDeps) {
	const app = new Hono<{ Variables: AuthVariables }>();

	app.post("/message", jwtAuth(deps.jwtSecret, deps.backend), async (c) => {
		const { userUid } = c.get("auth");
		const body = await parseBody(c.req.raw);
		// Same pre-flight as before: unknown/foreign session is an HTTP 404, not an SSE error.
		const context = await deps.backend.getChatContext(body.session_id, userUid, body.turn_id);

		return createSseResponse(
			async (writer) => {
				const progress: ChatGraphDeps["progress"] = { persisted: false };
				const graph = buildChatGraph({
					backend: deps.backend,
					runtime: deps.runtime,
					logger: deps.logger,
					web: deps.web,
					userUid,
					sessionId: body.session_id,
					turnId: body.turn_id,
					query: body.message,
					imageAttachment: body.image_attachment,
					signal: writer.signal,
					progress,
				});
				try {
					const stream = await graph.stream(
						{ context },
						{ streamMode: "custom", signal: writer.signal },
					);
					for await (const chunk of stream as AsyncIterable<GraphChunk>) {
						if (writer.closed) break;
						writer.send(chunk.event, chunk.payload);
					}
					if (writer.closed && !progress.persisting) await keepUserMessage(body, userUid, deps);
				} catch (error) {
					if (writer.closed || writer.signal.aborted) {
						// 学生停止、刷新或断线：没有处理完，但他说过的话要留在会话里。
						if (!progress.persisting) await keepUserMessage(body, userUid, deps);
						return;
					}
					await reportFailure(error, body, userUid, progress, deps, writer);
				}
			},
			{
				heartbeatMs: deps.heartbeatMs,
				onError: () => errorEventPayload({ message: "对话请求失败，请稍后重试。" }),
			},
		);
	});

	return app;
}

async function reportFailure(
	error: unknown,
	body: ChatBody,
	userUid: string,
	progress: ChatGraphDeps["progress"],
	deps: ChatRouteDeps,
	writer: { send: (name: "error", payload: Record<string, unknown>) => void },
): Promise<void> {
	if (error instanceof BackendBusinessError && error.status === 409) {
		writer.send("error", errorEventPayload({ message: error.detail }));
	} else if (error instanceof GatewayError) {
		writer.send("error", errorEventFromGatewayError(error));
	} else {
		deps.logger.error(`chat_stream_failed name=${error instanceof Error ? error.name : "unknown"}`);
		writer.send("error", errorEventPayload(progress.persisting
			? { message: SAVE_FAILED, retryable: true }
			: { message: "对话请求失败，请稍后重试。" }));
	}
	// Nothing was handled for an unconfigured model; for every other failure keep what
	// the student typed (never an empty AI row).
	const skipPersist =
		progress.persisted ||
		(error instanceof GatewayError && error.errorCode === "MODEL_NOT_CONFIGURED");
	if (skipPersist) return;
	await keepUserMessage(body, userUid, deps);
}

/** 这一轮没有回复时只保存学生的消息。 */
async function keepUserMessage(body: ChatBody, userUid: string, deps: ChatRouteDeps): Promise<void> {
	try {
		await deps.backend.persistTurn(body.session_id, userUid, {
			turn_id: body.turn_id,
			user_message: body.message,
			image_attachment: body.image_attachment,
		});
	} catch {
		deps.logger.warn("chat_user_message_fallback_persist_failed");
	}
}
