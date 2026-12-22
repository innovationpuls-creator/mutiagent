import { frameJson, splitSseFrames } from "../lib/sse";
import {
	type ApiErrorCode,
	parseApiErrorCode,
	parseNonEmptyString,
} from "./http";

export interface UnknownRecord {
	[key: string]: unknown;
}

export function getString(value: unknown): string | undefined {
	return typeof value === "string" ? value : undefined;
}

export function getBoolean(value: unknown): boolean | undefined {
	return typeof value === "boolean" ? value : undefined;
}

export function getStringArray(value: unknown): string[] | undefined {
	if (!Array.isArray(value)) return undefined;
	return value.every((item) => typeof item === "string") ? value : undefined;
}

export function isUnknownRecord(value: unknown): value is UnknownRecord {
	return value !== null && typeof value === "object";
}

// ── SSE event types （网关 ai-gateway/src/sse.ts 发出） ──

export type SessionEventName =
	| "session_started"
	| "supervisor_thinking"
	| "supervisor_plan"
	| "agent_calling"
	| "agent_progress"
	| "agent_result"
	| "text_chunk"
	| "data_update"
	| "message_completed"
	| "session_completed"
	| "error";

export interface SessionAgentEvent {
	event: SessionEventName;
	stepId?: string;
	session_id?: string;
	query?: string;
	message?: string;
	agent?: string;
	label?: string;
	reason?: string;
	args?: string;
	success?: boolean;
	error?: string;
	summary?: string;
	chunk?: string;
	update_type?: string;
	years?: string[];
	full_text?: string;
	has_profile?: boolean;
	has_paths?: boolean;
	has_outline?: boolean;
	recoverable?: boolean;
	retryable?: boolean;
	retryAction?: "retry_learning_path";
	error_code?: ApiErrorCode;
	provider?: string;
	action?: string;
	// Timeline / orchestration detail fields (forward-compatible with detailed backend events)
	dependsOn?: string[];
	parallelGroup?: string;
	toolName?: string;
	output?: string;
	schemaName?: string;
	intent?: string;
	status?: string;
	kind?: string;
	course_id?: string;
	/** 本轮生成了大纲的全部课程（course_knowledge_generated）。 */
	course_ids?: string[];
	grade_year?: string;
	chapter_section_id?: string;
	section_id?: string;
	phase?: string;
}

export interface SessionStreamErrorInfo {
	errorCode?: ApiErrorCode | null;
	provider?: string | null;
	action?: string | null;
}

export class SessionStreamError extends Error {
	sessionId: string | null;
	errorCode: ApiErrorCode | null;
	provider: string | null;
	action: string | null;

	constructor(
		message: string,
		sessionId: string | null,
		info: SessionStreamErrorInfo = {},
	) {
		super(message);
		this.name = "SessionStreamError";
		this.sessionId = sessionId;
		this.errorCode = info.errorCode ?? null;
		this.provider = info.provider ?? null;
		this.action = info.action ?? null;
	}
}

// ── SSE parsing ──

export function normalizeSessionEvent(
	rawEvent: string,
	payload: UnknownRecord,
): SessionAgentEvent {
	// For "message" events, the real event type is in payload.type
	const event = (
		rawEvent === "message" ? getString(payload.type) : rawEvent
	) as SessionEventName;

	return {
		event,
		stepId: getString(payload.stepId),
		session_id: getString(payload.session_id),
		query: getString(payload.query),
		message: getString(payload.message),
		agent: getString(payload.agent),
		label: getString(payload.label),
		reason: getString(payload.reason),
		args: getString(payload.args),
		success: getBoolean(payload.success),
		error: getString(payload.error),
		summary: getString(payload.summary),
		chunk: getString(payload.chunk),
		update_type: getString(payload.update_type),
		years: getStringArray(payload.years),
		full_text: getString(payload.full_text),
		has_profile: getBoolean(payload.has_profile),
		has_paths: getBoolean(payload.has_paths),
		has_outline: getBoolean(payload.has_outline),
		recoverable: getBoolean(payload.recoverable),
		retryable: getBoolean(payload.retryable),
		retryAction:
			getString(payload.retryAction) === "retry_learning_path"
				? "retry_learning_path"
				: undefined,
		error_code: parseApiErrorCode(payload.error_code) ?? undefined,
		provider: parseNonEmptyString(payload.provider) ?? undefined,
		action: parseNonEmptyString(payload.action) ?? undefined,
		dependsOn: getStringArray(payload.dependsOn),
		parallelGroup: getString(payload.parallelGroup),
		toolName: getString(payload.toolName),
		output: getString(payload.output),
		schemaName: getString(payload.schemaName),
		intent: getString(payload.intent),
		status: getString(payload.status),
		kind: getString(payload.kind),
		course_id: getString(payload.course_id),
		course_ids: getStringArray(payload.course_ids),
		grade_year: getString(payload.grade_year),
		chapter_section_id: getString(payload.chapter_section_id),
		section_id: getString(payload.section_id),
		phase: getString(payload.phase),
	};
}

export function parseSseChunk(buffer: string): {
	events: SessionAgentEvent[];
	rest: string;
} {
	const { frames, rest } = splitSseFrames(buffer);
	const events = frames.map((frame) =>
		normalizeSessionEvent(frame.event, frameJson(frame) as UnknownRecord),
	);
	return { events, rest };
}
