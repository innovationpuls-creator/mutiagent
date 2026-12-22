import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AiWidgetProvider } from "../../contexts/AiWidgetContext";
import { AuthProvider } from "../../contexts/AuthContext";
import { SproutHero } from "./SproutHero";

const fetchProfileDashboardMock = vi.fn();

vi.mock("../../api/profile", () => ({
	fetchProfileDashboard: (...args: unknown[]) =>
		fetchProfileDashboardMock(...args),
}));

// 舞台会拉当前课程的叶茂进度；默认让请求失败，舞台退回课程入口（开始学这门课）。
const fetchLeafCourseMock = vi.fn(() =>
	Promise.reject(new Error("not under test")),
);
vi.mock("../../api/leaf", () => ({
	fetchLeafCourse: () => fetchLeafCourseMock(),
}));
// 学完一学年会查草案和年级：不拦的话会打到本机真实后端，被 401 登出。
vi.mock("../../api/studentState", () => ({
	fetchPendingDraft: () => Promise.resolve(null),
	fetchStudentGrade: () => Promise.reject(new Error("not under test")),
	updateStudentGrade: () => Promise.reject(new Error("not under test")),
}));
// 底边旁注的成森概览与测验题量：失败时只是不显示，不影响舞台。
vi.mock("../../api/branch", () => ({
	fetchCanopyOverview: () => Promise.reject(new Error("not under test")),
}));
vi.mock("../../api/forest", () => ({
	fetchForestQuizSession: () => Promise.reject(new Error("not under test")),
}));

