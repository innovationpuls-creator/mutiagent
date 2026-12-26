import type { RuntimeConfig } from "./models/types.js";
import { BackendBusinessError, internalServiceUnavailable } from "./errors.js";
import { INTERNAL_TOKEN_HEADER } from "./internalAuth.js";
import { type Logger, REQUEST_ID_HEADER, getRequestId } from "./observability.js";

export interface UserAuthStatus {
	user_uid: string;
	exists: boolean;
	role: string | null;
	is_active: boolean;
}

export interface BackendHealth {
	status: string;
	database: string;
}

export interface OAuthLockResult {
	outcome: "unchanged" | "refreshed" | "conflict";
	credential: Record<string, unknown>;
	refresh_fingerprint: string;
	expires_at: string | null;
}

export interface UsageReport {
	request_id?: string | null;
	scene: string;
	provider_id: string;
	model_id: string;
	thinking_level?: string | null;
	input_tokens: number;
	output_tokens: number;
	cache_read_tokens: number;
	cache_write_tokens: number;
	reasoning_tokens: number;
	estimated_cost_usd: number;
	latency_ms: number;
	success: boolean;
	error_code?: string | null;
}

export interface HistoryMessage {
	role: "user" | "assistant";
	content: string;
}

export interface ChatContext {
	session_id: string;
	user_uid: string;
	history: HistoryMessage[];
	session_state: Record<string, unknown>;
	/** 已保存的画像；补充中的草稿在 `profile_draft`，测验薄弱点在 `quiz_weaknesses`，都不混进来。 */
	profile: Record<string, unknown> | null;
	profile_draft: Record<string, unknown> | null;
	profile_draft_version?: string;
	turn_reply?: { assistant_message: string };
	/** 注册时填写的资料，只作预填。 */
	account: { school: string; major: string; class_name: string } | null;
	quiz_weaknesses: string[];
	has_complete_profile: boolean;
	year_learning_paths: Record<string, unknown> | null;
	latest_grade_year: string | null;
	course_knowledge: Record<string, unknown> | null;
}

export interface OutlineSkeletonSection {
	section_id: string;
	parent_section_id: string | null;
	depth: number;
	source_textbook_title?: string;
	source_section_titles?: string[];
	source_content_chars?: number;
	source_chunk_index?: number | null;
	source_chunk_total?: number | null;
	source_char_range?: number[] | null;
	[key: string]: unknown;
}

export interface OutlineSourceCourse {
	course_node_id: string;
	course_name: string;
	grade_year: string;
	/** general 课没有教材骨架（skeleton 为空），章和小节由大纲智能体提交。 */
	source_mode?: "textbook" | "general";
	source_textbook_id: string;
	source_textbook_title: string;
	naming_context: Record<string, unknown>;
	skeleton: OutlineSkeletonSection[];
}

export interface OutlineSourceContext {
	grade_year: string;
	current_course_id: string;
	path_fingerprints: Record<string, string>;
	courses: OutlineSourceCourse[];
	/** 来源有问题、这次不能生成的课程；其余课程照常生成。 */
	failed_courses?: Array<{ course_node_id: string; course_name: string; reason: string }>;
	/** 指定的这门课已有大纲时，重写会失去的内容；没有大纲或批量补生成时为空。 */
	rebuild_impact?: OutlineRebuildImpact | null;
}

/** A section document as the markdown agent submits it, with its own video and animation plan. */
export interface MarkdownSubmission {
	markdown: string;
	videoBriefs: unknown[];
	animationBriefs: unknown[];
}

export type ResourcePhase = "markdown" | "video" | "animation" | "compose";

export interface ResourceSectionInfo {
	section_id: string;
	title: string;
	checkpoints: Partial<Record<ResourcePhase, string>>;
	has_composed: boolean;
	has_markdown: boolean;
}

export type ResourcePrepare =
	| { status: "refused"; message: string }
	| { status: "busy"; message: string }
	/** `unfinished_focus` 只在有没完成的重新生成、要先问学生时出现；旧数据没记侧重点时为空。 */
	| { status: "needs_focus"; chapter_section_id: string; unfinished_focus?: string }
	| {
			status: "ready";
			course_id: string;
			course_name: string;
			chapter_section_id: string;
			/** Present to renew and finish; the chapter frees itself when renewals stop. */
			lease_id: string;
			sections: ResourceSectionInfo[];
	  };

