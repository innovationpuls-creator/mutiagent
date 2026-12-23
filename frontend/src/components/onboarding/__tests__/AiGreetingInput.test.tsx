import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import type React from "react";
import { useEffect } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, test, vi } from "vitest";
import {
	AiWidgetProvider,
	useAiWidget,
} from "../../../contexts/AiWidgetContext";
import { AuthProvider } from "../../../contexts/AuthContext";
import { actionStore, branchPathKey } from "../../../lib/ai-action";
import { LEAF_DATA_CHANGED_EVENT } from "../../../pages/leaf/leafDataEvents";
import { AiGreetingInput } from "../AiGreetingInput";

function pathStartButton() {
	return screen.queryByRole("button", { name: "生成学习路径" });
}

async function openDetails() {
	fireEvent.click(await screen.findByRole("button", { name: "执行详情" }));
}

function TestExpandedWrapper({ children }: { children: React.ReactNode }) {
	const { setWidgetState } = useAiWidget();
	useEffect(() => {
		setWidgetState("EXPANDED");
	}, [setWidgetState]);
	return <>{children}</>;
}

function renderWithRouter(ui: React.ReactElement) {
	return render(
		<AuthProvider>
			<AiWidgetProvider>
				<MemoryRouter>
					<TestExpandedWrapper>{ui}</TestExpandedWrapper>
				</MemoryRouter>
			</AiWidgetProvider>
		</AuthProvider>,
	);
}

const mockNavigate = vi.fn();

// 空对话会读一次画像概览决定开场白；这里的用例按顺序排好了 fetch 回包，
// 概览单独 mock，默认当作新同学（读不到）。
const fetchProfileDashboardMock = vi.hoisted(() => vi.fn());
vi.mock("../../../api/profile", () => ({
	// afterEach 会 reset 掉 mock 的实现：没有安排回包时一律当作读不到。
	fetchProfileDashboard: () =>
		fetchProfileDashboardMock() ?? Promise.reject(new Error("no dashboard")),
}));
// 草案查询同理：不占用用例排好的 fetch 顺序。
const fetchPendingDraftMock = vi.hoisted(() => vi.fn());
vi.mock("../../../api/studentState", () => ({
	fetchPendingDraft: () => fetchPendingDraftMock() ?? Promise.resolve(null),
}));
vi.mock("react-router-dom", async () => {
	const actual =
		await vi.importActual<typeof import("react-router-dom")>(
			"react-router-dom",
		);
	return {
		...actual,
		useNavigate: () => mockNavigate,
	};
});

function ExpandedWidget() {
	const { setWidgetState } = useAiWidget();

	useEffect(() => {
		setWidgetState("EXPANDED");
	}, [setWidgetState]);

	return <AiGreetingInput />;
}

function PendingMessageWidget() {
	const { openWithMessage } = useAiWidget();

	useEffect(() => {
		openWithMessage("开始第一门课");
	}, [openWithMessage]);

	return <AiGreetingInput />;
}

// 对话请求现在带每条消息自己的 turn_id（重试沿用，见 chatFlow.test）；这里固定它，好整段比对请求体。
const TURN_ID = "00000000-0000-4000-8000-000000000001";
beforeEach(() => {
	vi.spyOn(crypto, "randomUUID").mockReturnValue(TURN_ID);
});

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	window.history.replaceState({}, "", "/");
	window.sessionStorage.clear();
});

function stubLocalStorage(initial: Record<string, string> = {}) {
	const store = { ...initial };
	const api = {
		getItem: vi.fn((key: string) => store[key] ?? null),
		setItem: vi.fn((key: string, value: string) => {
			store[key] = value;
		}),
		removeItem: vi.fn((key: string) => {
			delete store[key];
		}),
	};
	vi.stubGlobal("localStorage", api);
	return { store, api };
}

function expandTimelineDetailsIfCollapsed() {
	const expandButton = screen.queryByRole("button", { name: /展开详情/ });
	if (expandButton) fireEvent.click(expandButton);
}

function makeRecoveredLearningPath() {
	return {
		schema_version: "learning_path.v2.course_node",
		learning_goal: {
			target_course_or_skill: "AI 应用开发",
			goal_type: "项目实践",
			desired_outcome: "完成一个 AI 功能模块",
			four_year_outcome: "形成 AI 应用开发能力",
		},
		learner_baseline: {
			current_grade: "大三",
			major: "软件工程",
			mastered_content: ["Python 基础"],
			weaknesses: ["部署经验不足"],
			constraints: ["时间有限"],
			weekly_available_time: "每周 8 小时",
		},
		planning_rules: {
			node_unit: "course_node",
			grade_boundary_rule: "按年级拆分",
			sequence_rule: "先基础后项目",
			resource_rule: "每个节点补充学习资源",
		},
		grade_plans: {
			year_1: {
				grade_id: "year_1",
				grade_name: "大一",
				grade_goal: "夯实基础",
				course_nodes: [],
			},
			year_2: {
				grade_id: "year_2",
				grade_name: "大二",
				grade_goal: "建立工程能力",
				course_nodes: [],
			},
			year_3: {
				grade_id: "year_3",
				grade_name: "大三",
				grade_goal: "完成 AI 项目闭环",
				course_nodes: [
					{
						course_node_id: "year_3_course_1",
						grade_id: "year_3",
						course_or_chapter_theme: "AI Agent 开发基础能力搭建",
						time_arrangement: {
							semester_scope: "上学期",
							duration: "6 周",
							pace_reason: "项目驱动",
						},
						course_goal: "完成最小功能闭环",
						prerequisite_node_ids: [],
						chapter_nodes: [],
						core_knowledge_points: [],
						key_points: ["接口接入"],
						difficult_points: ["错误处理"],
						learning_sequence: ["需求拆解", "接口接入"],
						knowledge_relations: [],
						downstream_resource_direction_ids: [],
						acceptance_criteria: ["完成一个可运行模块"],
					},
				],
			},
			year_4: {
				grade_id: "year_4",
				grade_name: "大四",
				grade_goal: "作品集沉淀",
				course_nodes: [],
			},
		},
		knowledge_graph: {
			global_relations: [],
			critical_paths: [],
		},
		resource_generation_contract: {
			downstream_agents: [],
			resource_directions: [],
		},
		dynamic_update_contract: {
			trackable_metrics: [],
			update_triggers: [],
			adjustment_strategy: "按周调整",
		},
		current_learning_course: {
			grade_id: "year_3",
			course_node_id: "year_3_course_1",
			course_or_chapter_theme: "AI Agent 开发基础能力搭建",
			course_goal: "完成最小功能闭环",
			time_arrangement: {
				semester_scope: "上学期",
				duration: "6 周",
				pace_reason: "项目驱动",
			},
			current_focus: "需求拆解",
			progress_state: "in_progress",
			next_action: "继续学习第一章",
		},
	};
}

function makeRecoveredCourseKnowledge() {
	return {
		course_id: "year_3_course_1",
		course_name: "AI Agent 开发基础能力搭建",
		grade_year: "year_3",
		personalization_summary: "围绕项目驱动与工程化补强双线展开。",
		sections: [],
		learning_sequence: [],
		total_estimated_hours: "45 小时",
	};
}

test("renders AiGreetingInput cleanly without CSS areas", () => {
	const { container } = render(
		<AuthProvider>
			<AiWidgetProvider>
				<AiGreetingInput />
			</AiWidgetProvider>
		</AuthProvider>,
	);
	// Ensure the 15 css-hover grid areas are removed
	expect(container.querySelectorAll(".area").length).toBe(0);
});

test("shows the Codex-style progress panel beside the chat flow when expanded", async () => {
	vi.stubGlobal("scrollTo", vi.fn());

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<ExpandedWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	// 执行详情默认收起，不占对话高度；头部按钮打开。
	expect(screen.queryByLabelText("多智能体调用状态")).toBeNull();
	await openDetails();
	expect(screen.getByLabelText("多智能体调用状态")).toBeTruthy();
	expect(screen.getByText("进度")).toBeTruthy();
	expect(screen.getByText("Agent 步骤")).toBeTruthy();
	expect(screen.getByText("等待本轮调用开始...")).toBeTruthy();
	expect(screen.getByLabelText("对话内容")).toBeTruthy();
	expect(screen.getByLabelText("AI 基础画像对话")).toBeTruthy();
});

test("clears the composer after a message is submitted", async () => {
	vi.stubGlobal("scrollTo", vi.fn());
	stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
	});

	const encoder = new TextEncoder();
	const stream = new ReadableStream({
		start(controller) {
			controller.enqueue(
				encoder.encode(
					[
						"event: session_started",
						'data: {"session_id":"session-clear-input","query":"先看看学习路径"}',
						"",
						"event: message_completed",
						'data: {"full_text":"你的学习路径里已经有这些课程："}',
						"",
						"event: session_completed",
						'data: {"session_id":"session-clear-input","has_profile":true,"has_paths":true,"has_outline":false}',
						"",
					].join("\n"),
				),
			);
			controller.close();
		},
	});

	vi.stubGlobal(
		"fetch",
		vi
			.fn()
			.mockResolvedValueOnce({
				ok: true,
				json: async () => ({
					session_id: "session-clear-input",
					reply_text: "greeting",
					profile: null,
					year_learning_paths: null,
					course_knowledge: null,
				}),
			})
			.mockResolvedValueOnce(new Response(stream, { status: 200 })),
	);

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<ExpandedWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	const input = await screen.findByPlaceholderText("输入你的学习情况...");
	fireEvent.change(input, { target: { value: "先看看学习路径" } });
	fireEvent.click(screen.getByLabelText("发送消息"));

	expect(
		(screen.getByPlaceholderText("输入你的学习情况...") as HTMLTextAreaElement)
			.value,
	).toBe("");

	await waitFor(
		() => {
			expect(screen.getByText("你的学习路径里已经有这些课程：")).toBeTruthy();
		},
		{ timeout: 4000 },
	);
});

test("renders detailed main agent flow in the left message timeline", async () => {
	vi.stubGlobal("scrollTo", vi.fn());
	vi.spyOn(Date, "now").mockReturnValue(1000);
	vi.spyOn(performance, "now").mockReturnValue(1000);
	stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
	});

	const encoder = new TextEncoder();
	const stream = new ReadableStream({
		start(controller) {
			controller.enqueue(
				encoder.encode(
					[
						"event: session_started",
						'data: {"session_id":"session-1","query":"帮我生成学习路径"}',
						"",
						"event: supervisor_thinking",
						'data: {"message":"正在分析你的需求..."}',
						"",
						"event: data_update",
						'data: {"update_type":"profile_loaded","summary":"已加载历史学习画像"}',
						"",
						"event: supervisor_plan",
						'data: {"agent":"learning_path_agent","label":"学习路径智能体","reason":"调用 学习路径智能体"}',
						"",
						"event: agent_calling",
						'data: {"agent":"learning_path_agent","label":"学习路径智能体","message":"学习路径智能体开始处理。","kind":"agent","parallelGroup":"path","dependsOn":["supervisor"]}',
						"",
						"event: agent_result",
						'data: {"agent":"learning_path_agent","label":"学习路径智能体","success":true,"message":"学习路径智能体结果返回成功。","kind":"agent","parallelGroup":"path","dependsOn":["supervisor"]}',
						"",
						"event: data_update",
						'data: {"update_type":"learning_path_generated","label":"学习路径","grade_year":"year_3","years":["year_3"],"summary":"学习路径已保存"}',
						"",
						"event: text_chunk",
						'data: {"chunk":"学习路径"}',
						"",
						"event: text_chunk",
						'data: {"chunk":"已生成"}',
						"",
						"event: message_completed",
						'data: {"full_text":"学习路径已生成"}',
						"",
						"event: session_completed",
						'data: {"session_id":"session-1","has_profile":true,"has_paths":true,"has_outline":false}',
						"",
					].join("\n"),
				),
			);
			controller.close();
		},
	});
	vi.stubGlobal(
		"fetch",
		vi
			.fn()
			.mockResolvedValueOnce({
				ok: true,
				json: async () => ({
					session_id: "session-1",
					reply_text: "greeting",
					profile: null,
					year_learning_paths: null,
					course_knowledge: null,
				}),
			})
			.mockResolvedValueOnce(new Response(stream, { status: 200 }))
			.mockResolvedValueOnce({
				ok: true,
				json: async () => ({
					session_id: "session-1",
					user_uid: "user-1",
					profile: null,
					year_learning_paths: {
						year_3: {
							schema_version: "learning_path.v2.course_node",
							learning_goal: {
								target_course_or_skill: "AI 应用开发",
								goal_type: "项目实践",
								desired_outcome: "完成一个 AI 功能模块",
								four_year_outcome: "形成完整项目能力",
							},
							learner_baseline: {
								current_grade: "大三",
								major: "软件工程",
								mastered_content: [],
								weaknesses: [],
								constraints: [],
								weekly_available_time: "每周 8 小时",
							},
							planning_rules: {
								node_unit: "course_node",
								grade_boundary_rule: "按年级拆分",
								sequence_rule: "先基础后项目",
								resource_rule: "每个节点对应资源方向",
							},
							grade_plans: {
								year_1: {
									grade_id: "year_1",
									grade_name: "大一",
									grade_goal: "基础",
									course_nodes: [],
								},
								year_2: {
									grade_id: "year_2",
									grade_name: "大二",
									grade_goal: "进阶",
									course_nodes: [],
								},
								year_3: {
									grade_id: "year_3",
									grade_name: "大三",
									grade_goal: "项目",
									course_nodes: [],
								},
								year_4: {
									grade_id: "year_4",
									grade_name: "大四",
									grade_goal: "交付",
									course_nodes: [],
								},
							},
							knowledge_graph: {
								global_relations: [],
								critical_paths: [],
							},
							resource_generation_contract: {
								downstream_agents: [],
								resource_directions: [],
							},
							dynamic_update_contract: {
								trackable_metrics: [],
								update_triggers: [],
								adjustment_strategy: "按周调整",
							},
							current_learning_course: {
								grade_id: "year_3",
								course_node_id: "year_3_course_1",
								course_or_chapter_theme: "AI 应用开发项目课",
								course_goal: "完成一个 AI 功能模块并接入 Web 应用",
								time_arrangement: {
									semester_scope: "上学期",
									duration: "6 周",
									pace_reason: "围绕平时学习节奏安排",
								},
								current_focus: "需求拆解",
								progress_state: "in_progress",
								next_action: "开始接口接入",
							},
						},
					},
					course_knowledge: null,
					updated_at: "2026-06-04T10:00:00Z",
				}),
			}),
	);

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<ExpandedWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	const input = await screen.findByPlaceholderText("输入你的学习情况...");
	fireEvent.change(input, { target: { value: "帮我生成学习路径" } });
	fireEvent.click(screen.getByLabelText("发送消息"));

	await waitFor(
		() => {
			const timeline = screen.getByLabelText("Agent run timeline");
			expect(timeline).toBeTruthy();
			expect(timeline.getAttribute("data-surface")).toBe("warm-paper");
			expect(screen.getByText(/课程路径/)).toBeTruthy();
		},
		{ timeout: 10000 },
	);
});

