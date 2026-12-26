import { SignJWT } from "jose";
import type {
	BackendClient,
	ChatContext,
	ForestMaterial,
	LearningOverview,
	OutlineRebuildImpact,
	OutlineSourceContext,
	OutlineSourceCourse,
	PathImpact,
	ResourcePhase,
	ResourcePrepare,
	ResourceSectionInfo,
	RawProgressSnapshot,
	PublishedTextbook,
	TextbookOutline,
	TurnPayload,
	TurnResult,
	UsageReport,
	UserAuthStatus,
} from "../src/backendClient.js";
import { OutlineRebuildConflict, PathImpactConflict } from "../src/backendClient.js";
import type { RuntimeConfig } from "../src/models/types.js";
import { createApp } from "../src/app.js";
import { type GatewayConfig, loadConfig } from "../src/config.js";
import { BackendBusinessError, internalServiceUnavailable } from "../src/errors.js";

/** 后端校验通过后补上的报告外层字段（generated_at、stats、evidence、coverage）。 */
const REPORT_ENVELOPE = {
	generated_at: "2026-09-05T06:00:00Z",
	stats: { passed_chapters: 1, tested_chapters: 1, attempts: 1 },
	evidence: [{ id: "quiz:q1", kind: "quiz", title: "编程基础 · 循环测验", detail: "最近作答 85 分。", course_id: null }],
	coverage: "统计覆盖累计记录；正文判断关联具体测验。",
};

export const JWT_SECRET = "test-jwt-secret";
export const INTERNAL_TOKEN = "test-internal-token";

export function testConfig(overrides: Partial<GatewayConfig> = {}): GatewayConfig {
	return {
		...loadConfig({ JWT_SECRET, INTERNAL_API_TOKEN: INTERNAL_TOKEN }, () => {}),
		...overrides,
	};
}

export interface FakeBackend extends BackendClient {
	kb: { overview: Record<string, unknown>; rejectUrls: Set<string>; verified: Array<Record<string, unknown>> };
	users: Map<string, UserAuthStatus>;
	down: boolean;
	calls: string[];
	runtimeConfigs: Map<string, RuntimeConfig>;
	usage: Array<{ userUid: string; usage: UsageReport }>;
	savedCredentials: Array<{ userUid: string; providerId: string; credential: unknown }>;
	contexts: Map<string, ChatContext>;
	turns: Array<{ sessionId: string; userUid: string; turn: TurnPayload }>;
	profiles: Array<{ userUid: string; profile: Record<string, unknown> }>;
	overviews: Map<string, LearningOverview>;
	order: string[];
	textbooks: PublishedTextbook[];
	textbookOutlines: Map<string, TextbookOutline>;
	/** Every textbook-catalog call in order: "list", "outline:<id>". */
	textbookLookups: string[];
	gaps: Array<{ topic: string; summary: string; gapId: string }>;
	/** 后端算出的“将删除的内容”；按调用时的草案返回。 */
	impactWarnings: (gradeYear: string, courses: Array<{ title: string }>) => string[];
	impactCalls: Array<{ gradeYear: string; titles: string[] }>;
	snapshots: RawProgressSnapshot[];
	/** When set, assemble answers 422 with this detail (once per entry). */
	assembleFailures: string[];
	assembled: Array<{ gradeYear: string; plan: any }>;
	/** 下一次保存回合时返回的结果；空则按有没有回复返回 full / user_only。 */
	turnResults: TurnResult[];
	savedPaths: Array<{ userUid: string; gradeYear: string; topic: string; path: Record<string, unknown>; impactFingerprint?: string }>;
	/** 保存路径时后端发现内容变了，依次返回这些新影响。 */
	pathConflicts: PathImpact[];
	/** Source context served to the outline agent; a string makes the lookup answer 422 with it. */
	outlineContext: OutlineSourceContext | string;
	outlineLookups: string[];
	/** Course names whose compose should always answer 422 (simulates an unrecoverable failure). */
	composeAlwaysFail: Set<string>;
	composed: Array<{ course: string; naming: any }>;
	savedOutlines: Array<{ pathFingerprints: Record<string, string>; outlines: Record<string, unknown>[]; courseRef?: string; impactFingerprint?: string }>;
	/** 保存大纲时后端要求先确认的影响。 */
	outlineConflicts: OutlineRebuildImpact[];
	/** 保存时已有大纲、被后端跳过的课程。 */
	outlinesAlreadySaved: Set<string>;
	/** When true the batch save answers 409 (path changed meanwhile). */
	saveConflict: boolean;
	resource: FakeResources;
	forest: {
		material: ForestMaterial;
		lookups: Array<{ userUid: string; quizId: string | null }>;
	};
	report: {
		summary: string;
		evidence: Map<string, string>;
		reads: Array<{ tool: string; id: string }>;
		validations: Array<{ narrative: any; details: Record<string, string> }>;
		/** Return an issue string to reject the narrative; undefined accepts it. */
		reject: (narrative: any, details: Record<string, string>) => string | undefined;
	};
}