export interface ProfileTurnUpdate {
	profile: Record<string, unknown>;
	base: Record<string, unknown> | null;
	draft_version?: string;
}

export interface TurnResult {
	persisted: string;
	assistant_message?: string;
	/** 同一 turn_id 已有成功的回复：返回的是原回复，这次的结果没有写入。 */
	replayed?: boolean;
	conflict?: string;
}

export interface TurnPayload {
	turn_id?: string;
	profile_update?: ProfileTurnUpdate;
	/** 这份回复是失败说明；同一 turn_id 重试时会重新处理并替换它。 */
	turn_failed?: boolean;
	user_message: string;
	image_attachment?: string | null;
	assistant_message?: string | null;
	session_state_patch?: Record<string, unknown> | null;
}

export interface ProgressSnapshot {
	grade_year: string;
	total_courses: number;
	completed_courses: number;
	current_course_id: string;
	current_course_title: string;
	current_progress_state: string;
	next_course_id: string;
	next_course_title: string;
}

export interface LearningOverview {
	has_paths: boolean;
	has_outline: boolean;
	latest_grade_year: string | null;
	current_course_id: string | null;
	progress: ProgressSnapshot[];
	path_text: string;
	outline_text: string;
	next_step_text: string;
}

export interface PublishedTextbook {
	textbook_id: string;
	title: string;
	tags: string[];
	description?: string;
	section_count: number;
}

export interface PublishedTextbookPage {
	textbooks: PublishedTextbook[];
	total: number;
	offset: number;
}

/** The sections of one textbook that may be cited. */
export interface TextbookOutline {
	textbook_id: string;
	title: string;
	sections: Array<{ section_id: string; title: string }>;
}

export interface TextbookChapters {
	textbook_id: string;
	title: string;
	/** False when the book has no chapter numbers: these are plain runs of sections. */
	numbered: boolean;
	chapters: Array<{ chapter: number; label: string; has_title: boolean; first_section_title: string; section_count: number }>;
}

export interface TextbookChapterPage {
	textbook_id: string;
	title: string;
	chapter: number;
	label: string;
	sections: Array<{ section_id: string; title: string; back_matter: boolean }>;
	total: number;
	offset: number;
}

export interface SectionExcerpt {
	textbook_id: string;
	textbook_title: string;
	section_id: string;
	title: string;
	chapter: number | null;
	/** `total_chars` and `offset` count code points, as Python does. */
	text: string;
	total_chars: number;
	offset: number;
}

export interface SectionSearchResult {
	/** The route that really answered; "full_text" is the degraded one. */
	mode: "vector" | "full_text";
	results: Array<{
		textbook_id: string;
		textbook_title: string;
		chapter: number | null;
		chapter_label: string;
		section_id: string;
		section_title: string;
		snippet: string;
		score: number;
	}>;
	published_total: number;
	/** Published textbooks this search could look into. */
	searchable_total: number;
}

/** 按草案保存某个年级的路径，后端算出的将被删除的内容；`warnings` 可直接给学生看。 */
export interface PathImpact {
	fingerprint: string;
	removed_courses: Array<{ course_node_id: string; title: string; losses: string[] }>;
	warnings: string[];
}

export interface OutlineRebuildImpact {
	course_id: string;
	course_name: string;
	losses: string[];
	fingerprint: string;
}

export class PathImpactConflict extends BackendBusinessError {
	constructor(readonly impact: PathImpact) {
		super(409, "学习路径或待删除内容已更新。");
	}
}

export class OutlineRebuildConflict extends BackendBusinessError {
	constructor(readonly impact: OutlineRebuildImpact) {
		super(409, "重建大纲前请确认影响。");
	}
}

export interface RawProgressSnapshot {
	grade_year: string;
	total_courses: number;
	completed_courses: number;
	current_course_id: string;
	current_progress_state: string;
	next_course_id: string;
}