test("keeps the agent timeline when a final profile answer is rendered", async () => {
	vi.stubGlobal("scrollTo", vi.fn());
	stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
	});

	const encoder = new TextEncoder();
	const stream = new ReadableStream({
		start(controller) {
			controller.enqueue(
				encoder.encode(
					[
						"event: session_started",
						'data: {"session_id":"session-structured","query":"重新采集画像"}',
						"",
						"event: supervisor_thinking",
						'data: {"message":"正在分析你的需求..."}',
						"",
						"event: agent_calling",
						'data: {"agent":"profile_agent","label":"基础画像智能体","message":"基础画像智能体开始处理。"}',
						"",
						"event: agent_result",
						'data: {"agent":"profile_agent","label":"基础画像智能体","success":true,"message":"基础画像智能体已完成本轮处理。"}',
						"",
						"event: data_update",
						'data: {"update_type":"profile_saved","label":"学习画像","summary":"画像已保存"}',
						"",
						"event: message_completed",
						'data: {"full_text":"基础画像已完成"}',
						"",
						"event: session_completed",
						'data: {"session_id":"session-structured","has_profile":true,"has_paths":false,"has_outline":false}',
						"",
					].join("\n"),
				),
			);
			controller.close();
		},
	});
	vi.stubGlobal(
		"fetch",
		vi
			.fn()
			.mockResolvedValueOnce({
				ok: true,
				json: async () => ({
					session_id: "session-structured",
					reply_text: "greeting",
					profile: null,
					year_learning_paths: null,
					course_knowledge: null,
				}),
			})
			.mockResolvedValueOnce(new Response(stream, { status: 200 })),
	);

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<ExpandedWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	const input = await screen.findByPlaceholderText("输入你的学习情况...");
	fireEvent.change(input, { target: { value: "重新采集画像" } });
	fireEvent.click(screen.getByLabelText("发送消息"));

	await waitFor(
		() => {
			expect(screen.getByText("基础画像已完成")).toBeTruthy();
			expect(screen.getByLabelText("Agent run timeline")).toBeTruthy();
		},
		{ timeout: 10000 },
	);

	expandTimelineDetailsIfCollapsed();

	await waitFor(
		() => {
			expect(
				screen.getAllByText("基础画像智能体已完成本轮处理。").length,
			).toBeGreaterThan(0);
		},
		{ timeout: 10000 },
	);
});

test("renders structured profile card after profile agent completes and session state returns profile data", async () => {
	vi.stubGlobal("scrollTo", vi.fn());
	stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
	});

	const encoder = new TextEncoder();
	const stream = new ReadableStream({
		start(controller) {
			controller.enqueue(
				encoder.encode(
					[
						"event: session_started",
						'data: {"session_id":"session-profile-card","query":"重新采集画像"}',
						"",
						"event: supervisor_thinking",
						'data: {"message":"正在分析你的需求..."}',
						"",
						"event: agent_calling",
						'data: {"agent":"profile_agent","label":"基础画像智能体","message":"基础画像智能体开始处理。"}',
						"",
						"event: agent_result",
						'data: {"agent":"profile_agent","label":"基础画像智能体","success":true,"message":"基础画像智能体已完成本轮处理。"}',
						"",
						"event: data_update",
						'data: {"update_type":"profile_saved","label":"学习画像","summary":"画像已保存"}',
						"",
						"event: message_completed",
						'data: {"full_text":"基础画像已完成"}',
						"",
						"event: session_completed",
						'data: {"session_id":"session-profile-card","has_profile":true,"has_paths":false,"has_outline":false}',
						"",
					].join("\n"),
				),
			);
			controller.close();
		},
	});

	const fetchMock = vi
		.fn()
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-profile-card",
				reply_text: "greeting",
				profile: null,
				year_learning_paths: null,
				course_knowledge: null,
			}),
		})
		.mockResolvedValueOnce(new Response(stream, { status: 200 }))
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-profile-card",
				user_uid: "user-1",
				profile: {
					type: "basic_profile",
					stage: "generated",
					question_mode: "question_box",
					confirmed_info: {
						current_grade: "大三",
						major: "软件工程",
						learning_stage: "有基础",
						has_clear_goal: "大致有方向",
						learning_method_preference: "项目驱动学习",
						learning_pace_preference: "按项目里程碑推进",
						content_preference: ["代码实践", "项目案例"],
						need_guidance: "需要轻量提醒",
						knowledge_foundation: "软件工程基础",
						strengths: "工程实现",
						weaknesses: "大型项目实战经验",
						experience: "做过课程项目",
						short_term_goal: "完成 AI 功能模块",
						long_term_goal: "形成 AI 应用开发能力",
						weekly_available_time: "每周 8 小时",
						constraints: "时间有限",
					},
					defaulted_fields: [],
					question_md: "画像已生成，是否继续生成学习路径？",
					question_box: {
						question: "画像已生成，下一步要继续生成学习路径吗？",
						options: [
							{
								label: "继续生成学习路径",
								value: "继续生成学习路径",
								description: "根据当前画像生成今天可执行的课程路径",
								target_fields: [],
								fills: {},
							},
						],
					},
					text: "【基础学习画像总结】大三软件工程，当前以 AI 应用开发为主线。",
				},
				year_learning_paths: null,
				course_knowledge: null,
				updated_at: "2026-06-05T10:00:00Z",
			}),
		});
	vi.stubGlobal("fetch", fetchMock);

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<ExpandedWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	const input = await screen.findByPlaceholderText("输入你的学习情况...");
	fireEvent.change(input, { target: { value: "重新采集画像" } });
	fireEvent.click(screen.getByLabelText("发送消息"));

	await waitFor(
		() => {
			expect(fetchMock).toHaveBeenCalledTimes(3);
			expect(fetchMock).toHaveBeenNthCalledWith(
				3,
				"http://127.0.0.1:8000/api/chat/sessions/session-profile-card",
				expect.objectContaining({
					headers: expect.objectContaining({ Authorization: "Bearer token-1" }),
				}),
			);
		},
		{ timeout: 2000 },
	);

	await waitFor(
		() => {
			expect(screen.getByRole("heading", { name: "基础画像" })).toBeTruthy();
			expect(screen.getByText("可继续补充或追问")).toBeTruthy();
			expect(screen.getByText("大三")).toBeTruthy();
			expect(screen.getByText("软件工程")).toBeTruthy();
		},
		{ timeout: 4000 },
	);

	expect(screen.getByLabelText("Agent run timeline")).toBeTruthy();
}, 10000);

test("renders collecting profile card and keeps composer in incomplete-profile mode", async () => {
	vi.stubGlobal("scrollTo", vi.fn());
	stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
	});

	const encoder = new TextEncoder();
	const stream = new ReadableStream({
		start(controller) {
			controller.enqueue(
				encoder.encode(
					[
						"event: session_started",
						'data: {"session_id":"session-collecting-card","query":"我现在大三，你看看我的个人画像，你推荐什么？"}',
						"",
						"event: supervisor_thinking",
						'data: {"message":"正在分析你的需求..."}',
						"",
						"event: agent_calling",
						'data: {"agent":"profile_agent","label":"基础画像智能体","message":"基础画像智能体开始处理。"}',
						"",
						"event: agent_result",
						'data: {"agent":"profile_agent","label":"基础画像智能体","success":true,"message":"基础画像智能体已完成本轮处理。"}',
						"",
						"event: data_update",
						'data: {"update_type":"profile_collecting","label":"学习画像","summary":"等待补充信息"}',
						"",
						"event: message_completed",
						'data: {"full_text":"为了生成基础画像，请先告诉我你的专业。"}',
						"",
						"event: session_completed",
						'data: {"session_id":"session-collecting-card","has_profile":false,"has_paths":false,"has_outline":false}',
						"",
					].join("\n"),
				),
			);
			controller.close();
		},
	});

	const fetchMock = vi
		.fn()
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-collecting-card",
				reply_text: "greeting",
				profile: null,
				year_learning_paths: null,
				course_knowledge: null,
			}),
		})
		.mockResolvedValueOnce(new Response(stream, { status: 200 }))
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-collecting-card",
				user_uid: "user-1",
				profile: {
					type: "collecting",
					stage: "basic_info",
					question_mode: "question_md",
					confirmed_info: {
						current_grade: "大三",
						major: "",
						learning_stage: "",
						has_clear_goal: "",
						learning_method_preference: "",
						learning_pace_preference: "",
						content_preference: [],
						need_guidance: "",
						knowledge_foundation: "",
						strengths: "",
						weaknesses: "",
						experience: "",
						short_term_goal: "",
						long_term_goal: "",
						weekly_available_time: "",
						constraints: "",
					},
					defaulted_fields: [],
					question_md: "为了生成基础画像，请先告诉我你的专业。",
					question_box: {
						question: "",
						options: [],
					},
					text: "为了生成基础画像，请先告诉我你的专业。",
				},
				year_learning_paths: null,
				course_knowledge: null,
				updated_at: "2026-06-05T10:00:00Z",
			}),
		});
	vi.stubGlobal("fetch", fetchMock);

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<ExpandedWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	const input = await screen.findByPlaceholderText("输入你的学习情况...");
	fireEvent.change(input, {
		target: { value: "我现在大三，你看看我的个人画像，你推荐什么？" },
	});
	fireEvent.click(screen.getByLabelText("发送消息"));

	await waitFor(
		() => {
			expect(fetchMock).toHaveBeenCalledTimes(3);
			expect(fetchMock).toHaveBeenNthCalledWith(
				3,
				"http://127.0.0.1:8000/api/chat/sessions/session-collecting-card",
				expect.objectContaining({
					headers: expect.objectContaining({ Authorization: "Bearer token-1" }),
				}),
			);
		},
		{ timeout: 2000 },
	);

	await waitFor(
		() => {
			expect(
				screen.getByText("为了生成基础画像，请先告诉我你的专业。"),
			).toBeTruthy();
			expect(screen.getByText("已确认")).toBeTruthy();
			expect(screen.getByText("大三")).toBeTruthy();
			// 对话报告了画像进度，头部的进度条随之出现，停在“基础信息”。
			const stepper = screen.getByLabelText(/画像收集进度/);
			expect(
				stepper.querySelector('li[aria-current="step"]')?.textContent,
			).toBe("基础信息");
			expect(screen.queryByRole("heading", { name: "基础画像" })).toBeNull();
		},
		{ timeout: 4000 },
	);

	expect(screen.getByPlaceholderText("输入你的学习情况...")).toBeTruthy();
	expect(screen.getByLabelText("Agent run timeline")).toBeTruthy();
}, 10000);

test("recovers a persisted basic_profile card from local session cache after refresh", async () => {
	vi.stubGlobal("scrollTo", vi.fn());
	stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
		"session-session-recover-profile": JSON.stringify({
			userUid: "user-1",
			savedAt: 1000,
			messages: [
				{
					id: "user-1",
					role: "user",
					content: "重新采集画像",
					status: "completed",
					timestamp: 1000,
				},
				{
					id: "assistant-1",
					role: "assistant",
					content: "基础画像已完成",
					status: "completed",
					timestamp: 1001,
					sessionMessage: {
						type: "basic_profile",
						stage: "generated",
						question_mode: "question_box",
						confirmed_info: {
							current_grade: "大三",
							major: "软件工程",
							learning_stage: "有基础",
							has_clear_goal: "大致有方向",
							learning_method_preference: "项目驱动学习",
							learning_pace_preference: "按项目里程碑推进",
							content_preference: ["代码实践", "项目案例"],
							need_guidance: "需要轻量提醒",
							knowledge_foundation: "软件工程基础",
							strengths: "工程实现",
							weaknesses: "大型项目实战经验",
							experience: "做过课程项目",
							short_term_goal: "完成 AI 功能模块",
							long_term_goal: "形成 AI 应用开发能力",
							weekly_available_time: "每周 8 小时",
							constraints: "时间有限",
						},
						defaulted_fields: [],
						question_md: "画像已生成，是否继续生成学习路径？",
						question_box: {
							question: "画像已生成，下一步要继续生成学习路径吗？",
							options: [],
						},
						text: "【基础学习画像总结】大三软件工程，当前以 AI 应用开发为主线。",
					},
					runTrace: [],
					activeStepId: null,
				},
			],
		}),
	});
	window.history.replaceState(
		{},
		"",
		"/sprout?session_id=session-recover-profile",
	);

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<ExpandedWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	await waitFor(() => {
		expect(screen.getByRole("heading", { name: "基础画像" })).toBeTruthy();
		expect(screen.getByText("大三")).toBeTruthy();
		expect(screen.getByText("软件工程")).toBeTruthy();
	});

	// 画像完成后输入框一直在，生成路径的按钮在它上方（原来会把输入框换掉）。
	expect(screen.getByPlaceholderText("输入你的学习情况...")).toBeTruthy();
	expect(pathStartButton()).toBeTruthy();
});