export interface FakeResources {
	/** Overrides prepare outright (refused / needs_focus ...). */
	prepareOverride: ResourcePrepare | null;
	sections: string[];
	locked: boolean;
	prepares: Array<{ chapterRef: string; mode: string; focus?: string; confirmResume?: true }>;
	finishes: Array<{ chapterId: string; succeeded: string[]; leaseId: string }>;
	renews: Array<{ chapterId: string; leaseId: string }>;
	/** What renewals answer; false = another run now holds the chapter. */
	renewResult: boolean;
	saves: Array<{ sectionId: string; phase: ResourcePhase; value?: unknown; failure?: string; at: number }>;
	checkpoints: Map<string, Partial<Record<ResourcePhase, string>>>;
	markdownFocus: string[];
	validations: Array<{ sectionId: string; markdown: string }>;
	/** Section ids whose animation (model and template) always fails. */
	animationBroken: Set<string>;
	/** Sections whose model animation fails validation but whose template works. */
	animationNeedsTemplate: Set<string>;
	videoMode: "available" | "unavailable" | "throws";
	videoVerifies: string[];
	videoComposes: Array<{ videos: Array<{ brief_id: string; url: string }>; unavailable_reason?: string }>;
	/** Issues returned (in order) by composeVideo before it starts accepting. */
	videoComposeIssue: string[] | null;
	videoDelayMs: number;
	videoSpans: Array<{ sectionId: string; start: number; end: number }>;
	animationSpans: Array<{ sectionId: string; start: number; end: number }>;
	failSaveOf: { sectionId: string; phase: ResourcePhase } | null;
	markdownDelayMs: Record<string, number>;
}

/** 只模拟后端最关键的一条规则：每章至少一个小节。完整规则在后端测试里。 */
function composeGeneralOutline(course: OutlineSourceCourse, sections: Array<Record<string, any>>): Record<string, unknown> {
	const chapters = sections.filter((s) => !s.parent_section_id);
	const empty = chapters.find((c) => !sections.some((s) => s.parent_section_id === c.section_id));
	if (empty) throw new BackendBusinessError(422, `第 ${empty.section_id} 章至少要有一个小节。`);
	return {
		course_id: course.course_node_id,
		course_name: course.course_name,
		grade_year: course.grade_year,
		source_mode: "general",
		sections: sections.map((s) => ({ ...s, depth: s.parent_section_id ? 2 : 1 })),
	};
}

/** 假后端的影响快照：指纹随内容变化。 */
export const impactOf = (warnings: string[]): PathImpact => ({ removed_courses: [], warnings, fingerprint: `fp:${warnings.join("|")}` });

