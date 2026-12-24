import {
	DEMO_ADMIN_TEXTBOOKS,
	DEMO_ADMIN_USER,
	DEMO_BRANCH_OVERVIEW,
	DEMO_CANOPY,
	DEMO_COURSE_ID,
	DEMO_GROWTH_REPORT,
	DEMO_LEAF_BASE,
	DEMO_MODEL_CATALOG,
	DEMO_MODEL_CONFIG,
	DEMO_PROFILE_DASHBOARD,
	DEMO_QUIZ,
	DEMO_USAGE_SUMMARY,
	DEMO_USER,
	SECTION_1_1_COMPOSED,
	SECTION_1_2_COMPOSED,
} from "./demoData";

interface SseEvent {
	event: string;
	data: unknown;
	delayMs: number;
}

function jsonResponse(data: unknown, status = 200): Response {
	return new Response(JSON.stringify(data), {
		status,
		headers: { "Content-Type": "application/json" },
	});
}

function sseResponse(
	events: SseEvent[],
	signal?: AbortSignal | null,
): Response {
	const encoder = new TextEncoder();
	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			let cancelled = false;
			let timer: number | undefined;
			const cleanup = () => {
				cancelled = true;
				if (timer !== undefined) window.clearTimeout(timer);
			};
			signal?.addEventListener("abort", () => {
				cleanup();
				try {
					controller.error(new DOMException("aborted", "AbortError"));
				} catch {
					/* already closed */
				}
			});
			const push = (index: number) => {
				if (cancelled) return;
				if (index >= events.length) {
					controller.close();
					return;
				}
				const item = events[index];
				timer = window.setTimeout(() => {
					if (cancelled) return;
					const chunk = `event: ${item.event}\ndata: ${JSON.stringify(item.data)}\n\n`;
					controller.enqueue(encoder.encode(chunk));
					push(index + 1);
				}, item.delayMs);
			};
			push(0);
		},
	});
	return new Response(stream, {
		status: 200,
		headers: {
			"Content-Type": "text/event-stream",
			"Cache-Control": "no-cache",
		},
	});
}

function extractPathname(input: RequestInfo | URL): string {
	const raw =
		typeof input === "string"
			? input
			: input instanceof URL
				? input.href
				: input.url;
	try {
		return new URL(raw, window.location.origin).pathname;
	} catch {
		return raw;
	}
}

function parseBody(init?: RequestInit): Record<string, unknown> {
	if (!init?.body || typeof init.body !== "string") return {};
	try {
		return JSON.parse(init.body) as Record<string, unknown>;
	} catch {
		return {};
	}
}

function createLeafState() {
	return {
		...DEMO_LEAF_BASE,
		section_composed_markdowns: {
			"1.1": SECTION_1_1_COMPOSED,
			"1.2": SECTION_1_2_COMPOSED,
		} as Record<string, unknown>,
		section_progress: {
			"1.1": {
				markdown: "completed",
				video: "completed",
				animation: "completed",
				compose: "completed",
			},
			"1.2": {
				markdown: "completed",
				video: "completed",
				animation: "completed",
				compose: "completed",
			},
		} as Record<string, Record<string, string>>,
		chapter_progress: DEMO_LEAF_BASE.chapter_progress.map((item) => ({
			...item,
		})),
	};
}