test("recovers a generated basic_profile card from the server when local cache is missing", async () => {
	vi.stubGlobal("scrollTo", vi.fn());
	stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
	});
	vi.stubGlobal(
		"fetch",
		vi.fn().mockResolvedValue({
			ok: true,
			json: async () => ({
				session_id: "session-recover-profile-remote",
				user_uid: "user-1",
				messages: [
					{ type: "human", data: { content: "继续恢复我的画像" } },
					{ type: "ai", data: { content: "基础画像已完成" } },
				],
				profile: {
					type: "basic_profile",
					stage: "generated",
					question_mode: "question_box",
					confirmed_info: {
						current_grade: "大三",
						major: "软件工程",
						learning_stage: "有基础",
						has_clear_goal: "大致有方向",
						learning_method_preference: "项目驱动学习",
						learning_pace_preference: "按项目里程碑推进",
						content_preference: ["代码实践", "项目案例"],
						need_guidance: "需要轻量提醒",
						knowledge_foundation: "软件工程基础",
						strengths: "工程实现",
						weaknesses: "大型项目实战经验",
						experience: "做过课程项目",
						short_term_goal: "完成 AI 功能模块",
						long_term_goal: "形成 AI 应用开发能力",
						weekly_available_time: "每周 8 小时",
						constraints: "时间有限",
					},
					defaulted_fields: [],
					question_md: "画像已生成，是否继续生成学习路径？",
					question_box: {
						question: "画像已生成，下一步要继续生成学习路径吗？",
						options: [],
					},
					text: "【基础学习画像总结】大三软件工程，当前以 AI 应用开发为主线。",
					summary_text:
						"【基础学习画像总结】大三软件工程，当前以 AI 应用开发为主线。",
				},
				year_learning_paths: null,
				course_knowledge: null,
				updated_at: "2026-06-05T10:00:00Z",
			}),
		}),
	);
	window.history.replaceState(
		{},
		"",
		"/sprout?session_id=session-recover-profile-remote",
	);

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<ExpandedWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	await waitFor(() => {
		expect(screen.getByRole("heading", { name: "基础画像" })).toBeTruthy();
		expect(screen.getByText("大三")).toBeTruthy();
		expect(screen.getByText("软件工程")).toBeTruthy();
	});

	// 画像完成后输入框一直在，生成路径的按钮在它上方（原来会把输入框换掉）。
	expect(screen.getByPlaceholderText("输入你的学习情况...")).toBeTruthy();
	expect(pathStartButton()).toBeTruthy();
});

test("keeps free-text composer visible after learning path intake draft is shown", async () => {
	vi.stubGlobal("scrollTo", vi.fn());
	vi.stubGlobal("fetch", vi.fn());
	stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
		"session-session-recover-path-intake": JSON.stringify({
			userUid: "user-1",
			hasCompleteProfile: true,
			savedAt: 1000,
			messages: [
				{
					id: "user-profile",
					role: "assistant",
					content: "基础画像已完成",
					status: "completed",
					timestamp: 1000,
					sessionMessage: {
						type: "basic_profile",
						stage: "generated",
						question_mode: "question_box",
						confirmed_info: {
							current_grade: "大三",
							major: "软件工程",
							learning_stage: "刚入门",
							has_clear_goal: "否",
							learning_method_preference: "系统课程学习",
							learning_pace_preference: "每天少量",
							content_preference: ["文档"],
							need_guidance: "需要强引导",
							knowledge_foundation: "没有基础",
							strengths: "动手能力强",
							weaknesses: "缺少系统训练",
							experience: "无",
							short_term_goal: "学习数据结构",
							long_term_goal: "形成数据结构方向的系统学习能力",
							weekly_available_time: "每周 6-10 小时",
							constraints: "平时学习节奏，避免过高强度",
						},
						defaulted_fields: [],
						question_md: "画像已生成，是否进入学习路径草案智能体？",
						question_box: {
							question: "画像已生成，下一步要进入学习路径草案智能体吗？",
							options: [],
						},
						text: "【基础学习画像总结】大三软件工程，目标是学习数据结构。",
					},
					runTrace: [],
					activeStepId: null,
				},
				{
					id: "user-intake",
					role: "user",
					content: "进入学习路径草案智能体",
					status: "completed",
					timestamp: 1001,
				},
				{
					id: "assistant-intake",
					role: "assistant",
					content:
						"基础画像已经完成，我先把正式学习路径生成前的课程草稿整理出来。课程草稿：1. 数据结构入门。可以回复“确认”，也可以告诉我想修改哪一门。",
					status: "completed",
					timestamp: 1002,
					runTrace: [
						{
							stepId: "learning-path-intake-run",
							kind: "agent",
							status: "success",
							title: "课程草案智能体",
							agent: "learning_path_intake",
						},
					],
					activeStepId: null,
				},
			],
		}),
	});
	window.history.replaceState(
		{},
		"",
		"/sprout?session_id=session-recover-path-intake",
	);

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<ExpandedWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	await waitFor(() => {
		expect(screen.getByText(/课程草稿/)).toBeTruthy();
	});

	expect(screen.getByPlaceholderText("输入你的学习情况...")).toBeTruthy();
	expect(pathStartButton()).toBeNull();
});

test("keeps completed-profile composer mode when a cached path-only session stores hasCompleteProfile", async () => {
	vi.stubGlobal("scrollTo", vi.fn());
	const fetchMock = vi.fn();
	vi.stubGlobal("fetch", fetchMock);
	stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
		"session-session-recover-path-complete": JSON.stringify({
			userUid: "user-1",
			hasCompleteProfile: true,
			savedAt: 1000,
			messages: [
				{
					id: "user-1",
					role: "user",
					content: "继续恢复我的学习路径",
					status: "completed",
					timestamp: 1000,
				},
				{
					id: "assistant-1",
					role: "assistant",
					content:
						"学习路径已生成，当前建议先学习《AI Agent 开发基础能力搭建》。",
					status: "completed",
					timestamp: 1001,
					learningPath: makeRecoveredLearningPath(),
					runTrace: [],
					activeStepId: null,
				},
			],
		}),
	});
	window.history.replaceState(
		{},
		"",
		"/sprout?session_id=session-recover-path-complete",
	);

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<ExpandedWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	await waitFor(() => {
		expect(screen.getByText(/课程路径/)).toBeTruthy();
		expect(screen.getByText("AI Agent 开发基础能力搭建")).toBeTruthy();
	});

	expect(screen.getByLabelText("AI 学习路径对话")).toBeTruthy();
	expect(screen.getByText("学习路径对话")).toBeTruthy();
	expect(screen.queryByRole("heading", { name: "基础画像" })).toBeNull();
	expect(screen.getByPlaceholderText("输入你的学习情况...")).toBeTruthy();
	expect(pathStartButton()).toBeNull();
	expect(fetchMock).not.toHaveBeenCalled();
});

test("keeps completed-profile composer mode when the server recovers an outline-only session", async () => {
	vi.stubGlobal("scrollTo", vi.fn());
	const fetchMock = vi.fn().mockResolvedValue({
		ok: true,
		json: async () => ({
			session_id: "session-recover-outline-complete",
			user_uid: "user-1",
			messages: [
				{ type: "human", data: { content: "继续恢复我的课程大纲" } },
				{
					type: "ai",
					data: { content: "课程大纲已生成：《AI Agent 开发基础能力搭建》。" },
				},
			],
			profile: {
				type: "basic_profile",
				confirmed_info: {
					current_grade: "大三",
					major: "软件工程",
					learning_stage: "项目实践",
					has_clear_goal: "是",
					learning_method_preference: "项目驱动学习",
					learning_pace_preference: "按项目里程碑推进",
					content_preference: ["代码实践", "项目案例"],
					need_guidance: "需要轻量提醒",
					knowledge_foundation: "软件工程基础",
					strengths: "工程实现",
					weaknesses: "大型项目实战经验",
					experience: "做过课程项目",
					short_term_goal: "完成 AI 功能模块",
					long_term_goal: "形成 AI 应用开发能力",
					weekly_available_time: "每周 8 小时",
					constraints: "时间有限",
				},
			},
			year_learning_paths: null,
			course_knowledge: makeRecoveredCourseKnowledge(),
			updated_at: "2026-06-05T10:00:00Z",
		}),
	});
	vi.stubGlobal("fetch", fetchMock);
	stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
	});
	window.history.replaceState(
		{},
		"",
		"/sprout?session_id=session-recover-outline-complete",
	);

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<ExpandedWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	await waitFor(() => {
		expect(screen.getByText("课程大纲 · 大三")).toBeTruthy();
		expect(screen.getByText("AI Agent 开发基础能力搭建")).toBeTruthy();
	});

	expect(screen.queryByRole("heading", { name: "基础画像" })).toBeNull();
	expect(screen.getByPlaceholderText("输入你的学习情况...")).toBeTruthy();
	expect(pathStartButton()).toBeNull();
	expect(fetchMock).toHaveBeenCalledTimes(1);
});

test("recovers a persisted collecting profile card without marking the profile as completed", async () => {
	vi.stubGlobal("scrollTo", vi.fn());
	stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
		"session-session-recover-collecting": JSON.stringify({
			userUid: "user-1",
			savedAt: 1000,
			messages: [
				{
					id: "user-1",
					role: "user",
					content: "我现在大三，你看看我的个人画像，你推荐什么？",
					status: "completed",
					timestamp: 1000,
				},
				{
					id: "assistant-1",
					role: "assistant",
					content: "为了生成基础画像，请先告诉我你的专业。",
					status: "completed",
					timestamp: 1001,
					sessionMessage: {
						type: "collecting",
						stage: "basic_info",
						question_mode: "question_md",
						confirmed_info: {
							current_grade: "大三",
							major: "",
							learning_stage: "",
							has_clear_goal: "",
							learning_method_preference: "",
							learning_pace_preference: "",
							content_preference: [],
							need_guidance: "",
							knowledge_foundation: "",
							strengths: "",
							weaknesses: "",
							experience: "",
							short_term_goal: "",
							long_term_goal: "",
							weekly_available_time: "",
							constraints: "",
						},
						defaulted_fields: [],
						question_md: "为了生成基础画像，请先告诉我你的专业。",
						question_box: {
							question: "",
							options: [],
						},
						text: "为了生成基础画像，请先告诉我你的专业。",
					},
					runTrace: [],
					activeStepId: null,
				},
			],
		}),
	});
	window.history.replaceState(
		{},
		"",
		"/sprout?session_id=session-recover-collecting",
	);

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<ExpandedWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	await waitFor(() => {
		expect(
			screen.getByText("为了生成基础画像，请先告诉我你的专业。"),
		).toBeTruthy();
		expect(screen.getByText("已确认")).toBeTruthy();
		expect(screen.getByText("大三")).toBeTruthy();
	});

	expect(screen.getByPlaceholderText("输入你的学习情况...")).toBeTruthy();
	expect(
		screen.queryByPlaceholderText("画像已生成，可以继续补充或追问..."),
	).toBeNull();
});

test("renders worker timeline even when stream skips supervisor_plan events", async () => {
	vi.stubGlobal("scrollTo", vi.fn());
	stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
	});

	const encoder = new TextEncoder();
	const stream = new ReadableStream({
		start(controller) {
			controller.enqueue(
				encoder.encode(
					[
						"event: session_started",
						'data: {"session_id":"session-no-plan","query":"第一门课程是什么？"}',
						"",
						"event: supervisor_thinking",
						'data: {"message":"正在分析你的需求..."}',
						"",
						"event: agent_calling",
						'data: {"agent":"course_knowledge","label":"课程大纲智能体","message":"课程大纲智能体开始处理本轮请求"}',
						"",
						"event: agent_result",
						'data: {"agent":"course_knowledge","label":"课程大纲智能体","success":true,"summary":"课程大纲智能体结果已生成"}',
						"",
						"event: data_update",
						'data: {"update_type":"course_knowledge_generated","label":"课程大纲","grade_year":"year_3","course_ids":["year_3_course_1"],"summary":"课程大纲已保存"}',
						"",
						"event: message_completed",
						'data: {"full_text":"课程大纲已生成：《AI 应用开发基础能力搭建》。"}',
						"",
						"event: session_completed",
						'data: {"session_id":"session-no-plan","has_profile":true,"has_paths":false,"has_outline":true}',
						"",
					].join("\n"),
				),
			);
			controller.close();
		},
	});

	vi.stubGlobal(
		"fetch",
		vi
			.fn()
			.mockResolvedValueOnce({
				ok: true,
				json: async () => ({
					session_id: "session-no-plan",
					reply_text: "greeting",
					profile: null,
					year_learning_paths: null,
					course_knowledge: null,
				}),
			})
			.mockResolvedValueOnce(new Response(stream, { status: 200 }))
			.mockResolvedValueOnce({
				ok: true,
				json: async () => ({
					session_id: "session-no-plan",
					user_uid: "user-1",
					profile: null,
					year_learning_paths: null,
					course_knowledge: {
						course_id: "year_3_course_1",
						course_name: "AI 应用开发基础能力搭建",
						grade_year: "year_3",
						personalization_summary: "围绕项目驱动与工程化补强双线展开。",
						sections: [],
						learning_sequence: [],
						total_estimated_hours: "45 小时",
					},
					updated_at: "2026-06-05T10:00:00Z",
				}),
			}),
	);

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<ExpandedWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	const input = await screen.findByPlaceholderText("输入你的学习情况...");
	fireEvent.change(input, { target: { value: "第一门课程是什么？" } });
	fireEvent.click(screen.getByLabelText("发送消息"));

	await waitFor(
		() => {
			expect(screen.getByText("课程大纲 · 大三")).toBeTruthy();
			expect(screen.getByLabelText("Agent run timeline")).toBeTruthy();
		},
		{ timeout: 10000 },
	);

	expandTimelineDetailsIfCollapsed();

	await waitFor(
		() => {
			expect(
				screen.getAllByText("课程大纲智能体结果已生成").length,
			).toBeGreaterThan(0);
		},
		{ timeout: 10000 },
	);
});