export interface ForestMaterial {
	chapter_title: string;
	sections: Array<{ section_id: string; title: string; markdown: string }>;
	/** Server-side truth: the student already has a graded attempt for this quiz. */
	submitted: boolean;
	/** Quiz questions with answer keys; empty until an attempt exists. */
	questions?: Array<Record<string, unknown>>;
	/** Latest graded attempt of this quiz, null until one exists. */
	attempt?: ForestAttemptView | null;
}

export interface ForestAttemptView {
	attempt_id: string;
	score: number;
	passed: boolean;
	answers: Record<string, unknown>;
	grading_result: Record<string, unknown>;
	created_at: string;
}

export interface ReportContextView {
	summary: string;
	evidence_ids: string[];
	tools: Record<string, string>;
	has_attempts: boolean;
}

export interface TextbookSourceVerdict {
	accepted: boolean;
	reason: string;
	source_result: Record<string, unknown> | null;
}

export interface BackendClient {
	/** Counts, existing textbooks and open gaps: what the KB admin agent reasons over. */
	getKnowledgeBaseOverview(): Promise<Record<string, unknown>>;
	/** Deterministic gate for an agent-proposed textbook source (public, reachable, parseable). */
	verifyTextbookSource(candidate: Record<string, unknown>): Promise<TextbookSourceVerdict>;
	/** Published textbook outlines for a topic; registers a KnowledgeGap when none match. */
	/** Every published textbook, compact; the intake agent chooses from it itself. */
	listPublishedTextbooks(page?: { query?: string; offset?: number; limit?: number }): Promise<PublishedTextbookPage>;
	/** The next three return 404 (BackendBusinessError) for unknown or unpublished ids. */
	openTextbook(textbookId: string): Promise<TextbookChapters>;
	openChapter(textbookId: string, chapter: number, offset?: number): Promise<TextbookChapterPage>;
	readSection(textbookId: string, sectionId: string, offset?: number): Promise<SectionExcerpt>;
	searchSections(query: string): Promise<SectionSearchResult>;
	/** Record a topic the library cannot serve; returns the gap id. */
	registerKnowledgeGap(topic: string, studentGoalSummary: string): Promise<string>;
	getPathImpact(userUid: string, gradeYear: string, intakeCourses: unknown[]): Promise<PathImpact>;
	getProgressSnapshots(userUid: string): Promise<RawProgressSnapshot[]>;
	/** Expand the model's lightweight plan into the v2 contract; 422 BackendBusinessError if unusable. */
	assembleLearningPath(
		userUid: string,
		gradeYear: string,
		body: { profile: Record<string, unknown>; learning_topic: string; plan: unknown; intake_courses: unknown[] },
	): Promise<{ path_data: Record<string, unknown> }>;
	saveYearLearningPath(
		userUid: string,
		gradeYear: string,
		learningTopic: string,
		pathData: Record<string, unknown>,
		impactFingerprint?: string,
	): Promise<{ path_data: Record<string, unknown> }>;
	getOutlineSourceContext(userUid: string, courseRef: string): Promise<OutlineSourceContext>;
	composeOutline(
		userUid: string,
		course: OutlineSourceCourse,
		naming: Record<string, unknown>,
	): Promise<{ outline: Record<string, unknown> }>;
	saveOutlines(
		userUid: string,
		pathFingerprints: Record<string, string>,
		outlines: Record<string, unknown>[],
		courseRef?: string,
		impactFingerprint?: string,
	): Promise<{ saved_course_ids: string[] }>;
	prepareResourceGeneration(
		userUid: string,
		courseId: string,
		chapterRef: string,
		mode: string,
		/** Stored with a fresh regeneration so a later resume keeps it. */
		regenerationFocus: string,
		/** Ask (needs_focus) instead of resuming an unfinished regeneration with its old focus. */
		confirmResume: boolean,
	): Promise<ResourcePrepare>;
	finishResourceGeneration(
		userUid: string,
		courseId: string,
		chapterId: string,
		succeededSectionIds: string[],
		leaseId: string,
	): Promise<void>;
	/** False once another live run holds the chapter. */
	renewResourceGeneration(userUid: string, courseId: string, chapterId: string, leaseId: string): Promise<boolean>;
	getMarkdownPrompt(
		userUid: string,
		courseId: string,
		sectionId: string,
		regenerationFocus: string,
	): Promise<{ system_prompt: string; query: string }>;
	validateMarkdown(
		userUid: string,
		courseId: string,
		sectionId: string,
		submission: MarkdownSubmission,
	): Promise<{ ok: true; value: Record<string, unknown> } | { ok: false; issue: string }>;
	/** Section + video briefs; the video agent decides how to search. */
	getVideoContext(userUid: string, courseId: string, sectionId: string): Promise<Record<string, unknown>>;
	/** Is this a real public Bilibili video? Metadata for the agent to judge relevance. */
	verifyVideo(url: string): Promise<{ ok: boolean; reason?: string; url?: string; title?: string; text?: string }>;
	/** Re-verifies every picked URL and builds the stored block; `ok:false` lets the agent repair. */
	composeVideo(
		userUid: string,
		courseId: string,
		sectionId: string,
		body: { videos: Array<{ brief_id: string; url: string }>; unavailable_reason?: string },
	): Promise<
		| { ok: true; status: "available" | "unavailable"; value: Record<string, unknown> }
		| { ok: false; issue: string }
	>;
	getAnimationPrompt(
		userUid: string,
		courseId: string,
		sectionId: string,
	): Promise<{ needed: false } | { needed: true; system_prompt: string; query: string }>;
	validateAnimations(
		userUid: string,
		courseId: string,
		sectionId: string,
		animations: unknown[],
		fallback: boolean,
	): Promise<{ ok: true; value: Record<string, unknown> } | { ok: false; issue: string }>;
	saveSectionResource(
		userUid: string,
		courseId: string,
		sectionId: string,
		body: { phase: ResourcePhase; value?: Record<string, unknown> | null; failure?: string },
	): Promise<void>;
	getForestMaterial(
		userUid: string,
		courseNodeId: string,
		chapterId: string,
		quizId: string | null,
	): Promise<ForestMaterial>;
	getReportContext(userUid: string): Promise<ReportContextView>;
	readReportEvidence(
		userUid: string,
		tool: string,
		evidenceId: string,
	): Promise<{ ok: true; text: string } | { ok: false; issue: string }>;
	validateReport(
		userUid: string,
		narrative: unknown,
		details: Record<string, string>,
	): Promise<{ ok: true; report: Record<string, unknown> } | { ok: false; issue: string }>;
	getInternalHealth(): Promise<BackendHealth>;
	getChatContext(sessionId: string, userUid: string, turnId?: string): Promise<ChatContext>;
	persistTurn(sessionId: string, userUid: string, turn: TurnPayload): Promise<TurnResult>;
	getLearningOverview(userUid: string): Promise<LearningOverview>;
	getUserAuthStatus(userUid: string): Promise<UserAuthStatus>;
	getModelRuntimeConfig(userUid: string): Promise<RuntimeConfig>;
	oauthRefreshLock(
		userUid: string,
		providerId: string,
		body: {
			previous_refresh_fingerprint?: string | null;
			new_credential?: Record<string, unknown> | null;
			expires_at?: string | null;
		},
	): Promise<OAuthLockResult>;
	saveOAuthCredential(
		userUid: string,
		providerId: string,
		body: {
			credential: Record<string, unknown>;
			expires_at?: string | null;
			account_label?: string | null;
		},
	): Promise<void>;
	postModelUsage(userUid: string, usage: UsageReport): Promise<void>;
}