function buildLeafStreamEvents(
	courseId: string,
	chapterId: string,
): SseEvent[] {
	const ids = chapterId === "2" ? ["2.1"] : ["1.1", "1.2"];
	const events: SseEvent[] = [
		{
			event: "agent_calling",
			delayMs: 120,
			data: {
				agent: "section_markdown_agent",
				phase: "markdown",
				status: "queued",
				stepId: `leaf-chapter-${chapterId}`,
				message: `正在为第 ${chapterId} 章准备 ${ids.length} 个小节`,
				label: "章节资源调度智能体",
				course_id: courseId,
				chapter_section_id: chapterId,
				kind: "course_resource_chapter",
				section_ids: ids,
			},
		},
	];
	for (const id of ids) {
		events.push(
			{
				event: "agent_progress",
				delayMs: 260,
				data: {
					agent: "section_markdown_agent",
					agent_order: 1,
					phase: "markdown",
					status: "running",
					stepId: `leaf-section-${id}-markdown`,
					message: "正在生成讲解与资源要求",
					label: `${id} 文案`,
					success: false,
					course_id: courseId,
					chapter_section_id: chapterId,
					section_id: id,
					kind: "course_resource_section",
				},
			},
			{
				event: "agent_result",
				delayMs: 520,
				data: {
					agent: "section_markdown_agent",
					agent_order: 1,
					phase: "markdown",
					status: "completed",
					stepId: `leaf-section-${id}-markdown`,
					message: "文案已生成，正在并行检索视频与生成动画",
					label: `${id} 文案`,
					success: true,
					course_id: courseId,
					chapter_section_id: chapterId,
					section_id: id,
					kind: "course_resource_section",
				},
			},
			{
				event: "agent_progress",
				delayMs: 220,
				data: {
					agent: "section_video_search_agent",
					agent_order: 2,
					phase: "video",
					status: "running",
					stepId: `leaf-section-${id}-video`,
					message: "正在检索教学视频",
					label: `${id} 视频`,
					success: false,
					course_id: courseId,
					chapter_section_id: chapterId,
					section_id: id,
					kind: "course_resource_section",
				},
			},
			{
				event: "agent_progress",
				delayMs: 120,
				data: {
					agent: "section_html_animation_agent",
					agent_order: 3,
					phase: "animation",
					status: "running",
					stepId: `leaf-section-${id}-animation`,
					message: "正在生成交互动画",
					label: `${id} 动画`,
					success: false,
					course_id: courseId,
					chapter_section_id: chapterId,
					section_id: id,
					kind: "course_resource_section",
				},
			},
			{
				event: "agent_result",
				delayMs: 420,
				data: {
					agent: "section_video_search_agent",
					agent_order: 2,
					phase: "video",
					status: "completed",
					stepId: `leaf-section-${id}-video`,
					message: "视频阶段完成",
					label: `${id} 视频`,
					success: true,
					course_id: courseId,
					chapter_section_id: chapterId,
					section_id: id,
					kind: "course_resource_section",
				},
			},
			{
				event: "agent_result",
				delayMs: 280,
				data: {
					agent: "section_html_animation_agent",
					agent_order: 3,
					phase: "animation",
					status: "completed",
					stepId: `leaf-section-${id}-animation`,
					message: "动画生成完成",
					label: `${id} 动画`,
					success: true,
					course_id: courseId,
					chapter_section_id: chapterId,
					section_id: id,
					kind: "course_resource_section",
				},
			},
			{
				event: "agent_result",
				delayMs: 260,
				data: {
					agent: "compose_resource",
					agent_order: 4,
					phase: "compose",
					status: "completed",
					stepId: `leaf-section-${id}-compose`,
					message: "本小节资源已拼装完成",
					label: `${id} 拼装`,
					success: true,
					course_id: courseId,
					chapter_section_id: chapterId,
					section_id: id,
					kind: "course_resource_section",
				},
			},
		);
	}
	events.push({
		event: "generation_completed",
		delayMs: 180,
		data: {
			outcome: "completed",
			message: "本章教学内容已生成（演示回放）。",
			chapter_section_id: chapterId,
			succeeded: ids,
			failed: [],
		},
	});
	return events;
}

function buildGradeAttempt(body: Record<string, unknown>) {
	return {
		attempt_id: "attempt-demo-ch1",
		quiz_id: DEMO_QUIZ.quiz_id,
		quiz_version: DEMO_QUIZ.quiz_version,
		score: 96,
		passed: true,
		answers: (body.answers as Record<string, unknown>) ?? { q1: "C" },
		grading_result: {
			score: 96,
			passed: true,
			summary: "概念与代码实现准确，已解锁第二章。",
			question_results: [
				{
					question_id: "q1",
					score: 30,
					max_score: 30,
					correct: true,
					feedback: "正确：4! = 24 > 16 = 2^4。",
				},
				{
					question_id: "q2",
					score: 26,
					max_score: 30,
					correct: true,
					feedback: "主项思路正确，补充阈值 n0 后更严谨。",
				},
				{
					question_id: "q3",
					score: 40,
					max_score: 40,
					correct: true,
					feedback: "循环结构清晰，每步增量更新无重复计算。",
				},
			],
		},
		created_at: new Date().toISOString(),
	};
}

let installed = false;