test("renders retry button for retryable learning path errors and resends retry message", async () => {
	vi.stubGlobal("scrollTo", vi.fn());
	stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
	});

	const encoder = new TextEncoder();
	const failingStream = new ReadableStream({
		start(controller) {
			controller.enqueue(
				encoder.encode(
					[
						"event: session_started",
						'data: {"session_id":"session-retry","query":"帮我生成学习路径"}',
						"",
						"event: supervisor_thinking",
						'data: {"message":"正在分析你的需求..."}',
						"",
						"event: error",
						'data: {"message":"学习路径生成失败","retryAction":"retry_learning_path","retryable":true}',
						"",
					].join("\n"),
				),
			);
			controller.close();
		},
	});
	const successStream = new ReadableStream({
		start(controller) {
			controller.enqueue(
				encoder.encode(
					[
						"event: session_started",
						'data: {"session_id":"session-retry","query":"重试生成学习路径"}',
						"",
						"event: supervisor_thinking",
						'data: {"message":"重新生成中..."}',
						"",
						"event: agent_result",
						'data: {"agent":"learning_path_agent","label":"学习路径智能体","success":true,"message":"学习路径智能体结果返回成功。","kind":"agent","parallelGroup":"path","dependsOn":["supervisor"]}',
						"",
						"event: data_update",
						'data: {"update_type":"learning_path_generated","label":"学习路径","grade_year":"year_3","years":["year_3"],"summary":"学习路径已保存"}',
						"",
						"event: text_chunk",
						'data: {"chunk":"重试成功"}',
						"",
						"event: message_completed",
						'data: {"full_text":"重试成功"}',
						"",
						"event: session_completed",
						'data: {"session_id":"session-retry","has_profile":true,"has_paths":true,"has_outline":false}',
						"",
					].join("\n"),
				),
			);
			controller.close();
		},
	});

	const fetchMock = vi
		.fn()
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-retry",
				reply_text: "greeting",
				profile: null,
				year_learning_paths: null,
				course_knowledge: null,
			}),
		})
		.mockResolvedValueOnce(new Response(failingStream, { status: 200 }))
		.mockResolvedValueOnce(new Response(successStream, { status: 200 }))
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-retry",
				user_uid: "user-1",
				profile: null,
				year_learning_paths: {
					year_3: {
						schema_version: "learning_path.v2.course_node",
						learning_goal: {
							target_course_or_skill: "AI 应用开发",
							goal_type: "项目实践",
							desired_outcome: "完成一个 AI 功能模块",
							four_year_outcome: "形成完整项目能力",
						},
						learner_baseline: {
							current_grade: "大三",
							major: "软件工程",
							mastered_content: [],
							weaknesses: [],
							constraints: [],
							weekly_available_time: "每周 8 小时",
						},
						planning_rules: {
							node_unit: "course_node",
							grade_boundary_rule: "按年级拆分",
							sequence_rule: "先基础后项目",
							resource_rule: "每个节点对应资源方向",
						},
						grade_plans: {
							year_1: {
								grade_id: "year_1",
								grade_name: "大一",
								grade_goal: "基础",
								course_nodes: [],
							},
							year_2: {
								grade_id: "year_2",
								grade_name: "大二",
								grade_goal: "进阶",
								course_nodes: [],
							},
							year_3: {
								grade_id: "year_3",
								grade_name: "大三",
								grade_goal: "项目",
								course_nodes: [],
							},
							year_4: {
								grade_id: "year_4",
								grade_name: "大四",
								grade_goal: "交付",
								course_nodes: [],
							},
						},
						knowledge_graph: {
							global_relations: [],
							critical_paths: [],
						},
						resource_generation_contract: {
							downstream_agents: [],
							resource_directions: [],
						},
						dynamic_update_contract: {
							trackable_metrics: [],
							update_triggers: [],
							adjustment_strategy: "按周调整",
						},
						current_learning_course: {
							grade_id: "year_3",
							course_node_id: "year_3_course_1",
							course_or_chapter_theme: "AI 应用开发项目课",
							course_goal: "完成一个 AI 功能模块并接入 Web 应用",
							time_arrangement: {
								semester_scope: "上学期",
								duration: "6 周",
								pace_reason: "围绕平时学习节奏安排",
							},
							current_focus: "需求拆解",
							progress_state: "in_progress",
							next_action: "开始接口接入",
						},
					},
				},
				course_knowledge: null,
				updated_at: "2026-06-04T10:00:00Z",
			}),
		});
	vi.stubGlobal("fetch", fetchMock);

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<ExpandedWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	const input = await screen.findByPlaceholderText("输入你的学习情况...");
	fireEvent.change(input, { target: { value: "帮我生成学习路径" } });
	fireEvent.click(screen.getByLabelText("发送消息"));

	const retryButton = await screen.findByRole("button", {
		name: "重试生成学习路径",
	});
	expect(retryButton).toBeTruthy();

	fireEvent.click(retryButton);

	await waitFor(() => {
		expect(fetchMock).toHaveBeenNthCalledWith(
			3,
			"http://127.0.0.1:8000/api/chat/message",
			expect.objectContaining({
				body: JSON.stringify({
					session_id: "session-retry",
					message: "重试生成学习路径",
					turn_id: TURN_ID,
				}),
			}),
		);
		expect(fetchMock).toHaveBeenNthCalledWith(
			4,
			"http://127.0.0.1:8000/api/chat/sessions/session-retry",
			expect.objectContaining({
				headers: expect.objectContaining({ Authorization: "Bearer token-1" }),
			}),
		);
		expect(screen.getByText(/课程路径/)).toBeTruthy();
	});
});

test("treats failed agent_result events as error steps instead of successful completion", async () => {
	vi.stubGlobal("scrollTo", vi.fn());
	stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
	});

	const encoder = new TextEncoder();
	const stream = new ReadableStream({
		start(controller) {
			controller.enqueue(
				encoder.encode(
					[
						"event: session_started",
						'data: {"session_id":"session-soft-fail","query":"继续生成学习路径"}',
						"",
						"event: supervisor_thinking",
						'data: {"message":"正在分析你的需求..."}',
						"",
						"event: agent_calling",
						'data: {"stepId":"learning-path-run","agent":"learning_path_agent","label":"学习路径智能体","message":"学习路径智能体开始处理。","kind":"agent"}',
						"",
						"event: agent_result",
						'data: {"stepId":"learning-path-run","agent":"learning_path_agent","label":"学习路径智能体","success":false,"error":"学习路径生成失败","kind":"agent"}',
						"",
						"event: error",
						'data: {"message":"学习路径生成失败","retryAction":"retry_learning_path","retryable":true}',
						"",
					].join("\n"),
				),
			);
			controller.close();
		},
	});

	vi.stubGlobal(
		"fetch",
		vi
			.fn()
			.mockResolvedValueOnce({
				ok: true,
				json: async () => ({
					session_id: "session-soft-fail",
					reply_text: "greeting",
					profile: null,
					year_learning_paths: null,
					course_knowledge: null,
				}),
			})
			.mockResolvedValueOnce(new Response(stream, { status: 200 })),
	);

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<ExpandedWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	const input = await screen.findByPlaceholderText("输入你的学习情况...");
	await openDetails();
	fireEvent.change(input, { target: { value: "继续生成学习路径" } });
	fireEvent.click(screen.getByLabelText("发送消息"));

	await waitFor(() => {
		expect(screen.getAllByText("学习路径生成失败").length).toBeGreaterThan(0);
		expect(screen.getAllByText("异常").length).toBeGreaterThan(0);
		expect(screen.queryByText("本轮智能体调用已完成")).toBeNull();
	});
});

test("persists a failed session so refresh can recover the retry entrypoint", async () => {
	vi.stubGlobal("scrollTo", vi.fn());
	const { store, api } = stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
	});

	const encoder = new TextEncoder();
	const stream = new ReadableStream({
		start(controller) {
			controller.enqueue(
				encoder.encode(
					[
						"event: session_started",
						'data: {"session_id":"session-failed-refresh","query":"继续生成学习路径"}',
						"",
						"event: supervisor_thinking",
						'data: {"message":"正在分析你的需求..."}',
						"",
						"event: error",
						'data: {"message":"学习路径生成失败","retryAction":"retry_learning_path","retryable":true}',
						"",
					].join("\n"),
				),
			);
			controller.close();
		},
	});

	vi.stubGlobal(
		"fetch",
		vi
			.fn()
			.mockResolvedValueOnce({
				ok: true,
				json: async () => ({
					session_id: "session-failed-refresh",
					reply_text: "greeting",
					profile: null,
					year_learning_paths: null,
					course_knowledge: null,
				}),
			})
			.mockResolvedValueOnce(new Response(stream, { status: 200 })),
	);

	const view = render(
		<AuthProvider>
			<AiWidgetProvider>
				<ExpandedWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	const input = await screen.findByPlaceholderText("输入你的学习情况...");
	fireEvent.change(input, { target: { value: "继续生成学习路径" } });
	fireEvent.click(screen.getByLabelText("发送消息"));

	await waitFor(() => {
		expect(screen.getAllByText("学习路径生成失败").length).toBeGreaterThan(0);
		expect(api.setItem).toHaveBeenCalledWith(
			"session-session-failed-refresh",
			expect.any(String),
		);
	});

	const persistedRaw = store["session-session-failed-refresh"];
	expect(persistedRaw).toBeTruthy();
	const persisted = JSON.parse(persistedRaw) as {
		messages: Array<{
			status?: string;
			retryAction?: string | null;
			error?: string;
		}>;
	};
	expect(persisted.messages.some((message) => message.status === "error")).toBe(
		true,
	);
	expect(
		persisted.messages.some(
			(message) => message.retryAction === "retry_learning_path",
		),
	).toBe(true);

	view.unmount();
	window.history.replaceState(
		{},
		"",
		"/sprout?session_id=session-failed-refresh",
	);

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<ExpandedWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	await waitFor(() => {
		expect(screen.getAllByText("学习路径生成失败").length).toBeGreaterThan(0);
		expect(
			screen.getByRole("button", { name: "重试生成学习路径" }),
		).toBeTruthy();
	});
});

test("persists and recovers a failed session even when the stream errors before session_started", async () => {
	vi.stubGlobal("scrollTo", vi.fn());
	const { store, api } = stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
	});
	window.history.replaceState({}, "", "/sprout");

	const encoder = new TextEncoder();
	const stream = new ReadableStream({
		start(controller) {
			controller.enqueue(
				encoder.encode(
					[
						"event: supervisor_thinking",
						'data: {"message":"正在分析你的需求..."}',
						"",
						"event: error",
						'data: {"message":"学习路径生成失败","retryAction":"retry_learning_path","retryable":true}',
						"",
					].join("\n"),
				),
			);
			controller.close();
		},
	});

	vi.stubGlobal(
		"fetch",
		vi
			.fn()
			.mockResolvedValueOnce({
				ok: true,
				json: async () => ({
					session_id: "session-error-before-started",
					reply_text: "greeting",
					profile: null,
					year_learning_paths: null,
					course_knowledge: null,
				}),
			})
			.mockResolvedValueOnce(new Response(stream, { status: 200 })),
	);

	const view = render(
		<AuthProvider>
			<AiWidgetProvider>
				<ExpandedWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	const input = await screen.findByPlaceholderText("输入你的学习情况...");
	fireEvent.change(input, { target: { value: "继续生成学习路径" } });
	fireEvent.click(screen.getByLabelText("发送消息"));

	await waitFor(() => {
		expect(screen.getAllByText("学习路径生成失败").length).toBeGreaterThan(0);
		expect(window.location.search).toBe(
			"?session_id=session-error-before-started",
		);
		expect(api.setItem).toHaveBeenCalledWith(
			"session-session-error-before-started",
			expect.any(String),
		);
	});

	const persistedRaw = store["session-session-error-before-started"];
	expect(persistedRaw).toBeTruthy();
	const persisted = JSON.parse(persistedRaw) as {
		messages: Array<{
			status?: string;
			retryAction?: string | null;
			error?: string;
		}>;
	};
	expect(persisted.messages.some((message) => message.status === "error")).toBe(
		true,
	);
	expect(
		persisted.messages.some(
			(message) => message.retryAction === "retry_learning_path",
		),
	).toBe(true);

	view.unmount();

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<ExpandedWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	await waitFor(() => {
		expect(screen.getAllByText("学习路径生成失败").length).toBeGreaterThan(0);
		expect(
			screen.getByRole("button", { name: "重试生成学习路径" }),
		).toBeTruthy();
	});
});

test("updates the progress panel as soon as streaming agent events arrive", async () => {
	vi.stubGlobal("scrollTo", vi.fn());
	stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
	});

	const encoder = new TextEncoder();
	const stream = new ReadableStream({
		start(controller) {
			controller.enqueue(
				encoder.encode(
					[
						"event: session_started",
						'data: {"session_id":"session-panel","query":"你好"}',
						"",
						"event: agent_calling",
						'data: {"stepId":"memory-history-load","agent":"memory_agent","label":"记忆智能体","message":"正在读取历史对话记录","kind":"system"}',
						"",
						"event: agent_calling",
						'data: {"stepId":"memory-profile-load","agent":"memory_agent","label":"记忆智能体","message":"正在提取用户画像数据","kind":"system"}',
						"",
						"event: agent_calling",
						'data: {"stepId":"memory-path-load","agent":"memory_agent","label":"记忆智能体","message":"正在提取学习路径数据","kind":"system"}',
						"",
						"event: agent_calling",
						'data: {"stepId":"memory-outline-load","agent":"memory_agent","label":"记忆智能体","message":"正在提取课程大纲数据","kind":"system"}',
						"",
						"event: agent_result",
						'data: {"stepId":"memory-context-load","agent":"memory_agent","label":"记忆智能体","success":true,"summary":"历史对话、用户画像、学习路径与课程大纲已完成状态组装","kind":"system"}',
						"",
						"event: agent_calling",
						'data: {"stepId":"intent-routing","agent":"intent_agent","label":"意图识别智能体","message":"正在判断本轮要调用的智能体","kind":"route"}',
						"",
						"event: agent_calling",
						'data: {"stepId":"profile-run","agent":"profile_agent","label":"基础画像智能体","message":"基础画像智能体开始处理。"}',
						"",
						"",
					].join("\n"),
				),
			);

			setTimeout(() => {
				controller.enqueue(
					encoder.encode(
						[
							"event: agent_result",
							'data: {"stepId":"profile-run","agent":"profile_agent","label":"基础画像智能体","success":true,"summary":"基础画像智能体已完成本轮处理。"}',
							"",
							"event: data_update",
							'data: {"update_type":"profile_saved","label":"学习画像","summary":"画像已保存"}',
							"",
							"event: message_completed",
							'data: {"full_text":"基础画像已完成"}',
							"",
							"event: session_completed",
							'data: {"session_id":"session-panel","has_profile":true,"has_paths":false,"has_outline":false}',
							"",
						].join("\n"),
					),
				);
				controller.close();
			}, 80);
		},
	});

	vi.stubGlobal(
		"fetch",
		vi
			.fn()
			.mockResolvedValueOnce({
				ok: true,
				json: async () => ({
					session_id: "session-panel",
					reply_text: "greeting",
					profile: null,
					year_learning_paths: null,
					course_knowledge: null,
				}),
			})
			.mockResolvedValueOnce(new Response(stream, { status: 200 })),
	);

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<ExpandedWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	const input = await screen.findByPlaceholderText("输入你的学习情况...");
	await openDetails();
	fireEvent.change(input, { target: { value: "你好" } });
	fireEvent.click(screen.getByLabelText("发送消息"));

	await waitFor(() => {
		expect(
			screen.queryByText(/Unexpected non-whitespace character after JSON/),
		).toBeNull();
		expect(screen.getAllByText("记忆智能体").length).toBeGreaterThan(0);
		expect(screen.getAllByText("正在读取历史对话记录").length).toBeGreaterThan(
			0,
		);
		expect(screen.getAllByText("正在提取用户画像数据").length).toBeGreaterThan(
			0,
		);
		expect(screen.getAllByText("正在提取学习路径数据").length).toBeGreaterThan(
			0,
		);
		expect(screen.getAllByText("正在提取课程大纲数据").length).toBeGreaterThan(
			0,
		);
		expect(screen.getAllByText("意图识别智能体").length).toBeGreaterThan(0);
		expect(
			screen.getAllByText("正在判断本轮要调用的智能体").length,
		).toBeGreaterThan(0);
		expect(screen.getAllByText("基础画像智能体").length).toBeGreaterThan(0);
		expect(
			screen.getAllByText("基础画像智能体开始处理。").length,
		).toBeGreaterThan(0);
		expect(screen.getAllByText("运行中").length).toBeGreaterThan(0);
	});

	await waitFor(() => {
		expect(screen.getByText("基础画像已完成")).toBeTruthy();
		expect(screen.getAllByText("本轮智能体调用已完成").length).toBeGreaterThan(
			0,
		);
	});
});