export function fakeBackend(): FakeBackend {
	const backend: FakeBackend = {
		users: new Map(),
		kb: { overview: { textbook_count: 0, gap_count: 1, textbooks: [], gaps: [{ gap_id: "g1", topic: "操作系统", status: "open", student_goals: [] }] }, rejectUrls: new Set(), verified: [] },
		down: false,
		calls: [],
		runtimeConfigs: new Map(),
		usage: [],
		savedCredentials: [],
		contexts: new Map(),
		turns: [],
		profiles: [],
		overviews: new Map(),
		order: [],
		textbooks: [],
		textbookOutlines: new Map(),
		textbookLookups: [],
		gaps: [],
		impactWarnings: () => [],
		impactCalls: [],
		snapshots: [],
		assembleFailures: [],
		assembled: [],
		turnResults: [],
		savedPaths: [],
		pathConflicts: [],
		outlineContext: "请先生成学习路径。",
		outlineLookups: [],
		composeAlwaysFail: new Set(),
		composed: [],
		savedOutlines: [],
		outlineConflicts: [],
		outlinesAlreadySaved: new Set(),
		saveConflict: false,
		forest: {
			material: { chapter_title: "进程管理", sections: [{ section_id: "1.1", title: "进程", markdown: "进程是资源分配的基本单位。" }], submitted: false },
			lookups: [],
		},
		report: {
			summary: '{"stats":{"attempts":1},"evidence":[{"id":"quiz:q1"},{"id":"chapter:c1"}]}',
			evidence: new Map([
				["quiz:q1", "第二题循环边界出错"],
				["chapter:c1", "章节正文"],
			]),
			reads: [],
			validations: [],
			reject: () => undefined,
		},
		resource: {
			prepareOverride: null,
			sections: ["1.1", "1.2", "1.3"],
			locked: false,
			prepares: [],
			finishes: [],
			renews: [],
			renewResult: true,
			saves: [],
			checkpoints: new Map(),
			markdownFocus: [],
			validations: [],
			animationBroken: new Set(),
			animationNeedsTemplate: new Set(),
			videoMode: "available",
			videoVerifies: [],
			videoComposes: [],
			videoComposeIssue: null,
			videoDelayMs: 40,
			videoSpans: [],
			animationSpans: [],
			failSaveOf: null,
			markdownDelayMs: {},
		},
		async prepareResourceGeneration(_uid, courseId, chapterRef, mode, focus, confirmResume) {
			const r = backend.resource;
			r.prepares.push({ chapterRef, mode, ...(focus ? { focus } : {}), ...(confirmResume ? { confirmResume } : {}) });
			if (r.prepareOverride) return structuredClone(r.prepareOverride);
			if (r.locked) return { status: "busy", message: "这一章正在生成中，请等它完成后再试；如果生成意外中断，约 2 分钟后可以重新发起。" };
			r.locked = true;
			const sections: ResourceSectionInfo[] = r.sections.map((id) => ({
				section_id: id,
				title: `小节 ${id}`,
				checkpoints: { ...(r.checkpoints.get(id) ?? {}) },
				has_composed: r.checkpoints.get(id)?.compose === "completed",
				has_markdown: Boolean(r.checkpoints.get(id)?.markdown),
			}));
			return {
				status: "ready",
				course_id: courseId,
				course_name: "课程",
				chapter_section_id: chapterRef || "1",
				lease_id: `lease-${r.prepares.length}`,
				sections,
			};
		},
		async finishResourceGeneration(_uid, _course, chapterId, succeeded, leaseId) {
			backend.resource.finishes.push({ chapterId, succeeded, leaseId });
			backend.resource.locked = false;
		},
		async renewResourceGeneration(_uid, _course, chapterId, leaseId) {
			backend.resource.renews.push({ chapterId, leaseId });
			return backend.resource.renewResult;
		},
		async getMarkdownPrompt(_uid, _course, _sectionId, focus) {
			backend.resource.markdownFocus.push(focus);
			await new Promise((r) => setTimeout(r, backend.resource.markdownDelayMs[_sectionId] ?? 0));
			return { system_prompt: "你是小节教学文档智能体。", query: `请为小节 ${_sectionId} 生成文档。` };
		},
		async validateMarkdown(_uid, _course, sectionId, submission) {
			const raw = submission.markdown;
			backend.resource.validations.push({ sectionId, markdown: raw });
			if (!raw.includes("## 学习目标")) return { ok: false, issue: "缺少“学习目标”标题。" };
			return { ok: true, value: { section_id: sectionId, markdown: raw } };
		},
		async getVideoContext(_uid, _course, sectionId) {
			const r = backend.resource;
			const start = Date.now();
			await new Promise((resolve) => setTimeout(resolve, r.videoDelayMs));
			r.videoSpans.push({ sectionId, start, end: Date.now() });
			if (r.videoMode === "throws") throw new BackendBusinessError(502, "视频源不可用");
			return { section: { title: sectionId }, video_briefs: [{ video_id: "v1", title: "示例", purpose: "讲清概念" }] };
		},
		async verifyVideo(url) {
			backend.resource.videoVerifies.push(url);
			return { ok: true, url, title: "时间复杂度入门讲解", text: "讲解" };
		},
		async composeVideo(_uid, _course, sectionId, body) {
			const r = backend.resource;
			r.videoComposes.push(body);
			if (r.videoComposeIssue) return { ok: false, issue: r.videoComposeIssue.shift() ?? "" } as never;
			if (body.videos.length === 0 || r.videoMode === "unavailable") {
				return { ok: true, status: "unavailable", value: { section_id: sectionId, status: "unavailable", videos: [] } };
			}
			return { ok: true, status: "available", value: { section_id: sectionId, status: "available", videos: body.videos } };
		},
		async getAnimationPrompt(_uid, _course, _sectionId) {
			return { needed: true, system_prompt: "你是 HTML 动画智能体。", query: "请生成动画。" };
		},
		async validateAnimations(_uid, _course, sectionId, animations, fallback) {
			const r = backend.resource;
			const start = Date.now();
			await new Promise((resolve) => setTimeout(resolve, 30));
			r.animationSpans.push({ sectionId, start, end: Date.now() });
			if (r.animationBroken.has(sectionId)) return { ok: false, issue: "动画结构不合格。" };
			if (fallback) return { ok: true, value: { section_id: sectionId, animations: [{ animation_id: "anim_1", html: "<div class='section-animation'>template</div>" }] } };
			if (r.animationNeedsTemplate.has(sectionId)) return { ok: false, issue: "缺少交互控件。" };
			const first = (animations as Array<{ html?: string }>)[0];
			if (!first?.html?.includes("section-animation")) return { ok: false, issue: "根节点必须包含 section-animation。" };
			return { ok: true, value: { section_id: sectionId, animations } };
		},
		async getForestMaterial(userUid, _course, _chapter, quizId) {
			backend.forest.lookups.push({ userUid, quizId });
			return backend.forest.material;
		},
		async getReportContext() {
			return {
				summary: backend.report.summary,
				evidence_ids: [...backend.report.evidence.keys()],
				tools: {},
				has_attempts: true,
			};
		},
		async readReportEvidence(_uid, tool, id) {
			backend.report.reads.push({ tool, id });
			const text = backend.report.evidence.get(id);
			return text === undefined ? { ok: false, issue: "报告工具请求超出本次证据范围" } : { ok: true, text };
		},
		async validateReport(_uid, narrative, details) {
			backend.report.validations.push({ narrative, details });
			const issue = backend.report.reject(narrative, details);
			// 与后端 GrowthReport（backend/app/report_schemas.py）同形：契约夹具会被前端按真实形状解析。
			return issue ? { ok: false, issue } : { ok: true, report: { ...(narrative as object), ...REPORT_ENVELOPE } };
		},
		async saveSectionResource(_uid, _course, sectionId, body) {
			const r = backend.resource;
			if (r.failSaveOf && r.failSaveOf.sectionId === sectionId && r.failSaveOf.phase === body.phase && !body.failure) {
				throw new BackendBusinessError(500, "存储异常");
			}
			r.saves.push({ sectionId, phase: body.phase, value: body.value, failure: body.failure, at: Date.now() });
			const current = r.checkpoints.get(sectionId) ?? {};
			current[body.phase] = body.failure ? "failed" : "completed";
			r.checkpoints.set(sectionId, current);
		},
		async getOutlineSourceContext(_userUid, courseRef) {
			backend.outlineLookups.push(courseRef);
			if (typeof backend.outlineContext === "string") throw new BackendBusinessError(422, backend.outlineContext);
			return structuredClone(backend.outlineContext);
		},
		async composeOutline(_userUid, course, naming: any) {
			backend.composed.push({ course: course.course_name, naming });
			if (backend.composeAlwaysFail.has(course.course_name)) throw new BackendBusinessError(422, "章节命名始终不合规。");
			if (course.source_mode === "general") return { outline: composeGeneralOutline(course, naming.sections) };
			const texts = (naming.section_texts ?? {}) as Record<string, any>;
			const missing = course.skeleton.filter((s) => !texts[s.section_id]).map((s) => s.section_id);
			if (missing.length > 0) throw new BackendBusinessError(422, `缺少章节文案：${missing.join("、")}`);
			for (const [id, t] of Object.entries(texts)) {
				const visible = `${t.title}\n${t.description}\n${(t.key_knowledge_points ?? []).join("\n")}`;
				if (/sec_\d/i.test(visible)) throw new BackendBusinessError(422, `章节 ${id} 的可见文案包含教材内部编号（如 sec_1_1）。`);
				if (/[A-Za-z]{4,}/.test(visible)) throw new BackendBusinessError(422, "课程大纲可见文案不能直接暴露英文教材标题。");
			}
			return {
				outline: {
					course_id: course.course_node_id,
					course_name: course.course_name,
					grade_year: course.grade_year,
					personalization_summary: naming.personalization_summary,
					sections: course.skeleton.map((s) => ({ ...s, title: texts[s.section_id].title })),
				},
			};
		},
		async saveOutlines(_userUid, pathFingerprints, outlines, courseRef, impactFingerprint) {
			if (backend.saveConflict) throw new BackendBusinessError(409, "学习路径已更新，请重新生成课程大纲。");
			backend.order.push("save_outlines");
			const conflict = backend.outlineConflicts.shift();
			if (conflict) throw new OutlineRebuildConflict(conflict);
			backend.savedOutlines.push({ pathFingerprints, outlines, courseRef, impactFingerprint });
			return { saved_course_ids: outlines.map((o) => String(o.course_id)).filter((id) => !backend.outlinesAlreadySaved.has(id)) };
		},
		async getKnowledgeBaseOverview() {
			return structuredClone(backend.kb.overview);
		},
		async verifyTextbookSource(candidate) {
			backend.kb.verified.push(candidate);
			if (backend.kb.rejectUrls.has(String(candidate.source_url))) {
				return { accepted: false, reason: "source_url 无法访问。", source_result: null };
			}
			return {
				accepted: true,
				reason: "",
				source_result: {
					source_result_id: `source-result-${backend.kb.verified.length}`,
					title: candidate.title,
					source_url: candidate.source_url,
					source_type: candidate.source_type,
					already_imported: false,
					textbook_id: null,
				},
			};
		},
		async listPublishedTextbooks(page = {}) {
			backend.textbookLookups.push(page.offset ? `list@${page.offset}` : "list");
			backend.order.push("textbooks");
			const needle = (page.query ?? "").toLowerCase();
			const rows = backend.textbooks.filter((t) => !needle || `${t.title} ${t.tags.join(" ")}`.toLowerCase().includes(needle));
			const offset = page.offset ?? 0;
			return structuredClone({ textbooks: rows.slice(offset, offset + (page.limit ?? 50)), total: rows.length, offset });
		},
		async openTextbook(textbookId) {
			backend.textbookLookups.push(`open:${textbookId}`);
			const outline = backend.textbookOutlines.get(textbookId);
			if (!outline) throw new BackendBusinessError(404, "教材不存在或未发布。");
			return {
				textbook_id: textbookId,
				title: outline.title,
				numbered: true,
				chapters: [
					{ chapter: 1, label: "第 1 章", has_title: false, first_section_title: outline.sections[0]!.title, section_count: outline.sections.length },
				],
			};
		},
		async openChapter(textbookId, chapter, offset = 0) {
			backend.textbookLookups.push(`chapter:${textbookId}/${chapter}${offset ? `@${offset}` : ""}`);
			const outline = backend.textbookOutlines.get(textbookId);
			if (!outline || chapter !== 1) throw new BackendBusinessError(404, "章不存在。");
			return {
				textbook_id: textbookId,
				title: outline.title,
				chapter,
				label: "第 1 章",
				sections: outline.sections.slice(offset, offset + 60).map((section) => ({ ...section, back_matter: false })),
				total: outline.sections.length,
				offset,
			};
		},
		async readSection(textbookId, sectionId, offset = 0) {
			backend.textbookLookups.push(`read:${textbookId}/${sectionId}`);
			const section = backend.textbookOutlines.get(textbookId)?.sections.find((row) => row.section_id === sectionId);
			if (!section) throw new BackendBusinessError(404, "教材小节不存在。");
			const textbook_title = backend.textbookOutlines.get(textbookId)!.title;
			return { textbook_id: textbookId, textbook_title, section_id: sectionId, title: section.title, chapter: 1, text: "正文", total_chars: offset + 2, offset };
		},
		async searchSections(query) {
			backend.textbookLookups.push(`search:${query}`);
			const results = [...backend.textbookOutlines.values()].flatMap((outline) =>
				outline.sections.slice(0, 1).map((section) => ({
					textbook_id: outline.textbook_id,
					textbook_title: outline.title,
					chapter: 1,
					chapter_label: "第 1 章",
					section_id: section.section_id,
					section_title: section.title,
					snippet: "片段",
					score: 0.5,
				})),
			);
			return { mode: "vector", results, published_total: backend.textbooks.length, searchable_total: backend.textbooks.length };
		},
		async registerKnowledgeGap(topic, summary) {
			const gapId = `gap-${backend.gaps.length + 1}`;
			backend.gaps.push({ topic, summary, gapId });
			return gapId;
		},
		async getPathImpact(_userUid, gradeYear, intakeCourses) {
			const courses = intakeCourses as Array<{ title: string; source_mode?: string; source_textbook_title?: string }>;
			// 与后端一致：教材课缺教材名，绑定没变也会被拒绝。
			const unnamed = courses.find((course) => course.source_mode !== "general" && !course.source_textbook_title);
			if (unnamed) throw new BackendBusinessError(422, `课程《${unnamed.title}》没有绑定教材小节（缺少教材名）。`);
			backend.impactCalls.push({ gradeYear, titles: courses.map((course) => course.title) });
			return impactOf(backend.impactWarnings(gradeYear, courses));
		},
		async getProgressSnapshots() {
			return structuredClone(backend.snapshots);
		},
		async assembleLearningPath(_userUid, gradeYear, body) {
			backend.assembled.push({ gradeYear, plan: body.plan });
			const failure = backend.assembleFailures.shift();
			if (failure) throw new BackendBusinessError(422, failure);
			const courses = body.intake_courses as Array<{ title: string; source_textbook_id: string }>;
			const nodes = courses.map((course, index) => ({
				course_node_id: `${gradeYear}_course_${index + 1}`,
				course_or_chapter_theme: course.title,
				source_textbook_id: course.source_textbook_id,
			}));
			const completed = backend.snapshots.find((s) => s.grade_year === gradeYear)?.completed_courses ?? 0;
			const current = nodes[Math.min(completed, nodes.length - 1)]!;
			return {
				path_data: {
					schema_version: "learning_path.v2.course_node",
					grade_plans: { [gradeYear]: { course_nodes: nodes } },
					current_learning_course: { ...current, progress_state: "in_progress", next_action: "先完成需求拆解" },
				},
			};
		},
		async saveYearLearningPath(userUid, gradeYear, topic, path, impactFingerprint) {
			const conflict = backend.pathConflicts.shift();
			if (conflict) throw new PathImpactConflict(conflict);
			backend.order.push("save_path");
			backend.savedPaths.push({ userUid, gradeYear, topic, path, impactFingerprint });
			return { path_data: path };
		},
		async getChatContext(sessionId, userUid) {
			backend.calls.push(`context:${sessionId}`);
			const context = backend.contexts.get(`${userUid}:${sessionId}`);
			if (!context) throw new BackendBusinessError(404, "会话不存在");
			return structuredClone(context);
		},
		async persistTurn(sessionId, userUid, turn) {
			if (turn.profile_update) {
				backend.order.push("profile");
				backend.profiles.push({ userUid, profile: turn.profile_update.profile });
			}
			backend.order.push("persist");
			backend.turns.push({ sessionId, userUid, turn });
			return backend.turnResults.shift() ?? { persisted: turn.assistant_message ? "full" : "user_only" };
		},
		async getLearningOverview(userUid) {
			backend.calls.push(`overview:${userUid}`);
			const overview = backend.overviews.get(userUid);
			if (!overview) throw new Error(`no overview for ${userUid}`);
			return overview;
		},
		async getModelRuntimeConfig(uid) {
			backend.calls.push(`runtime:${uid}`);
			if (backend.down) throw internalServiceUnavailable();
			const config = backend.runtimeConfigs.get(uid);
			if (!config) throw new Error(`no runtime config for ${uid}`);
			return config;
		},
		async oauthRefreshLock() {
			return { outcome: "unchanged" } as never;
		},
		async saveOAuthCredential(userUid, providerId, credential) {
			backend.savedCredentials.push({ userUid, providerId, credential });
		},
		async postModelUsage(userUid, usage) {
			backend.usage.push({ userUid, usage });
		},
		async getInternalHealth() {
			backend.calls.push("health");
			if (backend.down) throw internalServiceUnavailable();
			return { status: "ok", database: "connected" };
		},
		async getUserAuthStatus(uid) {
			backend.calls.push(`user:${uid}`);
			if (backend.down) throw internalServiceUnavailable();
			return (
				backend.users.get(uid) ?? { user_uid: uid, exists: false, role: null, is_active: false }
			);
		},
	};
	return backend;
}

