import { frameJson, readSseFrames } from "../lib/sse";
import {
	type ChapterWeaknessData,
	DEFAULT_PASSING_SCORE,
	type ForestAiContext,
	type ForestAiEvent,
	type ForestAttempt,
	type ForestNextChapter,
	type ForestQuiz,
	type ForestQuizAttemptCreateRequest,
	type ForestQuizSession,
	type ForestSubmitStreamDonePayload,
	type ForestSubmitStreamEvent,
} from "../types/forest";
import {
	API_BASE_URL,
	authenticatedFetch,
	getApiErrorAction,
	getApiErrorCode,
	getApiErrorProvider,
	notifyAuthInvalidFromError,
	readApiError,
} from "./http";

export class ForestSubmissionError extends Error {
	constructor(
		message: string,
		public status: number,
		public errorCode: string | null = null,
		public provider: string | null = null,
		public action: string | null = null,
	) {
		super(message);
	}
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === "object";
}

function requireString(value: unknown, message: string): string {
	if (typeof value !== "string") throw new Error(message);
	return value;
}

function stringOrNull(value: unknown): string | null {
	return typeof value === "string" ? value : null;
}

function passingScoreOf(value: unknown): number {
	return typeof value === "number" ? value : DEFAULT_PASSING_SCORE;
}

function normalizeNextChapter(value: unknown): ForestNextChapter | null {
	if (!isRecord(value) || typeof value.section_id !== "string") return null;
	return {
		section_id: value.section_id,
		title: typeof value.title === "string" ? value.title : value.section_id,
		section_count:
			typeof value.section_count === "number" ? value.section_count : 0,
	};
}

/** 失分知识点：旧记录没有小节字段时 section_id / section_title 为 null。 */
export function normalizeWeaknesses(value: unknown): ChapterWeaknessData[] {
	if (!Array.isArray(value)) return [];
	return value.filter(isRecord).map((item) => ({
		knowledge_point_id: String(item.knowledge_point_id ?? ""),
		knowledge_point_name: String(item.knowledge_point_name ?? ""),
		severity: typeof item.severity === "number" ? item.severity : 1,
		section_id: stringOrNull(item.section_id),
		section_title: stringOrNull(item.section_title),
	}));
}

export function normalizeForestQuizSession(value: unknown): ForestQuizSession {
	if (
		!isRecord(value) ||
		!isRecord(value.course) ||
		!isRecord(value.chapter) ||
		!isRecord(value.progress)
	) {
		throw new Error("成林测验数据格式不正确");
	}
	const session = value as unknown as ForestQuizSession;
	return {
		...session,
		passing_score: passingScoreOf(value.passing_score),
		next_unlocked_chapter_id: stringOrNull(value.next_unlocked_chapter_id),
		next_course_id: stringOrNull(value.next_course_id),
		next_chapter: normalizeNextChapter(value.next_chapter),
		weaknesses: normalizeWeaknesses(value.weaknesses),
	};
}

/** SSE done 与提交恢复查询共用：旧快照缺少的新字段给安全默认。 */
export function normalizeSubmitDonePayload(
	value: Record<string, unknown>,
): ForestSubmitStreamDonePayload {
	const payload = value as unknown as ForestSubmitStreamDonePayload;
	return {
		...payload,
		weaknesses: normalizeWeaknesses(value.weaknesses),
		passing_score: passingScoreOf(value.passing_score),
		next_unlocked_chapter_id: stringOrNull(value.next_unlocked_chapter_id),
		next_course_id: stringOrNull(value.next_course_id),
		next_chapter: normalizeNextChapter(value.next_chapter),
	};
}

function normalizeForestQuiz(value: unknown): ForestQuiz {
	if (
		!isRecord(value) ||
		typeof value.quiz_id !== "string" ||
		!Array.isArray(value.questions)
	) {
		throw new Error("成林题目数据格式不正确");
	}
	return value as unknown as ForestQuiz;
}

function normalizeForestAttempt(value: unknown): ForestAttempt {
	if (
		!isRecord(value) ||
		typeof value.attempt_id !== "string" ||
		typeof value.quiz_id !== "string"
	) {
		throw new Error("成林测验提交数据格式不正确");
	}
	return value as unknown as ForestAttempt;
}

async function readForestError(
	response: Response,
	fallback: string,
): Promise<Error> {
	const error = await readApiError(response);
	notifyAuthInvalidFromError(response, error);
	return new ForestSubmissionError(
		(typeof error?.detail === "string" ? error.detail : null) ?? fallback,
		response.status,
		getApiErrorCode(error),
		getApiErrorProvider(error),
		getApiErrorAction(error),
	);
}

export async function fetchForestQuizSession(
	token: string,
	courseNodeId: string,
	chapterId: string,
): Promise<ForestQuizSession> {
	const response = await authenticatedFetch(
		`${API_BASE_URL}/api/forest/courses/${encodeURIComponent(courseNodeId)}/chapters/${encodeURIComponent(chapterId)}/quiz`,
		{ headers: { Authorization: `Bearer ${token}` } },
	);
	if (!response.ok) throw await readForestError(response, "成林测验加载失败");
	return normalizeForestQuizSession(await response.json());
}