test("auto-sends the pending start-course message when the widget opens from sprout", async () => {
	vi.stubGlobal("scrollTo", vi.fn());
	stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
	});

	const encoder = new TextEncoder();
	const stream = new ReadableStream({
		start(controller) {
			controller.enqueue(
				encoder.encode(
					[
						"event: session_started",
						'data: {"session_id":"session-course","query":"开始第一门课"}',
						"",
						"event: agent_calling",
						'data: {"stepId":"course-knowledge-run","agent":"course_knowledge","label":"课程知识智能体","message":"课程知识智能体开始处理。"}',
						"",
						"event: agent_result",
						'data: {"stepId":"course-knowledge-run","agent":"course_knowledge","label":"课程知识智能体","success":true,"message":"课程知识智能体已完成本轮处理。"}',
						"",
						"event: data_update",
						'data: {"update_type":"course_knowledge_generated","label":"课程大纲","grade_year":"year_3","course_ids":["year_3_course_1"],"summary":"课程大纲已保存"}',
						"",
						"event: message_completed",
						'data: {"full_text":"课程大纲已生成"}',
						"",
						"event: session_completed",
						'data: {"session_id":"session-course","has_profile":true,"has_paths":true,"has_outline":true}',
						"",
					].join("\n"),
				),
			);
			controller.close();
		},
	});

	const fetchMock = vi
		.fn()
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-course",
				reply_text: "greeting",
				profile: null,
				year_learning_paths: null,
				course_knowledge: null,
			}),
		})
		.mockResolvedValueOnce(new Response(stream, { status: 200 }))
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-course",
				user_uid: "user-1",
				profile: null,
				year_learning_paths: {
					year_3: {
						schema_version: "learning_path.v2.course_node",
						learning_goal: {
							target_course_or_skill: "AI Agent 开发",
							goal_type: "项目实践",
							desired_outcome: "完成一个可演示的 Agent 模块",
							four_year_outcome: "形成项目交付能力",
						},
						learner_baseline: {
							current_grade: "大三",
							major: "软件工程",
							mastered_content: [],
							weaknesses: [],
							constraints: [],
							weekly_available_time: "每周 8 小时",
						},
						planning_rules: {
							node_unit: "course_node",
							grade_boundary_rule: "按年级拆分",
							sequence_rule: "先基础后项目",
							resource_rule: "每个节点对应资源方向",
						},
						grade_plans: {
							year_1: {
								grade_id: "year_1",
								grade_name: "大一",
								grade_goal: "基础",
								course_nodes: [],
							},
							year_2: {
								grade_id: "year_2",
								grade_name: "大二",
								grade_goal: "进阶",
								course_nodes: [],
							},
							year_3: {
								grade_id: "year_3",
								grade_name: "大三",
								grade_goal: "项目",
								course_nodes: [],
							},
							year_4: {
								grade_id: "year_4",
								grade_name: "大四",
								grade_goal: "交付",
								course_nodes: [],
							},
						},
						knowledge_graph: {
							global_relations: [],
							critical_paths: [],
						},
						resource_generation_contract: {
							downstream_agents: [],
							resource_directions: [],
						},
						dynamic_update_contract: {
							trackable_metrics: [],
							update_triggers: [],
							adjustment_strategy: "按周调整",
						},
						current_learning_course: {
							grade_id: "year_3",
							course_node_id: "year_3_course_1",
							course_or_chapter_theme: "AI Agent 开发基础能力搭建",
							course_goal: "完成最小功能闭环",
							time_arrangement: {
								semester_scope: "上学期",
								duration: "6 周",
								pace_reason: "配合课程推进",
							},
							current_focus: "需求拆解",
							progress_state: "in_progress",
							next_action: "开始接口接入",
						},
					},
				},
				course_knowledge: {
					course_id: "year_3_course_1",
					course_name: "AI Agent 开发基础能力搭建",
					grade_year: "year_3",
					personalization_summary:
						"先完成需求拆解，再进入接口接入与最小闭环演示。",
					sections: [
						{
							section_id: "1",
							parent_section_id: null,
							depth: 1,
							title: "需求拆解",
							order_index: 1,
							description: "确认功能边界与验收标准。",
							key_knowledge_points: ["功能边界", "验收标准"],
						},
						{
							section_id: "1.1",
							parent_section_id: "1",
							depth: 2,
							title: "学习目标",
							order_index: 2,
							description: "明确本章完成后的理解深度与产出目标。",
							key_knowledge_points: ["功能边界", "验收标准"],
						},
						{
							section_id: "1.2",
							parent_section_id: "1",
							depth: 2,
							title: "任务拆解",
							order_index: 3,
							description: "把本章拆成可执行的实现与练习任务。",
							key_knowledge_points: ["任务拆分", "演示路径"],
						},
						{
							section_id: "1.3",
							parent_section_id: "1",
							depth: 2,
							title: "检查点",
							order_index: 4,
							description: "确认是否具备进入下一章的条件。",
							key_knowledge_points: ["完成标准", "推进条件"],
						},
					],
					learning_sequence: ["第一章：需求拆解"],
					total_estimated_hours: "8-12 小时",
				},
				updated_at: "2026-06-04T10:00:00Z",
			}),
		});
	vi.stubGlobal("fetch", fetchMock);

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<PendingMessageWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	await waitFor(() => {
		expect(
			fetchMock.mock.calls.some(
				([url, init]) =>
					url === "http://127.0.0.1:8000/api/chat/start" &&
					init?.body === JSON.stringify({ query: "开始第一门课" }),
			),
		).toBe(true);
		expect(
			fetchMock.mock.calls.some(
				([url, init]) =>
					url === "http://127.0.0.1:8000/api/chat/message" &&
					init?.body ===
						JSON.stringify({
							session_id: "session-course",
							message: "开始第一门课",
							turn_id: TURN_ID,
						}),
			),
		).toBe(true);
		expect(
			fetchMock.mock.calls.some(
				([url]) =>
					url === "http://127.0.0.1:8000/api/chat/sessions/session-course",
			),
		).toBe(true);
		expect(screen.getByText("AI Agent 开发基础能力搭建")).toBeTruthy();
		expect(
			screen.getByText("先完成需求拆解，再进入接口接入与最小闭环演示。"),
		).toBeTruthy();
		expect(screen.getByText("推荐学习步骤")).toBeTruthy();
		expect(screen.getAllByText("第一章：需求拆解").length).toBeGreaterThan(0);
		expect(screen.getByText("1.1 学习目标")).toBeTruthy();
		expect(screen.getAllByText("功能边界").length).toBeGreaterThan(0);
	});
});

test("renders both learning path and course outline when the same turn stores both structured results", async () => {
	vi.stubGlobal("scrollTo", vi.fn());
	stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
	});

	const encoder = new TextEncoder();
	const stream = new ReadableStream({
		start(controller) {
			controller.enqueue(
				encoder.encode(
					[
						"event: session_started",
						'data: {"session_id":"session-both-structured","query":"开始第一门课"}',
						"",
						"event: agent_calling",
						'data: {"stepId":"learning-path-run","agent":"learning_path_agent","label":"学习路径智能体","message":"开始生成学习路径"}',
						"",
						"event: agent_result",
						'data: {"stepId":"learning-path-run","agent":"learning_path_agent","label":"学习路径智能体","success":true,"summary":"学习路径已生成"}',
						"",
						"event: data_update",
						'data: {"update_type":"learning_path_generated","label":"学习路径","grade_year":"year_3","years":["year_3"],"summary":"学习路径已保存"}',
						"",
						"event: agent_calling",
						'data: {"stepId":"course-knowledge-run","agent":"course_knowledge","label":"课程知识智能体","message":"开始生成课程大纲"}',
						"",
						"event: agent_result",
						'data: {"stepId":"course-knowledge-run","agent":"course_knowledge","label":"课程知识智能体","success":true,"summary":"课程大纲已生成"}',
						"",
						"event: data_update",
						'data: {"update_type":"course_knowledge_generated","label":"课程大纲","grade_year":"year_3","course_ids":["year_3_course_1"],"summary":"课程大纲已保存"}',
						"",
						"event: message_completed",
						'data: {"full_text":"学习路径和课程大纲已生成"}',
						"",
						"event: session_completed",
						'data: {"session_id":"session-both-structured","has_profile":true,"has_paths":true,"has_outline":true}',
						"",
					].join("\n"),
				),
			);
			controller.close();
		},
	});

	const fetchMock = vi
		.fn()
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-both-structured",
				reply_text: "greeting",
				profile: null,
				year_learning_paths: null,
				course_knowledge: null,
			}),
		})
		.mockResolvedValueOnce(new Response(stream, { status: 200 }))
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-both-structured",
				user_uid: "user-1",
				profile: null,
				year_learning_paths: {
					year_3: {
						schema_version: "learning_path.v2.course_node",
						learning_goal: {
							target_course_or_skill: "AI Agent 开发",
							goal_type: "项目实践",
							desired_outcome: "完成一个可演示的 Agent 模块",
							four_year_outcome: "形成项目交付能力",
						},
						learner_baseline: {
							current_grade: "大三",
							major: "软件工程",
							mastered_content: [],
							weaknesses: [],
							constraints: [],
							weekly_available_time: "每周 8 小时",
						},
						planning_rules: {
							node_unit: "course_node",
							grade_boundary_rule: "按年级拆分",
							sequence_rule: "先基础后项目",
							resource_rule: "每个节点对应资源方向",
						},
						grade_plans: {
							year_1: {
								grade_id: "year_1",
								grade_name: "大一",
								grade_goal: "基础",
								course_nodes: [],
							},
							year_2: {
								grade_id: "year_2",
								grade_name: "大二",
								grade_goal: "进阶",
								course_nodes: [],
							},
							year_3: {
								grade_id: "year_3",
								grade_name: "大三",
								grade_goal: "项目",
								course_nodes: [],
							},
							year_4: {
								grade_id: "year_4",
								grade_name: "大四",
								grade_goal: "交付",
								course_nodes: [],
							},
						},
						knowledge_graph: {
							global_relations: [],
							critical_paths: [],
						},
						resource_generation_contract: {
							downstream_agents: [],
							resource_directions: [],
						},
						dynamic_update_contract: {
							trackable_metrics: [],
							update_triggers: [],
							adjustment_strategy: "按周调整",
						},
						current_learning_course: {
							grade_id: "year_3",
							course_node_id: "year_3_course_1",
							course_or_chapter_theme: "AI Agent 开发基础能力搭建",
							course_goal: "完成最小功能闭环",
							time_arrangement: {
								semester_scope: "上学期",
								duration: "6 周",
								pace_reason: "配合课程推进",
							},
							current_focus: "需求拆解",
							progress_state: "in_progress",
							next_action: "开始接口接入",
						},
					},
				},
				course_knowledge: {
					course_id: "year_3_course_1",
					course_name: "AI Agent 开发基础能力搭建",
					grade_year: "year_3",
					personalization_summary:
						"先完成需求拆解，再进入接口接入与最小闭环演示。",
					sections: [
						{
							section_id: "1",
							parent_section_id: null,
							depth: 1,
							title: "需求拆解",
							order_index: 1,
							description: "确认功能边界与验收标准。",
							key_knowledge_points: ["功能边界", "验收标准"],
						},
					],
					learning_sequence: ["第一章：需求拆解"],
					total_estimated_hours: "8-12 小时",
				},
				updated_at: "2026-06-04T10:00:00Z",
			}),
		});
	vi.stubGlobal("fetch", fetchMock);

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<PendingMessageWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	await waitFor(() => {
		expect(screen.getByText("大三课程路径")).toBeTruthy();
		expect(screen.getByText("课程大纲 · 大三")).toBeTruthy();
	});
});

test("notifies leaf page to refresh after course outline generation stores structured data", async () => {
	vi.stubGlobal("scrollTo", vi.fn());
	stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
	});
	const listener = vi.fn<(event: CustomEvent<{ courseId: string }>) => void>();
	window.addEventListener(LEAF_DATA_CHANGED_EVENT, listener as EventListener);

	const encoder = new TextEncoder();
	const stream = new ReadableStream({
		start(controller) {
			controller.enqueue(
				encoder.encode(
					[
						"event: session_started",
						'data: {"session_id":"session-outline-refresh","query":"帮我生成AI Agent 开发基础能力搭建的大纲"}',
						"",
						"event: agent_calling",
						'data: {"stepId":"course-knowledge-run","agent":"course_knowledge","label":"课程知识智能体","message":"开始生成课程大纲"}',
						"",
						"event: agent_result",
						'data: {"stepId":"course-knowledge-run","agent":"course_knowledge","label":"课程知识智能体","success":true,"summary":"课程大纲已生成"}',
						"",
						"event: data_update",
						'data: {"update_type":"course_knowledge_generated","label":"课程大纲","grade_year":"year_3","course_ids":["year_3_course_1"],"summary":"课程大纲已保存"}',
						"",
						"event: message_completed",
						'data: {"full_text":"课程大纲已生成：《AI Agent 开发基础能力搭建》。"}',
						"",
						"event: session_completed",
						'data: {"session_id":"session-outline-refresh","has_profile":true,"has_paths":true,"has_outline":true}',
						"",
					].join("\n"),
				),
			);
			controller.close();
		},
	});

	const fetchMock = vi
		.fn()
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-outline-refresh",
				reply_text: "greeting",
				profile: null,
				year_learning_paths: null,
				course_knowledge: null,
			}),
		})
		.mockResolvedValueOnce(new Response(stream, { status: 200 }))
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-outline-refresh",
				user_uid: "user-1",
				profile: null,
				year_learning_paths: {
					year_3: makeRecoveredLearningPath(),
				},
				course_knowledge: makeRecoveredCourseKnowledge(),
				updated_at: "2026-06-04T10:00:00Z",
			}),
		});
	vi.stubGlobal("fetch", fetchMock);

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<PendingMessageWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	await waitFor(() => expect(listener).toHaveBeenCalled());
	expect(listener.mock.calls.at(-1)?.[0].detail).toEqual({
		courseId: "year_3_course_1",
	});

	window.removeEventListener(
		LEAF_DATA_CHANGED_EVENT,
		listener as EventListener,
	);
});