export function installDemoFetch(): void {
	if (installed) return;
	installed = true;

	const leafState = createLeafState();
	let latestAttempt: Record<string, unknown> | null = null;
	const nativeFetch = window.fetch.bind(window);
	const chatSession = {
		session_id: "demo-session-1",
		user_uid: DEMO_USER.uid,
		messages: [
			{
				id: "m1",
				role: "user",
				content: "指针还不熟，想把数据结构扎实，帮我排一下大一的课",
				created_at: "2026-12-18T09:00:00Z",
			},
			{
				id: "m2",
				role: "assistant",
				content:
					"已根据你的目标和《开放数据结构》目录生成大一课程草案：包含数学基础与复杂度分析、基于数组的结构、C 语言指针与内存管理（无对应教材，由 AI 编写）等 6 门课。你可以在繁枝页查看完整路径，也可以在叶茂页直接体验生成与交互动画。",
				created_at: "2026-12-18T09:00:08Z",
			},
		],
		profile: DEMO_PROFILE_DASHBOARD.profile,
		year_learning_paths: null,
		latest_grade_year: "year_1",
		course_knowledge: null,
		updated_at: "2026-12-18T09:00:08Z",
	};

	window.fetch = async (
		input: RequestInfo | URL,
		init?: RequestInit,
	): Promise<Response> => {
		const path = extractPathname(input);
		if (!path.startsWith("/api/")) {
			return nativeFetch(input, init);
		}
		const method = (init?.method ?? "GET").toUpperCase();
		const body = parseBody(init);

		// Auth
		if (path === "/api/auth/login" || path === "/api/auth/register") {
			const account = String(body.account ?? body.identifier ?? "");
			const user = account.includes("admin") ? DEMO_ADMIN_USER : DEMO_USER;
			return jsonResponse({
				access_token: "demo-access-token",
				token_type: "bearer",
				auth_type: "password",
				user,
			});
		}
		if (path === "/api/auth/me") return jsonResponse(DEMO_USER);

		// Profile / Branch / Canopy / Learning Path
		if (path === "/api/profile/dashboard") {
			return jsonResponse(DEMO_PROFILE_DASHBOARD);
		}
		if (path === "/api/branch/overview") {
			return jsonResponse(DEMO_BRANCH_OVERVIEW);
		}
		if (path === "/api/learning-path/me") {
			return jsonResponse({ years: DEMO_BRANCH_OVERVIEW.years });
		}
		if (path === "/api/student/matched-program") return jsonResponse(null);
		if (path === "/api/branch/canopy") return jsonResponse(DEMO_CANOPY);
		if (path === "/api/branch/canopy/report/stream") {
			return sseResponse(
				[
					{
						event: "report_stage",
						delayMs: 250,
						data: { stage: "collecting" },
					},
					{ event: "report_stage", delayMs: 420, data: { stage: "analyzing" } },
					{ event: "report_stage", delayMs: 480, data: { stage: "writing" } },
					{
						event: "report_completed",
						delayMs: 420,
						data: DEMO_GROWTH_REPORT,
					},
				],
				init?.signal,
			);
		}

		// Leaf
		const leafGenMatch = path.match(
			/^\/api\/leaf\/courses\/([^/]+)\/chapters\/([^/]+)\/generate$/,
		);
		if (leafGenMatch) {
			const [, courseId, chapterId] = leafGenMatch;
			if (chapterId === "2") {
				leafState.section_composed_markdowns["2.1"] = {
					section_id: "2.1",
					parent_section_id: "2",
					title: "嵌套循环的执行次数",
					markdown: "# 嵌套循环的执行次数",
					generated_at: new Date().toISOString(),
					blocks: [
						{
							type: "markdown",
							markdown:
								"## 学习目标\n\n- 写出内层循环上界随外层变化时的总执行次数\n\n## 核心概念\n\n$$\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2} = O(n^2)$$\n\n## 来源\n\n演示环境合成内容。",
						},
					],
				};
				leafState.section_progress["2.1"] = {
					markdown: "completed",
					video: "completed",
					animation: "completed",
					compose: "completed",
				};
			}
			return sseResponse(
				buildLeafStreamEvents(decodeURIComponent(courseId), chapterId),
				init?.signal,
			);
		}
		if (path.startsWith("/api/leaf/courses/")) {
			return jsonResponse(leafState);
		}

		// Forest
		if (/^\/api\/forest\/courses\/.+\/quiz$/.test(path)) {
			return jsonResponse({
				course: leafState.course,
				chapter: leafState.sections[0],
				quiz: DEMO_QUIZ,
				latest_attempt: latestAttempt,
				progress: {
					course_node_id: DEMO_COURSE_ID,
					chapter_id: "1",
					state: latestAttempt ? "passed" : "available",
					best_score: latestAttempt ? 96 : 0,
					latest_attempt_id: latestAttempt ? "attempt-demo-ch1" : null,
					passed_at: latestAttempt ? new Date().toISOString() : null,
					updated_at: new Date().toISOString(),
				},
				next_unlocked_chapter_id: latestAttempt ? "2" : null,
				next_course_id: null,
			});
		}
		if (/^\/api\/forest\/quizzes\/[^/]+\/attempts\/stream$/.test(path)) {
			const attempt = buildGradeAttempt(body);
			latestAttempt = attempt;
			leafState.chapter_progress[0] = {
				...leafState.chapter_progress[0],
				state: "passed",
				best_score: 96,
			};
			leafState.chapter_progress[1] = {
				...leafState.chapter_progress[1],
				state: "available",
			};
			return sseResponse(
				[
					{
						event: "status",
						delayMs: 300,
						data: { phase: "grading", message: "正在批改你的答案…" },
					},
					{
						event: "status",
						delayMs: 650,
						data: { phase: "analyzing", message: "正在分析学习进度…" },
					},
					{
						event: "done",
						delayMs: 520,
						data: {
							attempt,
							weaknesses: [],
							canopy_overview: DEMO_CANOPY,
							passing_score: 70,
							next_unlocked_chapter_id: "2",
							next_course_id: null,
							next_chapter: {
								section_id: "2",
								title: "第二章：分析真实代码",
								section_count: 1,
							},
						},
					},
				],
				init?.signal,
			);
		}
		if (path === "/api/forest/ai/stream") {
			const reply =
				"先看每次循环 `n` 加 1 后，`fact` 和 `power` 各自乘了什么：当 `n = 4` 时，`fact = 24` 首次大于 `power = 16`。";
			return sseResponse(
				[
					{ event: "chunk", delayMs: 180, data: { text: reply } },
					{ event: "done", delayMs: 160, data: { text: reply } },
				],
				init?.signal,
			);
		}
		if (/^\/api\/forest\/quizzes\/[^/]+\/submissions\//.test(path)) {
			return latestAttempt
				? jsonResponse(latestAttempt)
				: jsonResponse({ detail: "未找到提交记录" }, 404);
		}

		// Chat
		if (path === "/api/chat/start") {
			return jsonResponse({
				session_id: chatSession.session_id,
				reply_text: null,
				profile: chatSession.profile,
				year_learning_paths: null,
				latest_grade_year: "year_1",
				course_knowledge: null,
			});
		}
		if (path.startsWith("/api/chat/sessions/")) {
			return jsonResponse(chatSession);
		}
		if (path === "/api/chat/message") {
			const reply =
				"当前是 GitHub Pages 静态演示环境，没有连接真实大模型。你可以直接切换到「繁枝」查看课程路径、「叶茂」体验交互动画和原位生成、「成林」滑动提交测验、「成森」生成带证据的成长报告。";
			return sseResponse(
				[
					{
						event: "session_started",
						delayMs: 80,
						data: { session_id: chatSession.session_id },
					},
					{
						event: "text_chunk",
						delayMs: 220,
						data: { chunk: reply, full_text: reply },
					},
					{
						event: "message_completed",
						delayMs: 180,
						data: {
							session_id: chatSession.session_id,
							text: reply,
						},
					},
					{
						event: "session_completed",
						delayMs: 80,
						data: {
							session_id: chatSession.session_id,
							has_profile: true,
							has_paths: true,
							has_outline: true,
						},
					},
				],
				init?.signal,
			);
		}

		// Model Config & AI Gateway catalog
		if (path === "/api/model-config/usage") {
			return jsonResponse(DEMO_USAGE_SUMMARY);
		}
		if (path === "/api/model-config" && method === "GET") {
			return jsonResponse(DEMO_MODEL_CONFIG);
		}
		if (path === "/api/ai/models/catalog") {
			return jsonResponse(DEMO_MODEL_CATALOG);
		}
		if (path === "/api/ai/models/probe") {
			return jsonResponse({
				provider_id: String(body.provider_id ?? "deepseek"),
				model_id: String(body.model_id ?? "deepseek-chat"),
				text: { status: "ok", first_token_ms: 118, total_ms: 180 },
				tools: { status: "ok", first_token_ms: 164, total_ms: 210 },
				vision: { status: "skipped", reason: "模型未声明图片输入能力" },
			});
		}

		// Notices & Admin fallbacks
		if (path === "/api/knowledge-base/notices") return jsonResponse([]);
		if (path === "/api/admin/knowledge-base/textbooks") {
			return jsonResponse(DEMO_ADMIN_TEXTBOOKS);
		}
		if (path === "/api/admin/knowledge-base/sources") return jsonResponse([]);
		if (path === "/api/admin/knowledge-base/gaps") return jsonResponse([]);
		if (path === "/api/admin/accounts") return jsonResponse([DEMO_USER]);
		if (path === "/api/admin/data/overview") {
			return jsonResponse({
				total_users: 1,
				active_students: 1,
				total_courses: 6,
				total_quiz_attempts: 3,
			});
		}
		if (path === "/api/admin/data/cohorts") return jsonResponse([]);
		if (path === "/api/admin/data/programs") return jsonResponse([]);
		if (path === "/api/admin/program") return jsonResponse(null);

		return jsonResponse({ detail: "演示环境暂未模拟该接口" }, 404);
	};
}