export function makeApp(backend: BackendClient, config = testConfig()) {
	const lines: string[] = [];
	const app = createApp({ config, backend, logSink: (line) => lines.push(line) });
	return { app, lines };
}

export async function signToken(
	sub: string | undefined,
	options: { secret?: string; expiresIn?: string | number; alg?: "HS256" | "HS512" } = {},
): Promise<string> {
	const jwt = new SignJWT({}).setProtectedHeader({ alg: options.alg ?? "HS256" });
	if (sub !== undefined) jwt.setSubject(sub);
	jwt.setExpirationTime(options.expiresIn ?? "2h");
	return jwt.sign(new TextEncoder().encode(options.secret ?? JWT_SECRET));
}

/** The video and animation plan a real markdown agent submits with its document. */
export const SECTION_BRIEFS = {
	video_briefs: [
		{
			video_id: "video_1",
			title: "栈和队列讲解",
			target_markdown_heading: "核心概念",
			target_paragraph_summary: "解释栈后进先出、队列先进先出",
			purpose: "看懂两种接口的区别",
			search_terms: ["栈和队列的区别", "后进先出", "先进先出"],
		},
	],
	animation_briefs: [
		{
			animation_id: "anim_1",
			title: "入栈与出栈",
			concept: "栈只在顶部进出",
			target_markdown_heading: "步骤讲解",
			target_paragraph_summary: "依次压入 3、5、7 再弹出",
			simulation_type: "data_structure_stack",
			visual_model: {
				entities: [
					{ id: "top", kind: "pointer", label: "栈顶" },
					{ id: "n3", kind: "value", label: "3" },
				],
				relations: [{ from: "top", to: "n3", kind: "points_to" }],
			},
			timeline: [
				{ step: 1, action: "push", target: "n3", caption: "压入 3" },
				{ step: 2, action: "pop", target: "n3", caption: "弹出 3" },
			],
			layout: "竖直的栈",
			interaction: "点击单步",
			success_check: ["DOM 中包含 栈顶"],
		},
	],
};