test("reuses the same session after profile completion instead of creating a new session", async () => {
	vi.stubGlobal("scrollTo", vi.fn());
	stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
	});

	const encoder = new TextEncoder();
	const firstStream = new ReadableStream({
		start(controller) {
			controller.enqueue(
				encoder.encode(
					[
						"event: session_started",
						'data: {"session_id":"session-follow-up","query":"我现在大三，软件工程专业"}',
						"",
						"event: agent_calling",
						'data: {"agent":"profile_agent","label":"基础画像智能体","message":"开始更新画像"}',
						"",
						"event: agent_result",
						'data: {"agent":"profile_agent","label":"基础画像智能体","success":true,"summary":"画像已完成"}',
						"",
						"event: data_update",
						'data: {"update_type":"profile_saved","label":"学习画像","summary":"画像已保存"}',
						"",
						"event: message_completed",
						'data: {"full_text":"基础画像已完成"}',
						"",
						"event: session_completed",
						'data: {"session_id":"session-follow-up","has_profile":true,"has_paths":false,"has_outline":false}',
						"",
					].join("\n"),
				),
			);
			controller.close();
		},
	});

	const secondStream = new ReadableStream({
		start(controller) {
			controller.enqueue(
				encoder.encode(
					[
						"event: session_started",
						'data: {"session_id":"session-follow-up","query":"继续帮我生成学习路径"}',
						"",
						"event: agent_calling",
						'data: {"agent":"learning_path_agent","label":"学习路径智能体","message":"开始生成学习路径"}',
						"",
						"event: agent_result",
						'data: {"agent":"learning_path_agent","label":"学习路径智能体","success":true,"summary":"学习路径已生成"}',
						"",
						"event: data_update",
						'data: {"update_type":"learning_path_generated","label":"学习路径","grade_year":"year_3","years":["year_3"],"summary":"学习路径已保存"}',
						"",
						"event: message_completed",
						'data: {"full_text":"学习路径已生成"}',
						"",
						"event: session_completed",
						'data: {"session_id":"session-follow-up","has_profile":true,"has_paths":true,"has_outline":false}',
						"",
					].join("\n"),
				),
			);
			controller.close();
		},
	});

	const fetchMock = vi
		.fn()
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-follow-up",
				reply_text: "greeting",
				profile: null,
				year_learning_paths: null,
				course_knowledge: null,
			}),
		})
		.mockResolvedValueOnce(new Response(firstStream, { status: 200 }))
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-follow-up",
				user_uid: "user-1",
				profile: {
					type: "basic_profile",
					stage: "generated",
					question_mode: "none",
					confirmed_info: {
						current_grade: "大三",
						major: "软件工程",
						learning_stage: "专业提升",
						has_clear_goal: "有",
						learning_method_preference: "项目驱动",
						learning_pace_preference: "稳步推进",
						content_preference: ["项目实践"],
						need_guidance: "需要",
						knowledge_foundation: "中等",
						strengths: "执行力强",
						weaknesses: "系统设计经验不足",
						experience: "有课程项目经验",
						short_term_goal: "补齐 Agent 开发基础",
						long_term_goal: "能独立交付 Agent 项目",
						weekly_available_time: "每周 8 小时",
						constraints: "平时课程较多",
					},
					defaulted_fields: [],
					question_md: "",
					question_box: { question: "", options: [] },
					text: "基础画像已完成",
				},
				year_learning_paths: null,
				course_knowledge: null,
				updated_at: "2026-06-04T10:00:00Z",
			}),
		})
		.mockResolvedValueOnce(new Response(secondStream, { status: 200 }))
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-follow-up",
				user_uid: "user-1",
				profile: null,
				year_learning_paths: {
					year_3: {
						schema_version: "learning_path.v2.course_node",
						learning_goal: {
							target_course_or_skill: "AI Agent 开发",
							goal_type: "项目实践",
							desired_outcome: "完成一个可演示的 Agent 模块",
							four_year_outcome: "形成项目交付能力",
						},
						learner_baseline: {
							current_grade: "大三",
							major: "软件工程",
							mastered_content: [],
							weaknesses: [],
							constraints: [],
							weekly_available_time: "每周 8 小时",
						},
						planning_rules: {
							node_unit: "course_node",
							grade_boundary_rule: "按年级拆分",
							sequence_rule: "先基础后项目",
							resource_rule: "每个节点对应资源方向",
						},
						grade_plans: {
							year_1: {
								grade_id: "year_1",
								grade_name: "大一",
								grade_goal: "基础",
								course_nodes: [],
							},
							year_2: {
								grade_id: "year_2",
								grade_name: "大二",
								grade_goal: "进阶",
								course_nodes: [],
							},
							year_3: {
								grade_id: "year_3",
								grade_name: "大三",
								grade_goal: "项目",
								course_nodes: [],
							},
							year_4: {
								grade_id: "year_4",
								grade_name: "大四",
								grade_goal: "交付",
								course_nodes: [],
							},
						},
						knowledge_graph: {
							global_relations: [],
							critical_paths: [],
						},
						resource_generation_contract: {
							downstream_agents: [],
							resource_directions: [],
						},
						dynamic_update_contract: {
							trackable_metrics: [],
							update_triggers: [],
							adjustment_strategy: "按周调整",
						},
						current_learning_course: {
							grade_id: "year_3",
							course_node_id: "year_3_course_1",
							course_or_chapter_theme: "AI Agent 开发基础能力搭建",
							course_goal: "完成最小功能闭环",
							time_arrangement: {
								semester_scope: "上学期",
								duration: "6 周",
								pace_reason: "配合课程推进",
							},
							current_focus: "需求拆解",
							progress_state: "in_progress",
							next_action: "开始接口接入",
						},
					},
				},
				course_knowledge: null,
				updated_at: "2026-06-04T10:10:00Z",
			}),
		});
	vi.stubGlobal("fetch", fetchMock);
	// 路径生成成功由运行时广播（取代 window 自定义事件桥），繁枝页、萌芽页据此刷新。
	const succeeded: string[] = [];
	const stopObserving = actionStore.observe((signal) => {
		if (signal.type === "phase" && signal.phase === "succeeded")
			succeeded.push(signal.key);
	});

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<ExpandedWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	const input = await screen.findByPlaceholderText("输入你的学习情况...");
	fireEvent.change(input, { target: { value: "我现在大三，软件工程专业" } });
	fireEvent.click(screen.getByLabelText("发送消息"));

	await waitFor(() => {
		expect(screen.getByText("基础画像已完成")).toBeTruthy();
	});

	// 画像完成后输入框一直在，生成路径的按钮在它上方（原来会把输入框换掉）。
	expect(screen.getByPlaceholderText("输入你的学习情况...")).toBeTruthy();
	const ctaBtn = pathStartButton();
	expect(ctaBtn).toBeTruthy();
	expect(ctaBtn?.textContent).toContain("生成学习路径");

	if (!ctaBtn) {
		throw new Error("Expected CTA button");
	}
	// 点击按钮即直接发送，不再只把文字填进输入框等用户再点一次发送
	fireEvent.click(ctaBtn);
	expect(mockNavigate).not.toHaveBeenCalled();

	await waitFor(() => {
		expect(screen.getByText(/课程路径/)).toBeTruthy();
		expect(pathStartButton()).toBeNull();
		expect(screen.getByRole("button", { name: /开始学习/ })).toBeTruthy();
		expect(screen.queryByRole("button", { name: /开始第一门课/ })).toBeNull();
		expect(succeeded).toContain(branchPathKey("user-1"));
	});

	fireEvent.click(screen.getByRole("button", { name: /开始学习/ }));

	expect(mockNavigate).toHaveBeenCalledWith("/branch", {
		state: { justGeneratedPath: true },
	});
	expect(screen.queryByRole("button", { name: /开始学习/ })).toBeNull();

	const startCalls = fetchMock.mock.calls.filter(
		([url]) => url === "http://127.0.0.1:8000/api/chat/start",
	);
	const messageCalls = fetchMock.mock.calls.filter(
		([url]) => url === "http://127.0.0.1:8000/api/chat/message",
	);

	expect(startCalls).toHaveLength(1);
	expect(messageCalls).toHaveLength(2);
	expect(messageCalls[0]?.[1]?.body).toBe(
		JSON.stringify({
			session_id: "session-follow-up",
			message: "我现在大三，软件工程专业",
			turn_id: TURN_ID,
		}),
	);
	expect(messageCalls[1]?.[1]?.body).toBe(
		JSON.stringify({
			session_id: "session-follow-up",
			message: "帮我生成学习路径，先给我一份课程草案",
			turn_id: TURN_ID,
		}),
	);
	stopObserving();
});

test("loads saved course outline when stream marks course knowledge loaded", async () => {
	vi.stubGlobal("scrollTo", vi.fn());
	stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
	});

	const encoder = new TextEncoder();
	const stream = new ReadableStream({
		start(controller) {
			controller.enqueue(
				encoder.encode(
					[
						"event: session_started",
						'data: {"session_id":"session-outline-loaded","query":"给我看看这个课的大纲"}',
						"",
						"event: data_update",
						'data: {"update_type":"course_knowledge_loaded","label":"课程大纲","course_id":"year_3_course_1","summary":"已从数据库读取课程大纲"}',
						"",
						"event: message_completed",
						'data: {"full_text":"课程大纲 · 大三\\nAI Agent 开发基础能力搭建"}',
						"",
						"event: session_completed",
						'data: {"session_id":"session-outline-loaded","has_profile":true,"has_paths":true,"has_outline":true}',
						"",
					].join("\n"),
				),
			);
			controller.close();
		},
	});

	const fetchMock = vi
		.fn()
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-outline-loaded",
				reply_text: "greeting",
				profile: { type: "basic_profile" },
				year_learning_paths: { year_3: {} },
				course_knowledge: { course_id: "year_3_course_1" },
			}),
		})
		.mockResolvedValueOnce(new Response(stream, { status: 200 }))
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-outline-loaded",
				user_uid: "user-1",
				profile: null,
				year_learning_paths: null,
				course_knowledge: {
					course_id: "year_3_course_1",
					course_name: "AI Agent 开发基础能力搭建",
					grade_year: "year_3",
					personalization_summary: "直接展示数据库中已有的大纲。",
					sections: [
						{
							section_id: "1",
							parent_section_id: null,
							depth: 1,
							title: "需求拆解",
							order_index: 1,
							description: "确认功能边界与验收标准。",
							key_knowledge_points: ["功能边界", "验收标准"],
						},
					],
					learning_sequence: ["第一章：需求拆解"],
					total_estimated_hours: "8 小时",
				},
				updated_at: "2026-06-04T10:00:00Z",
			}),
		});
	vi.stubGlobal("fetch", fetchMock);

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<ExpandedWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	const input = await screen.findByPlaceholderText("输入你的学习情况...");
	fireEvent.change(input, { target: { value: "给我看看这个课的大纲" } });
	fireEvent.click(screen.getByLabelText("发送消息"));

	await waitFor(() => {
		expect(
			fetchMock.mock.calls.some(
				([url]) =>
					url ===
					"http://127.0.0.1:8000/api/chat/sessions/session-outline-loaded",
			),
		).toBe(true);
		expect(screen.getByText("课程大纲 · 大三")).toBeTruthy();
		expect(screen.getByText("AI Agent 开发基础能力搭建")).toBeTruthy();
		expect(screen.getByText("直接展示数据库中已有的大纲。")).toBeTruthy();
	});
});

// 原先靠回复文案“学习路径已生成”开头来判断；改为只认网关的数据更新事件，夹具换成真实帧。
test("loads saved learning path when stream marks learning path loaded", async () => {
	vi.stubGlobal("scrollTo", vi.fn());
	stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
	});

	const encoder = new TextEncoder();
	const stream = new ReadableStream({
		start(controller) {
			controller.enqueue(
				encoder.encode(
					[
						"event: session_started",
						'data: {"session_id":"session-path-fallback-text","query":"下一步"}',
						"",
						"event: data_update",
						'data: {"update_type":"learning_path_loaded","label":"学习路径","summary":"已读取学习路径"}',
						"",
						"event: supervisor_thinking",
						'data: {"message":"正在分析你的需求..."}',
						"",
						"event: message_completed",
						'data: {"full_text":"学习路径已生成，当前建议先学习《AI Agent 开发基础能力搭建》。"}',
						"",
						"event: session_completed",
						'data: {"session_id":"session-path-fallback-text","has_profile":true,"has_paths":true,"has_outline":false}',
						"",
					].join("\n"),
				),
			);
			controller.close();
		},
	});

	const fetchMock = vi
		.fn()
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-path-fallback-text",
				reply_text: "greeting",
				profile: null,
				year_learning_paths: null,
				course_knowledge: null,
			}),
		})
		.mockResolvedValueOnce(new Response(stream, { status: 200 }))
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-path-fallback-text",
				user_uid: "user-1",
				profile: null,
				year_learning_paths: {
					year_3: makeRecoveredLearningPath(),
				},
				course_knowledge: null,
				updated_at: "2026-06-05T10:00:00Z",
			}),
		});
	vi.stubGlobal("fetch", fetchMock);

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<ExpandedWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	const input = await screen.findByPlaceholderText("输入你的学习情况...");
	fireEvent.change(input, { target: { value: "下一步" } });
	fireEvent.click(screen.getByLabelText("发送消息"));

	await waitFor(() => {
		expect(
			fetchMock.mock.calls.some(
				([url]) =>
					url ===
					"http://127.0.0.1:8000/api/chat/sessions/session-path-fallback-text",
			),
		).toBe(true);
		expect(screen.getByText(/课程路径/)).toBeTruthy();
		expect(screen.getByText("AI Agent 开发基础能力搭建")).toBeTruthy();
	});
});