export interface BackendClientOptions {
	baseUrl: string;
	internalToken: string;
	timeoutMs: number;
	logger: Logger;
	fetchImpl?: typeof fetch;
}

async function readBusinessError(response: Response): Promise<BackendBusinessError> {
	let detail: unknown;
	try {
		detail = ((await response.json()) as { detail?: unknown }).detail;
	} catch {
		return new BackendBusinessError(response.status, `后端请求失败（${response.status}）`);
	}
	if (response.status === 409 && detail && typeof detail === "object") {
		const conflict = detail as { path_impact?: PathImpact; outline_impact?: OutlineRebuildImpact };
		if (conflict.path_impact) return new PathImpactConflict(conflict.path_impact);
		if (conflict.outline_impact) return new OutlineRebuildConflict(conflict.outline_impact);
	}
	return new BackendBusinessError(
		response.status, typeof detail === "string" ? detail : `后端请求失败（${response.status}）`,
	);
}

const courseBase = (userUid: string, courseId: string) =>
	`/internal/students/${encodeURIComponent(userUid)}/courses/${encodeURIComponent(courseId)}`;
const sectionBase = (userUid: string, courseId: string, sectionId: string) =>
	`${courseBase(userUid, courseId)}/sections/${encodeURIComponent(sectionId)}`;