afterEach(() => {
	cleanup();
	fetchLeafCourseMock.mockReset();
	fetchLeafCourseMock.mockImplementation(() =>
		Promise.reject(new Error("not under test")),
	);
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

function LocationProbe() {
	const location = useLocation();
	return (
		<div>
			<span data-testid="current-path">{location.pathname}</span>
		</div>
	);
}

function renderSproutHero() {
	vi.stubGlobal("localStorage", {
		getItem: vi.fn((key: string) => {
			if (key !== "mutiagent-auth") {
				return null;
			}
			return JSON.stringify({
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
			});
		}),
		setItem: vi.fn(),
		removeItem: vi.fn(),
	});

	return render(
		<AuthProvider>
			<AiWidgetProvider>
				<MemoryRouter
					initialEntries={["/sprout"]}
					future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
				>
					<Routes>
						<Route
							path="/sprout"
							element={
								<>
									<SproutHero />
									<LocationProbe />
								</>
							}
						/>
						<Route path="/leaf/:courseNodeId" element={<LocationProbe />} />
						<Route path="/forest/:courseNodeId" element={<LocationProbe />} />
					</Routes>
				</MemoryRouter>
			</AiWidgetProvider>
		</AuthProvider>,
	);
}

describe("SproutHero", () => {
	it("没有课程进度时舞台退回课程入口，主按钮进课程", async () => {
		fetchProfileDashboardMock.mockResolvedValue({
			hasCompleteProfile: true,
			profile: {
				currentGrade: "大四",
				major: "软件工程",
				learningStage: "毕业项目冲刺",
				hasClearGoal: "是",
				learningMethodPreference: "项目驱动",
				learningPacePreference: "周末集中",
				contentPreference: ["实践"],
				needGuidance: "需要",
				knowledgeFoundation: "有基础",
				strengths: "执行力强",
				weaknesses: "部署经验不足",
				experience: "做过课程项目",
				shortTermGoal: "完成毕业项目",
				longTermGoal: "成为 AI 应用开发者",
				weeklyAvailableTime: "每周 8 小时",
				constraints: "周末集中",
			},
			profileCompleteness: 100,
			profileSummaryText: "测试摘要",
			todayLearning: {
				title: "最新路径课程",
				description: "继续当前课程",
				source: "学习路径智能体",
				currentLearningCourse: {
					grade_id: "year_4",
					course_node_id: "year_4_course_1",
					course_or_chapter_theme: "最新路径课程",
					course_goal: "完成最新路径课程",
					time_arrangement: {
						semester_scope: "下学期",
						duration: "8 周",
						pace_reason: "围绕毕业项目推进",
					},
					current_focus: "正在学习最新路径课程",
					progress_state: "in_progress",
					next_action: "继续最新路径课程",
				},
				currentCourseDetail: {
					course_node_id: "year_4_course_1",
					grade_id: "year_4",
					course_or_chapter_theme: "最新路径课程",
					time_arrangement: {
						semester_scope: "下学期",
						duration: "8 周",
						pace_reason: "围绕毕业项目推进",
					},
					course_goal: "完成最新路径课程",
					prerequisite_node_ids: [],
					chapter_nodes: [],
					core_knowledge_points: [],
					key_points: ["新知识点"],
					difficult_points: ["新难点"],
					learning_sequence: ["新步骤"],
					knowledge_relations: [],
					downstream_resource_direction_ids: [],
					acceptance_criteria: ["新验收"],
				},
				currentCourseOutline: null,
				gradeCourses: [],
				followingCourses: [],
			},
		});

		renderSproutHero();

		await waitFor(() => {
			expect(
				screen.getByRole("heading", { level: 1, name: "开始学这门课。" }),
			).toBeTruthy();
		});
		expect(screen.getByText("最新路径课程", { selector: "em" })).toBeTruthy();

		fireEvent.click(screen.getByRole("button", { name: "开始学习" }));

		expect(screen.getByTestId("current-path").textContent).toBe(
			"/leaf/year_4_course_1",
		);
	});

	it("本学年课程学完时不给开始学习，改为查看成长记录", async () => {
		fetchProfileDashboardMock.mockResolvedValue({
			hasCompleteProfile: true,
			profile: {
				currentGrade: "大三",
				major: "软件工程",
				learningStage: "阶段收尾",
				hasClearGoal: "是",
				learningMethodPreference: "项目驱动",
				learningPacePreference: "周末集中",
				contentPreference: ["实践"],
				needGuidance: "需要",
				knowledgeFoundation: "有基础",
				strengths: "执行力强",
				weaknesses: "部署经验不足",
				experience: "做过课程项目",
				shortTermGoal: "完成当前阶段",
				longTermGoal: "成为 AI 应用开发者",
				weeklyAvailableTime: "每周 8 小时",
				constraints: "周末集中",
			},
			profileCompleteness: 100,
			profileSummaryText: "测试摘要",
			todayLearning: {
				title: "AI Agent 项目实战",
				description: "当前阶段课程已全部完成",
				source: "学习路径智能体",
				currentLearningCourse: {
					grade_id: "year_3",
					course_node_id: "year_3_course_2",
					course_or_chapter_theme: "AI Agent 项目实战",
					course_goal: "完成 AI Agent 项目实战",
					time_arrangement: {
						semester_scope: "下学期",
						duration: "8 周",
						pace_reason: "围绕项目节奏推进",
					},
					current_focus: "当前阶段课程已全部完成",
					progress_state: "completed",
					next_action: "当前阶段课程已全部完成",
				},
				currentCourseDetail: {
					course_node_id: "year_3_course_2",
					grade_id: "year_3",
					course_or_chapter_theme: "AI Agent 项目实战",
					time_arrangement: {
						semester_scope: "下学期",
						duration: "8 周",
						pace_reason: "围绕项目节奏推进",
					},
					course_goal: "完成 AI Agent 项目实战",
					prerequisite_node_ids: [],
					chapter_nodes: [],
					core_knowledge_points: [],
					key_points: ["联调"],
					difficult_points: ["部署"],
					learning_sequence: ["实现", "验收"],
					knowledge_relations: [],
					downstream_resource_direction_ids: [],
					acceptance_criteria: ["完整交付"],
				},
				currentCourseOutline: null,
				gradeCourses: [],
				followingCourses: [],
			},
		});

		renderSproutHero();

		await waitFor(() => {
			expect(
				screen.getByRole("heading", { level: 1, name: "本学年课程已完成。" }),
			).toBeTruthy();
		});
		expect(screen.queryByRole("button", { name: "开始学习" })).toBeNull();
		expect(screen.getByRole("button", { name: "查看成长记录" })).toBeTruthy();
	});
	it("章节内容都生成后，舞台说做测验，主按钮进成林", async () => {
		const course = {
			grade_id: "year_1",
			course_node_id: "c1",
			course_or_chapter_theme: "数学基础",
			course_goal: "",
			time_arrangement: { semester_scope: "", duration: "", pace_reason: "" },
			current_focus: "",
			progress_state: "in_progress",
			next_action: "",
		};
		fetchProfileDashboardMock.mockResolvedValue({
			hasCompleteProfile: true,
			profile: {
				currentGrade: "大一",
				major: "软件工程",
				learningStage: "",
				hasClearGoal: "",
				learningMethodPreference: "",
				learningPacePreference: "",
				contentPreference: [],
				needGuidance: "",
				knowledgeFoundation: "",
				strengths: "",
				weaknesses: "",
				experience: "",
				shortTermGoal: "",
				longTermGoal: "",
				weeklyAvailableTime: "",
				constraints: "",
			},
			profileCompleteness: 100,
			profileSummaryText: "",
			todayLearning: {
				title: "",
				description: "",
				source: "",
				currentLearningCourse: course,
				currentCourseDetail: null,
				currentCourseOutline: null,
				gradeCourses: [],
				followingCourses: [],
			},
		});
		const section = (id: string, title: string) => ({
			section_id: id,
			parent_section_id: id.includes(".") ? id.split(".")[0] : null,
			depth: id.includes(".") ? 2 : 1,
			title,
			order_index: 0,
			description: "",
			key_knowledge_points: [],
		});
		fetchLeafCourseMock.mockImplementation(() =>
			Promise.resolve({
				chapter_progress: [
					{
						chapter_id: "1",
						state: "available",
						best_score: 0,
						latest_attempt_id: null,
						latest_score: null,
						latest_passed: null,
						passing_score: 70,
						weak_section_ids: [],
					},
				],
				access_state: "available",
				course: {},
				outline: {
					sections: [section("1", "第一章：指数"), section("1.1", "指数运算")],
				},
				sections: [],
				section_composed_markdowns: {},
				section_resource_errors: {},
				section_progress: { "1.1": { compose: "completed" } },
				generation_status: null,
				can_generate: true,
				first_generatable_chapter_id: null,
				locked_reason: null,
			} as never),
		);

		renderSproutHero();

		await waitFor(() => {
			expect(
				screen.getByRole("heading", { level: 1, name: "做第一章测验。" }),
			).toBeTruthy();
		});
		fireEvent.click(screen.getByRole("button", { name: "开始测验" }));
		expect(screen.getByTestId("current-path").textContent).toBe("/forest/c1");
	});
});