// 原先文案以“课程大纲已生成”开头就会补取大纲；现在没有数据更新事件就不猜。
test("does not guess a generated outline from the completion text alone", async () => {
	vi.stubGlobal("scrollTo", vi.fn());
	stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
	});

	const encoder = new TextEncoder();
	const stream = new ReadableStream({
		start(controller) {
			controller.enqueue(
				encoder.encode(
					[
						"event: session_started",
						'data: {"session_id":"session-outline-fallback-text","query":"开始第一门课"}',
						"",
						"event: supervisor_thinking",
						'data: {"message":"正在分析你的需求..."}',
						"",
						"event: message_completed",
						'data: {"full_text":"课程大纲已生成：《AI Agent 开发基础能力搭建》。"}',
						"",
						"event: session_completed",
						'data: {"session_id":"session-outline-fallback-text","has_profile":true,"has_paths":true,"has_outline":true}',
						"",
					].join("\n"),
				),
			);
			controller.close();
		},
	});

	const fetchMock = vi
		.fn()
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-outline-fallback-text",
				reply_text: "greeting",
				profile: null,
				year_learning_paths: null,
				course_knowledge: null,
			}),
		})
		.mockResolvedValueOnce(new Response(stream, { status: 200 }))
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-outline-fallback-text",
				user_uid: "user-1",
				profile: null,
				year_learning_paths: null,
				course_knowledge: makeRecoveredCourseKnowledge(),
				updated_at: "2026-06-05T10:00:00Z",
			}),
		});
	vi.stubGlobal("fetch", fetchMock);

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<ExpandedWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	const input = await screen.findByPlaceholderText("输入你的学习情况...");
	fireEvent.change(input, { target: { value: "开始第一门课" } });
	fireEvent.click(screen.getByLabelText("发送消息"));

	expect(
		await screen.findByText(/课程大纲已生成：《AI Agent 开发基础能力搭建》/),
	).toBeTruthy();
	await waitFor(() => expect(screen.getByLabelText("发送消息")).toBeTruthy());
	expect(fetchMock).toHaveBeenCalledTimes(2);
	expect(screen.queryByText("课程大纲 · 大三")).toBeNull();
});

test("does not replace a plain chat reply with historical course outline from session state", async () => {
	vi.stubGlobal("scrollTo", vi.fn());
	stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
	});

	const encoder = new TextEncoder();
	const stream = new ReadableStream({
		start(controller) {
			controller.enqueue(
				encoder.encode(
					[
						"event: session_started",
						'data: {"session_id":"session-chat","query":"你好"}',
						"",
						"event: supervisor_thinking",
						'data: {"message":"正在分析你的需求..."}',
						"",
						"event: agent_calling",
						'data: {"agent":"intent_agent","label":"意图识别智能体","message":"正在判断本轮要调用的智能体","kind":"route"}',
						"",
						"event: message_completed",
						'data: {"full_text":"你好，我在这里帮你规划学习。"}',
						"",
						"event: session_completed",
						'data: {"session_id":"session-chat","has_profile":true,"has_paths":true,"has_outline":true}',
						"",
					].join("\n"),
				),
			);
			controller.close();
		},
	});

	const fetchMock = vi
		.fn()
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-chat",
				reply_text: "greeting",
				profile: { type: "basic_profile" },
				year_learning_paths: { year_3: {} },
				course_knowledge: { course_id: "year_3_course_1" },
			}),
		})
		.mockResolvedValueOnce(new Response(stream, { status: 200 }))
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-chat",
				user_uid: "user-1",
				profile: null,
				year_learning_paths: {
					year_3: {
						schema_version: "learning_path.v2.course_node",
						learning_goal: {
							target_course_or_skill: "AI Agent 开发",
							goal_type: "项目实践",
							desired_outcome: "完成一个可演示的 Agent 模块",
							four_year_outcome: "形成项目交付能力",
						},
						learner_baseline: {
							current_grade: "大三",
							major: "软件工程",
							mastered_content: [],
							weaknesses: [],
							constraints: [],
							weekly_available_time: "每周 8 小时",
						},
						planning_rules: {
							node_unit: "course_node",
							grade_boundary_rule: "按年级拆分",
							sequence_rule: "先基础后项目",
							resource_rule: "每个节点对应资源方向",
						},
						grade_plans: {
							year_1: {
								grade_id: "year_1",
								grade_name: "大一",
								grade_goal: "基础",
								course_nodes: [],
							},
							year_2: {
								grade_id: "year_2",
								grade_name: "大二",
								grade_goal: "进阶",
								course_nodes: [],
							},
							year_3: {
								grade_id: "year_3",
								grade_name: "大三",
								grade_goal: "项目",
								course_nodes: [],
							},
							year_4: {
								grade_id: "year_4",
								grade_name: "大四",
								grade_goal: "交付",
								course_nodes: [],
							},
						},
						knowledge_graph: {
							global_relations: [],
							critical_paths: [],
						},
						resource_generation_contract: {
							downstream_agents: [],
							resource_directions: [],
						},
						dynamic_update_contract: {
							trackable_metrics: [],
							update_triggers: [],
							adjustment_strategy: "按周调整",
						},
						current_learning_course: {
							grade_id: "year_3",
							course_node_id: "year_3_course_1",
							course_or_chapter_theme: "AI Agent 开发基础能力搭建",
							course_goal: "完成最小功能闭环",
							time_arrangement: {
								semester_scope: "上学期",
								duration: "6 周",
								pace_reason: "配合课程推进",
							},
							current_focus: "需求拆解",
							progress_state: "in_progress",
							next_action: "开始接口接入",
						},
					},
				},
				course_knowledge: {
					course_id: "year_3_course_1",
					course_name: "AI Agent 开发基础能力搭建",
					grade_year: "year_3",
					personalization_summary:
						"先完成需求拆解，再进入接口接入与最小闭环演示。",
					sections: [
						{
							section_id: "1",
							parent_section_id: null,
							depth: 1,
							title: "需求拆解",
							order_index: 1,
							description: "确认功能边界与验收标准。",
							key_knowledge_points: ["功能边界", "验收标准"],
						},
						{
							section_id: "1.1",
							parent_section_id: "1",
							depth: 2,
							title: "学习目标",
							order_index: 2,
							description: "明确本章完成后的理解深度与产出目标。",
							key_knowledge_points: ["功能边界", "验收标准"],
						},
						{
							section_id: "1.2",
							parent_section_id: "1",
							depth: 2,
							title: "任务拆解",
							order_index: 3,
							description: "把本章拆成可执行的实现与练习任务。",
							key_knowledge_points: ["任务拆分", "演示路径"],
						},
						{
							section_id: "1.3",
							parent_section_id: "1",
							depth: 2,
							title: "检查点",
							order_index: 4,
							description: "确认是否具备进入下一章的条件。",
							key_knowledge_points: ["完成标准", "推进条件"],
						},
					],
					learning_sequence: ["第一章：需求拆解"],
					total_estimated_hours: "8-12 小时",
				},
				updated_at: "2026-06-04T10:00:00Z",
			}),
		});
	vi.stubGlobal("fetch", fetchMock);

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<ExpandedWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	const input = await screen.findByPlaceholderText("输入你的学习情况...");
	fireEvent.change(input, { target: { value: "你好" } });
	fireEvent.click(screen.getByLabelText("发送消息"));

	await waitFor(() => {
		expect(screen.getByText("你好，我在这里帮你规划学习。")).toBeTruthy();
	});

	expect(screen.queryByText("课程大纲 · 大三")).toBeNull();
	expect(
		fetchMock.mock.calls.some(
			([url]) => url === "http://127.0.0.1:8000/api/chat/sessions/session-chat",
		),
	).toBe(false);
});

test("writes session_id to URL and local cache as soon as session_started arrives", async () => {
	vi.stubGlobal("scrollTo", vi.fn());
	const { api: localStorageApi } = stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
	});
	window.history.replaceState({}, "", "/sprout");

	const encoder = new TextEncoder();
	const stream = new ReadableStream({
		start(controller) {
			controller.enqueue(
				encoder.encode(
					[
						"event: session_started",
						'data: {"session_id":"session-streaming-anchor","query":"帮我生成学习路径"}',
						"",
						"event: supervisor_thinking",
						'data: {"message":"正在分析你的需求..."}',
						"",
						"event: agent_calling",
						'data: {"agent":"learning_path_agent","label":"学习路径智能体","message":"学习路径智能体开始处理。"}',
						"",
						"",
					].join("\n"),
				),
			);

			setTimeout(() => {
				controller.enqueue(
					encoder.encode(
						[
							"event: data_update",
							'data: {"update_type":"learning_path_generated","label":"学习路径","grade_year":"year_3","years":["year_3"],"summary":"学习路径已保存"}',
							"",
							"event: message_completed",
							'data: {"full_text":"学习路径已生成"}',
							"",
							"event: session_completed",
							'data: {"session_id":"session-streaming-anchor","has_profile":true,"has_paths":true,"has_outline":false}',
							"",
							"",
						].join("\n"),
					),
				);
				controller.close();
			}, 50);
		},
	});

	const fetchMock = vi
		.fn()
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-streaming-anchor",
				reply_text: "greeting",
				profile: null,
				year_learning_paths: null,
				course_knowledge: null,
			}),
		})
		.mockResolvedValueOnce(new Response(stream, { status: 200 }))
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-streaming-anchor",
				user_uid: "user-1",
				profile: null,
				year_learning_paths: {
					year_3: {
						schema_version: "learning_path.v2.course_node",
						learning_goal: {
							target_course_or_skill: "AI 应用开发",
							goal_type: "项目实践",
							desired_outcome: "完成一个 AI 功能模块",
							four_year_outcome: "形成完整项目能力",
						},
						learner_baseline: {
							current_grade: "大三",
							major: "软件工程",
							mastered_content: [],
							weaknesses: [],
							constraints: [],
							weekly_available_time: "每周 8 小时",
						},
						planning_rules: {
							node_unit: "course_node",
							grade_boundary_rule: "按年级拆分",
							sequence_rule: "先基础后项目",
							resource_rule: "每个节点对应资源方向",
						},
						grade_plans: {
							year_1: {
								grade_id: "year_1",
								grade_name: "大一",
								grade_goal: "基础",
								course_nodes: [],
							},
							year_2: {
								grade_id: "year_2",
								grade_name: "大二",
								grade_goal: "进阶",
								course_nodes: [],
							},
							year_3: {
								grade_id: "year_3",
								grade_name: "大三",
								grade_goal: "项目",
								course_nodes: [],
							},
							year_4: {
								grade_id: "year_4",
								grade_name: "大四",
								grade_goal: "交付",
								course_nodes: [],
							},
						},
						knowledge_graph: {
							global_relations: [],
							critical_paths: [],
						},
						resource_generation_contract: {
							downstream_agents: [],
							resource_directions: [],
						},
						dynamic_update_contract: {
							trackable_metrics: [],
							update_triggers: [],
							adjustment_strategy: "按周调整",
						},
						current_learning_course: {
							grade_id: "year_3",
							course_node_id: "year_3_course_1",
							course_or_chapter_theme: "AI 应用开发项目课",
							course_goal: "完成一个 AI 功能模块并接入 Web 应用",
							time_arrangement: {
								semester_scope: "上学期",
								duration: "6 周",
								pace_reason: "围绕平时学习节奏安排",
							},
							current_focus: "需求拆解",
							progress_state: "in_progress",
							next_action: "开始接口接入",
						},
					},
				},
				course_knowledge: null,
				updated_at: "2026-06-04T10:00:00Z",
			}),
		});
	vi.stubGlobal("fetch", fetchMock);

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<ExpandedWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	const input = await screen.findByPlaceholderText("输入你的学习情况...");
	fireEvent.change(input, { target: { value: "帮我生成学习路径" } });
	fireEvent.click(screen.getByLabelText("发送消息"));

	await waitFor(() => {
		expect(window.location.search).toBe("?session_id=session-streaming-anchor");
		expect(localStorageApi.setItem).toHaveBeenCalledWith(
			"session-session-streaming-anchor",
			expect.stringContaining('"messages"'),
		);
	});

	await waitFor(() => {
		expect(fetchMock).toHaveBeenCalledTimes(3);
	});
}, 10000);