export function createBackendClient(options: BackendClientOptions): BackendClient {
	const { baseUrl, internalToken, timeoutMs, logger } = options;
	const fetchImpl = options.fetchImpl ?? fetch;

	async function request<T>(
		path: string,
		init: { method?: string; body?: unknown; timeoutMs?: number } = {},
	): Promise<T> {
		const response = await rawRequest(path, init);
		try {
			return (await response.json()) as T;
		} catch {
			logger.warn(`python_backend_invalid_json path=${path}`);
			throw internalServiceUnavailable();
		}
	}

	async function rawRequest(
		path: string,
		init: { method?: string; body?: unknown; timeoutMs?: number; signal?: AbortSignal } = {},
	): Promise<Response> {
		const headers: Record<string, string> = {
			Accept: "application/json",
			[INTERNAL_TOKEN_HEADER]: internalToken,
		};
		if (init.body !== undefined) headers["Content-Type"] = "application/json";
		const requestId = getRequestId();
		if (requestId) headers[REQUEST_ID_HEADER] = requestId;

		let response: Response;
		try {
			response = await fetchImpl(`${baseUrl}${path}`, {
				method: init.method ?? "GET",
				headers,
				body: init.body === undefined ? undefined : JSON.stringify(init.body),
				signal: init.signal ?? AbortSignal.timeout(init.timeoutMs ?? timeoutMs),
			});
		} catch (error) {
			const reason = error instanceof Error ? error.name : "unknown";
			logger.warn(`python_backend_unreachable path=${path} reason=${reason}`);
			throw internalServiceUnavailable();
		}

		if (response.status === 401 || response.status === 403) {
			// Token mismatch between services is an operator error, never a user one.
			logger.error(`python_backend_rejected_internal_token path=${path} status=${response.status}`);
			throw internalServiceUnavailable();
		}
		if (response.status >= 500) {
			logger.warn(`python_backend_server_error path=${path} status=${response.status}`);
			throw internalServiceUnavailable();
		}
		if (!response.ok) {
			throw await readBusinessError(response);
		}
		return response;
	}

	return {
		getInternalHealth: () => request<BackendHealth>("/internal/health"),
		getChatContext: (sessionId, userUid, turnId) =>
			request<ChatContext>(
				`/internal/chat/sessions/${encodeURIComponent(sessionId)}/context?${new URLSearchParams({ user_uid: userUid, ...(turnId === undefined ? {} : { turn_id: turnId }) })}`,
			),
		persistTurn: (sessionId, userUid, turn) =>
			request<TurnResult>(
				`/internal/chat/sessions/${encodeURIComponent(sessionId)}/turn`,
				{ method: "POST", body: { user_uid: userUid, ...turn } },
			),
		getKnowledgeBaseOverview: () => request<Record<string, unknown>>("/internal/knowledge-base/overview"),
		verifyTextbookSource: (candidate) =>
			request<TextbookSourceVerdict>("/internal/knowledge-base/verify-source", {
				method: "POST",
				body: { candidate },
				timeoutMs: 90000,
			}),
		listPublishedTextbooks: (page = {}) =>
			request<PublishedTextbookPage>(
				`/internal/knowledge-base/published-textbooks?${new URLSearchParams({
					query: page.query ?? "",
					offset: String(page.offset ?? 0),
					limit: String(page.limit ?? 50),
				})}`,
			),
		openTextbook: (textbookId) =>
			request<TextbookChapters>(`/internal/knowledge-base/published-textbooks/${encodeURIComponent(textbookId)}/chapters`),
		openChapter: (textbookId, chapter, offset = 0) =>
			request<TextbookChapterPage>(
				`/internal/knowledge-base/published-textbooks/${encodeURIComponent(textbookId)}/chapters/${chapter}?offset=${offset}`,
			),
		readSection: (textbookId, sectionId, offset = 0) =>
			request<SectionExcerpt>(
				`/internal/knowledge-base/published-textbooks/${encodeURIComponent(textbookId)}/sections/${encodeURIComponent(sectionId)}?offset=${offset}`,
			),
		searchSections: (query) =>
			request<SectionSearchResult>(`/internal/knowledge-base/section-search?${new URLSearchParams({ query })}`),
		registerKnowledgeGap: async (topic, studentGoalSummary) =>
			(
				await request<{ gap_id: string }>("/internal/knowledge-base/gaps", {
					method: "POST",
					body: { topic, student_goal_summary: studentGoalSummary },
				})
			).gap_id,
		getPathImpact: (userUid, gradeYear, intakeCourses) =>
			request<PathImpact>(
				`/internal/students/${encodeURIComponent(userUid)}/learning-paths/${encodeURIComponent(gradeYear)}/impact`,
				{ method: "POST", body: { intake_courses: intakeCourses } },
			),
		getProgressSnapshots: async (userUid) =>
			(
				await request<{ snapshots: RawProgressSnapshot[] }>(
					`/internal/students/${encodeURIComponent(userUid)}/learning-paths/progress-snapshots`,
				)
			).snapshots,
		assembleLearningPath: (userUid, gradeYear, body) =>
			request(
				`/internal/students/${encodeURIComponent(userUid)}/learning-paths/${encodeURIComponent(gradeYear)}/assemble`,
				{ method: "POST", body, timeoutMs: 60_000 },
			),
		saveYearLearningPath: (userUid, gradeYear, learningTopic, pathData, impactFingerprint) =>
			request<{ path_data: Record<string, unknown> }>(
				`/internal/students/${encodeURIComponent(userUid)}/learning-paths/${encodeURIComponent(gradeYear)}`,
				{ method: "PUT", body: { learning_topic: learningTopic, path_data: pathData, impact_fingerprint: impactFingerprint } },
			),
		getOutlineSourceContext: (userUid, courseRef) =>
			request<OutlineSourceContext>(
				`/internal/students/${encodeURIComponent(userUid)}/outline-source-context`,
				{ method: "POST", body: { course_id: courseRef }, timeoutMs: 30_000 },
			),
		composeOutline: (userUid, course, naming) =>
			request<{ outline: Record<string, unknown> }>(
				`/internal/students/${encodeURIComponent(userUid)}/course-outlines/compose`,
				{ method: "POST", body: { course, naming } },
			),
		saveOutlines: (userUid, pathFingerprints, outlines, courseRef, impactFingerprint) =>
			request<{ saved_course_ids: string[] }>(
				`/internal/students/${encodeURIComponent(userUid)}/course-outlines/batch`,
				{ method: "POST", body: { path_fingerprints: pathFingerprints, outlines, course_ref: courseRef, impact_fingerprint: impactFingerprint }, timeoutMs: 60_000 },
			),
		prepareResourceGeneration: (userUid, courseId, chapterRef, mode, regenerationFocus, confirmResume) =>
			request<ResourcePrepare>(
				`${courseBase(userUid, courseId)}/chapters/${encodeURIComponent(chapterRef || "default")}/generation-prepare`,
				{ method: "POST", body: { mode, regeneration_focus: regenerationFocus, confirm_resume: confirmResume } },
			),
		async finishResourceGeneration(userUid, courseId, chapterId, succeededSectionIds, leaseId) {
			await request(`${courseBase(userUid, courseId)}/chapters/${encodeURIComponent(chapterId)}/generation-finish`, {
				method: "POST",
				body: { succeeded_section_ids: succeededSectionIds, lease_id: leaseId },
				timeoutMs: 60_000,
			});
		},
		async renewResourceGeneration(userUid, courseId, chapterId, leaseId) {
			const result = await request<{ renewed: boolean }>(
				`${courseBase(userUid, courseId)}/chapters/${encodeURIComponent(chapterId)}/generation-renew`,
				{ method: "POST", body: { lease_id: leaseId } },
			);
			return result.renewed;
		},
		getMarkdownPrompt: (userUid, courseId, sectionId, regenerationFocus) =>
			request(`${sectionBase(userUid, courseId, sectionId)}/markdown/prompt`, {
				method: "POST",
				body: { regeneration_focus: regenerationFocus },
			}),
		validateMarkdown: (userUid, courseId, sectionId, submission) =>
			request(`${sectionBase(userUid, courseId, sectionId)}/markdown/validate`, {
				method: "POST",
				body: {
					raw_output: submission.markdown,
					video_briefs: submission.videoBriefs,
					animation_briefs: submission.animationBriefs,
				},
				timeoutMs: 30_000,
			}),
		getVideoContext: (userUid, courseId, sectionId) =>
			request(`${sectionBase(userUid, courseId, sectionId)}/video/context`, { method: "POST", body: {} }),
		verifyVideo: (url) => request("/internal/videos/verify", { method: "POST", body: { url }, timeoutMs: 30_000 }),
		composeVideo: (userUid, courseId, sectionId, body) =>
			request(`${sectionBase(userUid, courseId, sectionId)}/video/compose`, {
				method: "POST",
				body,
				timeoutMs: 120_000,
			}),
		getAnimationPrompt: (userUid, courseId, sectionId) =>
			request(`${sectionBase(userUid, courseId, sectionId)}/animation/prompt`, {
				method: "POST",
				body: {},
			}),
		validateAnimations: (userUid, courseId, sectionId, animations, fallback) =>
			request(`${sectionBase(userUid, courseId, sectionId)}/animation/validate`, {
				method: "POST",
				body: { animations, fallback },
				timeoutMs: 30_000,
			}),
		async saveSectionResource(userUid, courseId, sectionId, body) {
			await request(`${sectionBase(userUid, courseId, sectionId)}/resources`, { method: "PUT", body });
		},
		getForestMaterial: (userUid, courseNodeId, chapterId, quizId) =>
			request<ForestMaterial>(
				`/internal/forest/chapters/${encodeURIComponent(courseNodeId)}/${encodeURIComponent(chapterId)}/material?user_uid=${encodeURIComponent(userUid)}${quizId ? `&quiz_id=${encodeURIComponent(quizId)}` : ""}`,
			),
		getReportContext: (userUid) =>
			request<ReportContextView>(`/internal/canopy/${encodeURIComponent(userUid)}/report-context`, { timeoutMs: 30_000 }),
		readReportEvidence: (userUid, tool, evidenceId) =>
			request(`/internal/canopy/${encodeURIComponent(userUid)}/report-evidence`, {
				method: "POST",
				body: { tool, evidence_id: evidenceId },
				timeoutMs: 30_000,
			}),
		validateReport: (userUid, narrative, details) =>
			request(`/internal/canopy/${encodeURIComponent(userUid)}/report-validate`, {
				method: "POST",
				body: { narrative, details },
				timeoutMs: 30_000,
			}),
		getLearningOverview: (userUid) =>
			request<LearningOverview>(`/internal/students/${encodeURIComponent(userUid)}/learning-overview`),
		getModelRuntimeConfig: (userUid) =>
			request<RuntimeConfig>(
				`/internal/users/${encodeURIComponent(userUid)}/model-runtime-config`,
			),
		oauthRefreshLock: (userUid, providerId, body) =>
			request<OAuthLockResult>(
				`/internal/users/${encodeURIComponent(userUid)}/providers/${encodeURIComponent(providerId)}/oauth-refresh-lock`,
				{ method: "POST", body },
			),
		async saveOAuthCredential(userUid, providerId, body) {
			await request(
				`/internal/users/${encodeURIComponent(userUid)}/providers/${encodeURIComponent(providerId)}/oauth-credential`,
				{ method: "PUT", body },
			);
		},
		async postModelUsage(userUid, usage) {
			await request(
				`/internal/users/${encodeURIComponent(userUid)}/model-usage`,
				{ method: "POST", body: usage },
			);
		},
		async getUserAuthStatus(userUid) {
			const status = await request<UserAuthStatus>(
				`/internal/users/${encodeURIComponent(userUid)}/auth-status`,
			);
			if (typeof status.exists !== "boolean" || typeof status.is_active !== "boolean") {
				logger.warn("python_backend_unexpected_auth_status_shape");
				throw internalServiceUnavailable();
			}
			return status;
		},
	};
}