export async function generateForestQuiz(
	token: string,
	courseNodeId: string,
	chapterId: string,
	regenerate: boolean,
): Promise<ForestQuiz> {
	const response = await authenticatedFetch(
		`${API_BASE_URL}/api/forest/courses/${encodeURIComponent(courseNodeId)}/chapters/${encodeURIComponent(chapterId)}/quiz/generate`,
		{
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Authorization: `Bearer ${token}`,
			},
			body: JSON.stringify({ regenerate }),
		},
	);
	if (!response.ok) throw await readForestError(response, "章节测验生成失败");
	return normalizeForestQuiz(await response.json());
}

export async function submitForestQuizAttempt(
	token: string,
	quizId: string,
	payload: ForestQuizAttemptCreateRequest,
): Promise<ForestAttempt> {
	const response = await authenticatedFetch(
		`${API_BASE_URL}/api/forest/quizzes/${encodeURIComponent(quizId)}/attempts`,
		{
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Authorization: `Bearer ${token}`,
			},
			body: JSON.stringify(payload),
		},
	);
	if (!response.ok) throw await readForestError(response, "测验提交失败");
	return normalizeForestAttempt(await response.json());
}

export async function streamForestAi(
	token: string,
	context: ForestAiContext,
	message: string,
	onEvent: (event: ForestAiEvent) => void,
	imageAttachment?: string | null,
	signal?: AbortSignal,
): Promise<void> {
	const response = await authenticatedFetch(
		`${API_BASE_URL}/api/forest/ai/stream`,
		{
			method: "POST",
			signal,
			headers: {
				"Content-Type": "application/json",
				Authorization: `Bearer ${token}`,
			},
			body: JSON.stringify({
				course_node_id: context.course_node_id,
				chapter_id: context.chapter_id,
				quiz_id: context.quiz_id,
				question_id: context.question_id,
				message,
				active_question_context: context,
				image_attachment: imageAttachment || undefined,
			}),
		},
	);
	if (!response.ok) throw await readForestError(response, "AI 助教暂时不可用");
	if (!response.body) return;
	for await (const frame of readSseFrames(response.body, { signal })) {
		const event = requireString(frame.event, "AI 助教返回的数据格式不正确");
		const data = frameJson(frame) as Record<string, unknown>;
		onEvent({
			event: event as ForestAiEvent["event"],
			...(event === "forest_error" && {
				message: stringOrNull(data.message) ?? undefined,
				errorCode: stringOrNull(data.error_code),
				provider: stringOrNull(data.provider),
				action: stringOrNull(data.action),
			}),
			chunk: typeof data.chunk === "string" ? data.chunk : undefined,
		});
	}
}

export async function submitForestQuizAttemptStream(
	token: string,
	quizId: string,
	payload: ForestQuizAttemptCreateRequest,
	onEvent: (event: ForestSubmitStreamEvent) => void,
	signal?: AbortSignal,
): Promise<void> {
	const response = await authenticatedFetch(
		`${API_BASE_URL}/api/forest/quizzes/${encodeURIComponent(quizId)}/attempts/stream`,
		{
			method: "POST",
			signal,
			headers: {
				"Content-Type": "application/json",
				Authorization: `Bearer ${token}`,
			},
			body: JSON.stringify(payload),
		},
	);
	if (!response.ok) throw await readForestError(response, "测验提交失败");
	if (!response.body) throw new Error("未收到提交结果，请查询本次提交");
	let receivedDone = false;
	for await (const frame of readSseFrames(response.body, { signal })) {
		const eventName = requireString(frame.event, "事件格式不正确");
		const data = frameJson(frame) as Record<string, unknown>;
		if (eventName === "status") {
			onEvent({
				event: "status",
				phase: data.phase as ForestSubmitStreamEvent["phase"],
				message: typeof data.message === "string" ? data.message : undefined,
			});
		} else if (eventName === "done") {
			receivedDone = true;
			onEvent({
				event: "done",
				doneData: normalizeSubmitDonePayload(data),
			});
		} else if (eventName === "error") {
			const message =
				typeof data.message === "string" ? data.message : "测验提交失败";
			onEvent({ event: "error", message });
			throw new ForestSubmissionError(
				message,
				typeof data.status_code === "number" ? data.status_code : 500,
				stringOrNull(data.error_code),
				stringOrNull(data.provider),
				stringOrNull(data.action),
			);
		}
	}
	if (!receivedDone) throw new Error("连接已中断，尚未确认提交结果");
}

export async function fetchForestSubmission(
	token: string,
	quizId: string,
	submissionId: string,
): Promise<ForestSubmitStreamDonePayload | null> {
	const response = await authenticatedFetch(
		`${API_BASE_URL}/api/forest/quizzes/${encodeURIComponent(quizId)}/submissions/${encodeURIComponent(submissionId)}`,
		{ headers: { Authorization: `Bearer ${token}` } },
	);
	if (response.status === 404) return null;
	if (!response.ok) throw await readForestError(response, "提交结果查询失败");
	const data = await response.json();
	if (
		!isRecord(data) ||
		!isRecord(data.attempt) ||
		!Array.isArray(data.weaknesses) ||
		!isRecord(data.canopy_overview)
	)
		throw new Error("提交结果格式不正确，请重新查询");
	return normalizeSubmitDonePayload(data);
}