test("clears a stale session anchor after 会话不存在 and starts a new session on the next send", async () => {
	vi.stubGlobal("scrollTo", vi.fn());
	stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
	});
	window.history.replaceState({}, "", "/sprout");

	const encoder = new TextEncoder();
	const firstStream = new ReadableStream({
		start(controller) {
			controller.enqueue(
				encoder.encode(
					[
						"event: session_started",
						'data: {"session_id":"session-stale","query":"第一次消息"}',
						"",
						"event: supervisor_thinking",
						'data: {"message":"正在分析你的需求..."}',
						"",
						"event: text_chunk",
						'data: {"chunk":"第一次成功"}',
						"",
						"event: message_completed",
						'data: {"full_text":"第一次成功"}',
						"",
						"event: session_completed",
						'data: {"session_id":"session-stale","has_profile":false,"has_paths":false,"has_outline":false}',
						"",
					].join("\n"),
				),
			);
			controller.close();
		},
	});

	const thirdStream = new ReadableStream({
		start(controller) {
			controller.enqueue(
				encoder.encode(
					[
						"event: session_started",
						'data: {"session_id":"session-renewed","query":"第三次消息"}',
						"",
						"event: supervisor_thinking",
						'data: {"message":"正在分析你的需求..."}',
						"",
						"event: text_chunk",
						'data: {"chunk":"第三次成功"}',
						"",
						"event: message_completed",
						'data: {"full_text":"第三次成功"}',
						"",
						"event: session_completed",
						'data: {"session_id":"session-renewed","has_profile":false,"has_paths":false,"has_outline":false}',
						"",
					].join("\n"),
				),
			);
			controller.close();
		},
	});

	const fetchMock = vi
		.fn()
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-stale",
				reply_text: "greeting",
				profile: null,
				year_learning_paths: null,
				course_knowledge: null,
			}),
		})
		.mockResolvedValueOnce(new Response(firstStream, { status: 200 }))
		.mockResolvedValueOnce(
			new Response(JSON.stringify({ detail: "会话不存在" }), {
				status: 404,
				headers: { "Content-Type": "application/json" },
			}),
		)
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-renewed",
				reply_text: "greeting",
				profile: null,
				year_learning_paths: null,
				course_knowledge: null,
			}),
		})
		.mockResolvedValueOnce(new Response(thirdStream, { status: 200 }));
	vi.stubGlobal("fetch", fetchMock);

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<ExpandedWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	const input = await screen.findByPlaceholderText("输入你的学习情况...");

	fireEvent.change(input, { target: { value: "第一次消息" } });
	fireEvent.click(screen.getByLabelText("发送消息"));

	await waitFor(() => {
		expect(screen.getByText("第一次成功")).toBeTruthy();
	});
	expect(window.location.search).toContain("session_id=session-stale");

	fireEvent.change(input, { target: { value: "第二次消息" } });
	fireEvent.click(screen.getByLabelText("发送消息"));

	await waitFor(() => {
		expect(screen.getAllByText("会话不存在").length).toBeGreaterThan(0);
	});
	expect(window.location.search).not.toContain("session_id=");

	fireEvent.change(input, { target: { value: "第三次消息" } });
	fireEvent.click(screen.getByLabelText("发送消息"));

	await waitFor(() => {
		expect(screen.getByText("第三次成功")).toBeTruthy();
	});

	expect(fetchMock).toHaveBeenNthCalledWith(
		3,
		"http://127.0.0.1:8000/api/chat/message",
		expect.objectContaining({
			body: JSON.stringify({
				session_id: "session-stale",
				message: "第二次消息",
				turn_id: TURN_ID,
			}),
		}),
	);
	expect(fetchMock).toHaveBeenNthCalledWith(
		4,
		"http://127.0.0.1:8000/api/chat/start",
		expect.objectContaining({
			body: JSON.stringify({ query: "第三次消息" }),
		}),
	);
	expect(fetchMock).toHaveBeenNthCalledWith(
		5,
		"http://127.0.0.1:8000/api/chat/message",
		expect.objectContaining({
			body: JSON.stringify({
				session_id: "session-renewed",
				message: "第三次消息",
				turn_id: TURN_ID,
			}),
		}),
	);
	expect(window.location.search).toContain("session_id=session-renewed");
}, 10000);

test("starts a clean local conversation after 会话不存在 instead of persisting old messages into the renewed session cache", async () => {
	vi.stubGlobal("scrollTo", vi.fn());
	const { store } = stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
	});
	window.history.replaceState({}, "", "/sprout");

	const encoder = new TextEncoder();
	const firstStream = new ReadableStream({
		start(controller) {
			controller.enqueue(
				encoder.encode(
					[
						"event: session_started",
						'data: {"session_id":"session-stale-clean","query":"第一次消息"}',
						"",
						"event: supervisor_thinking",
						'data: {"message":"正在分析你的需求..."}',
						"",
						"event: text_chunk",
						'data: {"chunk":"第一次成功"}',
						"",
						"event: message_completed",
						'data: {"full_text":"第一次成功"}',
						"",
						"event: session_completed",
						'data: {"session_id":"session-stale-clean","has_profile":false,"has_paths":false,"has_outline":false}',
						"",
					].join("\n"),
				),
			);
			controller.close();
		},
	});

	const thirdStream = new ReadableStream({
		start(controller) {
			controller.enqueue(
				encoder.encode(
					[
						"event: session_started",
						'data: {"session_id":"session-renewed-clean","query":"第三次消息"}',
						"",
						"event: supervisor_thinking",
						'data: {"message":"正在分析你的需求..."}',
						"",
						"event: text_chunk",
						'data: {"chunk":"第三次成功"}',
						"",
						"event: message_completed",
						'data: {"full_text":"第三次成功"}',
						"",
						"event: session_completed",
						'data: {"session_id":"session-renewed-clean","has_profile":false,"has_paths":false,"has_outline":false}',
						"",
					].join("\n"),
				),
			);
			controller.close();
		},
	});

	const fetchMock = vi
		.fn()
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-stale-clean",
				reply_text: "greeting",
				profile: null,
				year_learning_paths: null,
				course_knowledge: null,
			}),
		})
		.mockResolvedValueOnce(new Response(firstStream, { status: 200 }))
		.mockResolvedValueOnce(
			new Response(JSON.stringify({ detail: "会话不存在" }), {
				status: 404,
				headers: { "Content-Type": "application/json" },
			}),
		)
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-renewed-clean",
				reply_text: "greeting",
				profile: null,
				year_learning_paths: null,
				course_knowledge: null,
			}),
		})
		.mockResolvedValueOnce(new Response(thirdStream, { status: 200 }));
	vi.stubGlobal("fetch", fetchMock);

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<ExpandedWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	const input = await screen.findByPlaceholderText("输入你的学习情况...");

	fireEvent.change(input, { target: { value: "第一次消息" } });
	fireEvent.click(screen.getByLabelText("发送消息"));

	await waitFor(() => {
		expect(screen.getByText("第一次成功")).toBeTruthy();
	});

	fireEvent.change(input, { target: { value: "第二次消息" } });
	fireEvent.click(screen.getByLabelText("发送消息"));

	await waitFor(() => {
		expect(screen.getAllByText("会话不存在").length).toBeGreaterThan(0);
	});

	fireEvent.change(input, { target: { value: "第三次消息" } });
	fireEvent.click(screen.getByLabelText("发送消息"));

	await waitFor(() => {
		expect(screen.getByText("第三次成功")).toBeTruthy();
	});

	expect(screen.queryByText("第一次成功")).toBeNull();
	expect(screen.queryByText("第二次消息")).toBeNull();

	const renewedRaw = store["session-session-renewed-clean"];
	expect(renewedRaw).toBeTruthy();
	const renewed = JSON.parse(renewedRaw) as {
		messages: Array<{ role: string; content: string }>;
	};
	expect(renewed.messages).toEqual([
		expect.objectContaining({ role: "user", content: "第三次消息" }),
		expect.objectContaining({ role: "assistant", content: "第三次成功" }),
	]);
}, 10000);

test("allows using handwriting canvas, previews sketch, and submits message with image attachment", async () => {
	vi.stubGlobal("scrollTo", vi.fn());
	HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue({
		scale: vi.fn(),
		beginPath: vi.fn(),
		moveTo: vi.fn(),
		lineTo: vi.fn(),
		stroke: vi.fn(),
		clearRect: vi.fn(),
	});
	HTMLCanvasElement.prototype.toDataURL = vi
		.fn()
		.mockReturnValue("data:image/png;base64,fake-data");
	stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
	});

	const encoder = new TextEncoder();
	const stream = new ReadableStream({
		start(controller) {
			controller.enqueue(
				encoder.encode(
					[
						"event: session_started",
						'data: {"session_id":"session-with-attachment","query":"这里是手写内容"}',
						"",
						"event: message_completed",
						'data: {"full_text":"已收到您的图片"}',
						"",
						"event: session_completed",
						'data: {"session_id":"session-with-attachment","has_profile":true,"has_paths":false,"has_outline":false}',
						"",
					].join("\n"),
				),
			);
			controller.close();
		},
	});

	const fetchMock = vi
		.fn()
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-with-attachment",
				reply_text: "greeting",
				profile: null,
				year_learning_paths: null,
				course_knowledge: null,
			}),
		})
		.mockResolvedValueOnce(new Response(stream, { status: 200 }));
	vi.stubGlobal("fetch", fetchMock);

	render(
		<AuthProvider>
			<AiWidgetProvider>
				<ExpandedWidget />
			</AiWidgetProvider>
		</AuthProvider>,
	);

	// Click on the handwriting pen tool button to open canvas
	const penButton = await screen.findByLabelText("手写/绘图输入");
	fireEvent.click(penButton);

	// The dialog should be in the document
	expect(screen.getByRole("dialog")).toBeTruthy();
	expect(screen.getByText("手写笔记/草图")).toBeTruthy();

	// Click '确认导出' to mock canvas export
	const confirmButton = screen.getByText("确认导出");
	fireEvent.click(confirmButton);

	// Dialog should be closed, and preview image should be shown
	await waitFor(() => {
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	const previewImg = screen.getByAltText("Preview");
	expect(previewImg).toBeTruthy();
	expect(previewImg.getAttribute("src")).toBe(
		"data:image/png;base64,fake-data",
	);

	// Input some optional text
	const input = screen.getByPlaceholderText("输入你的学习情况...");
	fireEvent.change(input, { target: { value: "这里是手写内容" } });

	// Click submit message
	fireEvent.click(screen.getByLabelText("发送消息"));

	// Ensure message is sent and preview is cleared
	await waitFor(() => {
		expect(screen.queryByAltText("Preview")).toBeNull();
		expect(
			(
				screen.getByPlaceholderText(
					"输入你的学习情况...",
				) as HTMLTextAreaElement
			).value,
		).toBe("");
	});

	// Verify fetch mock was called with correct payload containing image_attachment
	await waitFor(() => {
		expect(fetchMock).toHaveBeenCalledTimes(2);
		const lastFetchBody = JSON.parse(fetchMock.mock.calls[1][1].body);
		expect(lastFetchBody.image_attachment).toBe(
			"data:image/png;base64,fake-data",
		);
		expect(lastFetchBody.message).toBe("这里是手写内容");
	});

	// Check that the image is rendered in the message flow
	await waitFor(() => {
		const bubbleImg = screen.getByAltText("Attachment");
		expect(bubbleImg).toBeTruthy();
		expect(bubbleImg.getAttribute("src")).toBe(
			"data:image/png;base64,fake-data",
		);
		expect(screen.getByText("已收到您的图片")).toBeTruthy();
	});
}, 10000);

it("hides the profile stepper until the chat reports profile progress", () => {
	renderWithRouter(<AiGreetingInput />);
	expect(
		screen.getByText(/欢迎！告诉我你的年级、专业、学习目标或当前卡点/),
	).toBeTruthy();
	// 开场时不知道账号上是否已有画像：不显示“0/4”，免得已有画像的同学以为要从头填。
	expect(screen.queryByLabelText(/画像收集进度/)).toBeNull();
});

it("已经建好画像的同学打开新对话：开场说能调整什么，不再从年级、专业问起", async () => {
	fetchProfileDashboardMock.mockResolvedValueOnce({
		hasCompleteProfile: true,
		todayLearning: {
			currentLearningCourse: { course_or_chapter_theme: "数据结构" },
		},
	});
	vi.stubGlobal("scrollTo", vi.fn());
	vi.stubGlobal("fetch", vi.fn());
	stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
	});
	renderWithRouter(<AiGreetingInput />);
	expect(
		await screen.findByText(/你的画像已经建好，正在学《数据结构》/),
	).toBeTruthy();
	expect(screen.getByLabelText("AI 调整画像与路径")).toBeTruthy();
	expect(screen.queryByText(/告诉我你的年级、专业/)).toBeNull();
	fireEvent.click(
		screen.getByRole("button", { name: "这周时间比较少，节奏放慢一点" }),
	);
	expect(
		(screen.getByLabelText("发送给 AI 的消息") as HTMLTextAreaElement).value,
	).toBe("这周时间比较少，节奏放慢一点");
});

test("shows model guidance when the gateway answers MODEL_NOT_CONFIGURED (428)", async () => {
	vi.stubGlobal("scrollTo", vi.fn());
	stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				role: "student",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
	});
	window.history.replaceState({}, "", "/sprout");
	const fetchMock = vi
		.fn()
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-1",
				reply_text: "greeting",
				profile: null,
				year_learning_paths: null,
				course_knowledge: null,
			}),
		})
		.mockResolvedValueOnce(
			new Response(
				JSON.stringify({
					detail: "尚未配置可用的个人模型，请先前往「模型配置」完成设置",
					error_code: "MODEL_NOT_CONFIGURED",
					action: "open_model_settings",
				}),
				{ status: 428, headers: { "Content-Type": "application/json" } },
			),
		);
	vi.stubGlobal("fetch", fetchMock);

	renderWithRouter(<AiGreetingInput />);
	const input = await screen.findByPlaceholderText("输入你的学习情况...");
	fireEvent.change(input, { target: { value: "你好" } });
	fireEvent.click(screen.getByLabelText("发送消息"));

	const alert = await screen.findByText("先配置模型，才能使用 AI");
	expect(alert).toBeTruthy();
	expect(
		screen.getByRole("link", { name: "去配置模型" }).getAttribute("href"),
	).toBe("/settings/models?return=%2Fsprout%3Fsession_id%3Dsession-1");
});

test("shows the failing provider when the gateway answers MODEL_OAUTH_EXPIRED", async () => {
	vi.stubGlobal("scrollTo", vi.fn());
	stubLocalStorage({
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				role: "student",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
	});
	window.history.replaceState({}, "", "/sprout");
	const fetchMock = vi
		.fn()
		.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				session_id: "session-1",
				reply_text: "greeting",
				profile: null,
				year_learning_paths: null,
				course_knowledge: null,
			}),
		})
		.mockResolvedValueOnce(
			new Response(
				JSON.stringify({
					detail: "模型授权已过期，请重新登录对应厂商",
					error_code: "MODEL_OAUTH_EXPIRED",
					provider: "anthropic",
					action: "reauthorize_provider",
				}),
				{ status: 401, headers: { "Content-Type": "application/json" } },
			),
		);
	vi.stubGlobal("fetch", fetchMock);

	renderWithRouter(<AiGreetingInput />);
	const input = await screen.findByPlaceholderText("输入你的学习情况...");
	fireEvent.change(input, { target: { value: "你好" } });
	fireEvent.click(screen.getByLabelText("发送消息"));

	expect(await screen.findByText("「anthropic」的授权已失效")).toBeTruthy();
	expect(
		screen
			.getByRole("link", { name: /重新登录 anthropic/ })
			.getAttribute("href"),
	).toBe(
		"/settings/models?reauth=anthropic&return=%2Fsprout%3Fsession_id%3Dsession-1",
	);
	// MODEL_OAUTH_EXPIRED is not the legacy invalid-credential 401: the session stays logged in.
	expect(window.localStorage.getItem("mutiagent-auth")).not.toBeNull();
});
