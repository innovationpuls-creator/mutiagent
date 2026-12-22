import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import type React from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiWidgetProvider } from "../../contexts/AiWidgetContext";
import { AuthProvider } from "../../contexts/AuthContext";
import {
	actionStore,
	BRANCH_PATH_ANCHOR,
	branchPathAdapter,
	branchPathKey,
	createFrameChannel,
} from "../../lib/ai-action";
import { BranchPage } from "./BranchPage";

/** 课程名在左侧课程卡和右侧路径上各出现一次：路径上的断言只看路径。 */
function stageText(text: string) {
	const stage = document.querySelector<HTMLElement>(".trail-path");
	if (!stage) throw new Error("branch trail not rendered");
	return within(stage).getByText(text);
}

vi.mock("../../contexts/AiWidgetContext", () => ({
	useAiWidget: () => ({
		setWidgetState: vi.fn(),
		openWithMessage: vi.fn(),
		openWithDraft: vi.fn(),
	}),
	AiWidgetProvider: ({ children }: { children: React.ReactNode }) => (
		<>{children}</>
	),
}));

const fetchBranchOverviewMock = vi.fn();
const fetchProfileDashboardMock = vi.fn();
const getMatchedProgramMock = vi.fn();

vi.mock("../../api/branch", () => ({
	fetchBranchOverview: (...args: unknown[]) => fetchBranchOverviewMock(...args),
}));

vi.mock("../../api/profile", () => ({
	fetchProfileDashboard: (...args: unknown[]) =>
		fetchProfileDashboardMock(...args),
}));

vi.mock("../../api/adminProgram", () => ({
	adminProgramApi: {
		getMatchedProgram: (...args: unknown[]) => getMatchedProgramMock(...args),
	},
}));

vi.mock("framer-motion", async () => {
	const actual =
		await vi.importActual<typeof import("framer-motion")>("framer-motion");
	return {
		...actual,
		useReducedMotion: () => true,
	};
});

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

beforeEach(() => {
	getMatchedProgramMock.mockResolvedValue(null);
});

function renderBranchPage() {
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
					role: "student",
					school: "南山大学",
					major: "软件工程",
					class_name: "一班",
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
				<MemoryRouter>
					<BranchPage />
				</MemoryRouter>
			</AiWidgetProvider>
		</AuthProvider>,
	);
}

function LocationProbe() {
	const location = useLocation();
	return <div data-testid="location">{location.pathname}</div>;
}

function renderBranchWithLeafRoute() {
	return render(
		<AuthProvider>
			<AiWidgetProvider>
				<MemoryRouter initialEntries={["/branch"]}>
					<Routes>
						<Route
							path="/branch"
							element={
								<>
									<LocationProbe />
									<BranchPage />
								</>
							}
						/>
						<Route path="/leaf/:courseNodeId" element={<LocationProbe />} />
					</Routes>
				</MemoryRouter>
			</AiWidgetProvider>
		</AuthProvider>,
	);
}

describe("BranchPage", () => {
	it("defaults to profile.currentGrade even when another year is the first clickable option", async () => {
		fetchProfileDashboardMock.mockResolvedValue({
			profile: {
				currentGrade: "大三",
				major: "软件工程",
				learningStage: "项目实践",
				hasClearGoal: "是",
				learningMethodPreference: "项目驱动",
				learningPacePreference: "周末集中",
				contentPreference: ["实践"],
				needGuidance: "需要",
				knowledgeFoundation: "有基础",
				strengths: "执行力强",
				weaknesses: "部署经验不足",
				experience: "做过课程项目",
				shortTermGoal: "完成 AI 项目",
				longTermGoal: "成为 AI 应用开发者",
				weeklyAvailableTime: "每周 8 小时",
				constraints: "周末集中",
			},
			profileCompleteness: 100,
			profileSummaryText: "测试摘要",
			todayLearning: {
				title: "今日学习",
				description: "测试",
				source: "学习路径智能体",
				currentLearningCourse: null,
				currentCourseDetail: null,
				currentCourseOutline: null,
				gradeCourses: [],
				followingCourses: [],
			},
		});

		fetchBranchOverviewMock.mockResolvedValue({
			years: {
				year_1: {
					grade_id: "year_1",
					grade_name: "大一",
					has_courses: true,
					has_outline_content: false,
					is_clickable: true,
					current_course_id: "year_1_course_1",
					courses: [
						{
							course_node_id: "year_1_course_1",
							course_or_chapter_theme: "编程基础",
							course_goal: "打基础",
							status: "current",
							has_outline: false,
						},
					],
				},
				year_2: {
					grade_id: "year_2",
					grade_name: "大二",
					has_courses: false,
					has_outline_content: false,
					is_clickable: false,
					current_course_id: null,
					courses: [],
				},
				year_3: {
					grade_id: "year_3",
					grade_name: "大三",
					has_courses: true,
					has_outline_content: true,
					is_clickable: true,
					current_course_id: "year_3_course_1",
					courses: [
						{
							course_node_id: "year_3_course_1",
							course_or_chapter_theme: "AI 应用开发项目课",
							course_goal: "完成项目",
							status: "current",
							has_outline: true,
						},
					],
				},
				year_4: {
					grade_id: "year_4",
					grade_name: "大四",
					has_courses: false,
					has_outline_content: false,
					is_clickable: false,
					current_course_id: null,
					courses: [],
				},
			},
			updatedAt: "2026-06-05T00:00:00Z",
		});

		renderBranchPage();

		await waitFor(() => {
			expect(stageText("AI 应用开发项目课")).toBeTruthy();
		});

		expect(screen.queryByText("编程基础")).toBeNull();
	});

	it("falls back to the first clickable year when profile.currentGrade maps to a locked year", async () => {
		fetchProfileDashboardMock.mockResolvedValue({
			profile: {
				currentGrade: "大三",
				major: "软件工程",
				learningStage: "项目实践",
				hasClearGoal: "是",
				learningMethodPreference: "项目驱动",
				learningPacePreference: "周末集中",
				contentPreference: ["实践"],
				needGuidance: "需要",
				knowledgeFoundation: "有基础",
				strengths: "执行力强",
				weaknesses: "部署经验不足",
				experience: "做过课程项目",
				shortTermGoal: "完成 AI 项目",
				longTermGoal: "成为 AI 应用开发者",
				weeklyAvailableTime: "每周 8 小时",
				constraints: "周末集中",
			},
			profileCompleteness: 100,
			profileSummaryText: "测试摘要",
			todayLearning: {
				title: "今日学习",
				description: "测试",
				source: "学习路径智能体",
				currentLearningCourse: null,
				currentCourseDetail: null,
				currentCourseOutline: null,
				gradeCourses: [],
				followingCourses: [],
			},
		});

		fetchBranchOverviewMock.mockResolvedValue({
			years: {
				year_1: {
					grade_id: "year_1",
					grade_name: "大一",
					has_courses: true,
					has_outline_content: false,
					is_clickable: true,
					current_course_id: "year_1_course_1",
					courses: [
						{
							course_node_id: "year_1_course_1",
							course_or_chapter_theme: "编程基础",
							course_goal: "打基础",
							status: "current",
							has_outline: false,
						},
					],
				},
				year_2: {
					grade_id: "year_2",
					grade_name: "大二",
					has_courses: false,
					has_outline_content: false,
					is_clickable: false,
					current_course_id: null,
					courses: [],
				},
				year_3: {
					grade_id: "year_3",
					grade_name: "大三",
					has_courses: false,
					has_outline_content: false,
					is_clickable: false,
					current_course_id: null,
					courses: [],
				},
				year_4: {
					grade_id: "year_4",
					grade_name: "大四",
					has_courses: false,
					has_outline_content: false,
					is_clickable: false,
					current_course_id: null,
					courses: [],
				},
			},
			updatedAt: "2026-06-05T00:00:00Z",
		});

		renderBranchPage();

		await waitFor(() => {
			expect(stageText("编程基础")).toBeTruthy();
		});

		expect(screen.queryByText("这个年级还没有课程路径")).toBeNull();
	});

	it("falls back to the first clickable year when profile.currentGrade cannot be mapped", async () => {
		fetchProfileDashboardMock.mockResolvedValue({
			profile: {
				currentGrade: "暂未确认",
				major: "软件工程",
				learningStage: "项目实践",
				hasClearGoal: "是",
				learningMethodPreference: "项目驱动",
				learningPacePreference: "周末集中",
				contentPreference: ["实践"],
				needGuidance: "需要",
				knowledgeFoundation: "有基础",
				strengths: "执行力强",
				weaknesses: "部署经验不足",
				experience: "做过课程项目",
				shortTermGoal: "完成 AI 项目",
				longTermGoal: "成为 AI 应用开发者",
				weeklyAvailableTime: "每周 8 小时",
				constraints: "周末集中",
			},
			profileCompleteness: 100,
			profileSummaryText: "测试摘要",
			todayLearning: {
				title: "今日学习",
				description: "测试",
				source: "学习路径智能体",
				currentLearningCourse: null,
				currentCourseDetail: null,
				currentCourseOutline: null,
				gradeCourses: [],
				followingCourses: [],
			},
		});

		fetchBranchOverviewMock.mockResolvedValue({
			years: {
				year_1: {
					grade_id: "year_1",
					grade_name: "大一",
					has_courses: false,
					has_outline_content: false,
					is_clickable: false,
					current_course_id: null,
					courses: [],
				},
				year_2: {
					grade_id: "year_2",
					grade_name: "大二",
					has_courses: true,
					has_outline_content: false,
					is_clickable: true,
					current_course_id: "year_2_course_1",
					courses: [
						{
							course_node_id: "year_2_course_1",
							course_or_chapter_theme: "工程化 Web 开发基础",
							course_goal: "建立工程能力",
							status: "current",
							has_outline: false,
						},
					],
				},
				year_3: {
					grade_id: "year_3",
					grade_name: "大三",
					has_courses: true,
					has_outline_content: false,
					is_clickable: true,
					current_course_id: "year_3_course_1",
					courses: [
						{
							course_node_id: "year_3_course_1",
							course_or_chapter_theme: "AI 应用开发项目课",
							course_goal: "完成项目",
							status: "current",
							has_outline: false,
						},
					],
				},
				year_4: {
					grade_id: "year_4",
					grade_name: "大四",
					has_courses: false,
					has_outline_content: false,
					is_clickable: false,
					current_course_id: null,
					courses: [],
				},
			},
			updatedAt: "2026-06-05T00:00:00Z",
		});

		renderBranchPage();

		await waitFor(() => {
			expect(stageText("工程化 Web 开发基础")).toBeTruthy();
		});

		expect(screen.queryByText("AI 应用开发项目课")).toBeNull();
	});

	it("falls back to the first clickable year when profile.currentGrade is unsupported postgraduate grade", async () => {
		fetchProfileDashboardMock.mockResolvedValue({
			profile: {
				currentGrade: "研一",
				major: "软件工程",
				learningStage: "项目实践",
				hasClearGoal: "是",
				learningMethodPreference: "项目驱动",
				learningPacePreference: "周末集中",
				contentPreference: ["实践"],
				needGuidance: "需要",
				knowledgeFoundation: "有基础",
				strengths: "执行力强",
				weaknesses: "部署经验不足",
				experience: "做过课程项目",
				shortTermGoal: "完成 AI 项目",
				longTermGoal: "成为 AI 应用开发者",
				weeklyAvailableTime: "每周 8 小时",
				constraints: "周末集中",
			},
			profileCompleteness: 100,
			profileSummaryText: "测试摘要",
			todayLearning: {
				title: "今日学习",
				description: "测试",
				source: "学习路径智能体",
				currentLearningCourse: null,
				currentCourseDetail: null,
				currentCourseOutline: null,
				gradeCourses: [],
				followingCourses: [],
			},
		});

		fetchBranchOverviewMock.mockResolvedValue({
			years: {
				year_1: {
					grade_id: "year_1",
					grade_name: "大一",
					has_courses: false,
					has_outline_content: false,
					is_clickable: false,
					current_course_id: null,
					courses: [],
				},
				year_2: {
					grade_id: "year_2",
					grade_name: "大二",
					has_courses: true,
					has_outline_content: false,
					is_clickable: true,
					current_course_id: "year_2_course_1",
					courses: [
						{
							course_node_id: "year_2_course_1",
							course_or_chapter_theme: "工程化 Web 开发基础",
							course_goal: "建立工程能力",
							status: "current",
							has_outline: false,
						},
					],
				},
				year_3: {
					grade_id: "year_3",
					grade_name: "大三",
					has_courses: true,
					has_outline_content: false,
					is_clickable: true,
					current_course_id: "year_3_course_1",
					courses: [
						{
							course_node_id: "year_3_course_1",
							course_or_chapter_theme: "AI 应用开发项目课",
							course_goal: "完成项目",
							status: "current",
							has_outline: false,
						},
					],
				},
				year_4: {
					grade_id: "year_4",
					grade_name: "大四",
					has_courses: false,
					has_outline_content: false,
					is_clickable: false,
					current_course_id: null,
					courses: [],
				},
			},
			updatedAt: "2026-06-05T00:00:00Z",
		});

		renderBranchPage();

		await waitFor(() => {
			expect(stageText("工程化 Web 开发基础")).toBeTruthy();
		});

		expect(screen.queryByText("AI 应用开发项目课")).toBeNull();
	});

	it("keeps the completed current course in center focus when the latest course is already finished", async () => {
		fetchProfileDashboardMock.mockResolvedValue({
			profile: {
				currentGrade: "大二",
				major: "软件工程",
				learningStage: "项目实践",
				hasClearGoal: "是",
				learningMethodPreference: "项目驱动",
				learningPacePreference: "周末集中",
				contentPreference: ["实践"],
				needGuidance: "需要",
				knowledgeFoundation: "有基础",
				strengths: "执行力强",
				weaknesses: "部署经验不足",
				experience: "做过课程项目",
				shortTermGoal: "完成 AI 项目",
				longTermGoal: "成为 AI 应用开发者",
				weeklyAvailableTime: "每周 8 小时",
				constraints: "周末集中",
			},
			profileCompleteness: 100,
			profileSummaryText: "测试摘要",
			todayLearning: {
				title: "今日学习",
				description: "测试",
				source: "学习路径智能体",
				currentLearningCourse: null,
				currentCourseDetail: null,
				currentCourseOutline: null,
				gradeCourses: [],
				followingCourses: [],
			},
		});

		fetchBranchOverviewMock.mockResolvedValue({
			years: {
				year_1: {
					grade_id: "year_1",
					grade_name: "大一",
					has_courses: false,
					has_outline_content: false,
					is_clickable: false,
					current_course_id: null,
					courses: [],
				},
				year_2: {
					grade_id: "year_2",
					grade_name: "大二",
					has_courses: true,
					has_outline_content: true,
					is_clickable: true,
					current_course_id: "year_2_course_3",
					courses: [
						{
							course_node_id: "year_2_course_1",
							course_or_chapter_theme: "数据结构基础",
							course_goal: "打基础",
							status: "completed",
							has_outline: true,
						},
						{
							course_node_id: "year_2_course_2",
							course_or_chapter_theme: "数据库系统",
							course_goal: "打基础",
							status: "completed",
							has_outline: true,
						},
						{
							course_node_id: "year_2_course_3",
							course_or_chapter_theme: "后端接口实战",
							course_goal: "完成项目",
							status: "completed",
							has_outline: true,
						},
					],
				},
				year_3: {
					grade_id: "year_3",
					grade_name: "大三",
					has_courses: false,
					has_outline_content: false,
					is_clickable: false,
					current_course_id: null,
					courses: [],
				},
				year_4: {
					grade_id: "year_4",
					grade_name: "大四",
					has_courses: false,
					has_outline_content: false,
					is_clickable: false,
					current_course_id: null,
					courses: [],
				},
			},
			updatedAt: "2026-06-05T00:00:00Z",
		});

		const { container } = renderBranchPage();

		await waitFor(() => {
			expect(stageText("后端接口实战")).toBeTruthy();
		});

		const centerNode = container.querySelector(".trail-detail");
		expect(centerNode?.textContent).toContain("后端接口实战");
		expect(centerNode?.textContent).toContain("已学完");
	});

	it("uses the upper course nodes instead of rendering a lower course rail", async () => {
		fetchProfileDashboardMock.mockResolvedValue({
			profile: {
				currentGrade: "大三",
				major: "软件工程",
				learningStage: "项目实践",
				hasClearGoal: "是",
				learningMethodPreference: "项目驱动",
				learningPacePreference: "周末集中",
				contentPreference: ["实践"],
				needGuidance: "需要",
				knowledgeFoundation: "有基础",
				strengths: "执行力强",
				weaknesses: "部署经验不足",
				experience: "做过课程项目",
				shortTermGoal: "完成 AI 项目",
				longTermGoal: "成为 AI 应用开发者",
				weeklyAvailableTime: "每周 8 小时",
				constraints: "周末集中",
			},
			profileCompleteness: 100,
			profileSummaryText: "测试摘要",
			todayLearning: {
				title: "今日学习",
				description: "测试",
				source: "学习路径智能体",
				currentLearningCourse: null,
				currentCourseDetail: null,
				currentCourseOutline: null,
				gradeCourses: [],
				followingCourses: [],
			},
		});

		fetchBranchOverviewMock.mockResolvedValue({
			years: {
				year_1: {
					grade_id: "year_1",
					grade_name: "大一",
					has_courses: false,
					has_outline_content: false,
					is_clickable: false,
					current_course_id: null,
					courses: [],
				},
				year_2: {
					grade_id: "year_2",
					grade_name: "大二",
					has_courses: false,
					has_outline_content: false,
					is_clickable: false,
					current_course_id: null,
					courses: [],
				},
				year_3: {
					grade_id: "year_3",
					grade_name: "大三",
					has_courses: true,
					has_outline_content: true,
					is_clickable: true,
					current_course_id: "year_3_course_2",
					courses: [
						{
							course_node_id: "year_3_course_1",
							course_or_chapter_theme: "AI 应用开发基础能力搭建",
							course_goal: "完成最小功能闭环",
							status: "completed",
							has_outline: true,
						},
						{
							course_node_id: "year_3_course_2",
							course_or_chapter_theme: "AI 应用开发项目实战",
							course_goal: "完成项目验收",
							status: "current",
							has_outline: true,
						},
						{
							course_node_id: "year_3_course_3",
							course_or_chapter_theme: "AI 应用部署与监控实战",
							course_goal: "完成部署与监控闭环",
							status: "locked",
							has_outline: false,
						},
					],
				},
				year_4: {
					grade_id: "year_4",
					grade_name: "大四",
					has_courses: false,
					has_outline_content: false,
					is_clickable: false,
					current_course_id: null,
					courses: [],
				},
			},
			updatedAt: "2026-06-05T00:00:00Z",
		});

		const { container } = renderBranchPage();

		await waitFor(() => {
			expect(
				screen.getByText("这一学年共 3 门课程，按顺序一门门解锁。"),
			).toBeTruthy();
		});

		expect(screen.queryByText("第 1 门 · AI 应用开发基础能力搭建")).toBeNull();
		expect(screen.queryByText("第 2 门 · AI 应用开发项目实战")).toBeNull();
		expect(screen.queryByText("第 3 门 · AI 应用部署与监控实战")).toBeNull();
		expect(container.querySelector(".branch-course-rail")).toBeNull();

		let centerNode = container.querySelector(".trail-detail");
		expect(centerNode?.textContent).toContain("AI 应用开发项目实战");

		fireEvent.click(
			screen.getByRole("button", {
				name: /大三第 1 门课程（为你规划）：AI 应用开发基础能力搭建，已完成/,
			}),
		);

		await waitFor(() => {
			const nextCenterNode = container.querySelector(".trail-detail");
			expect(nextCenterNode?.textContent).toContain("AI 应用开发基础能力搭建");
		});

		centerNode = container.querySelector(".trail-detail");
		expect(centerNode?.textContent).toContain("AI 应用开发基础能力搭建");
	});

	it("navigates completed and current courses to leaf while locked courses stay on branch", async () => {
		fetchProfileDashboardMock.mockResolvedValue({
			profile: {
				currentGrade: "大三",
				major: "软件工程",
				learningStage: "项目实践",
				hasClearGoal: "是",
				learningMethodPreference: "项目驱动",
				learningPacePreference: "周末集中",
				contentPreference: ["实践"],
				needGuidance: "需要",
				knowledgeFoundation: "有基础",
				strengths: "执行力强",
				weaknesses: "部署经验不足",
				experience: "做过课程项目",
				shortTermGoal: "完成 AI 项目",
				longTermGoal: "成为 AI 应用开发者",
				weeklyAvailableTime: "每周 8 小时",
				constraints: "周末集中",
			},
			profileCompleteness: 100,
			profileSummaryText: "测试摘要",
			todayLearning: {
				title: "今日学习",
				description: "测试",
				source: "学习路径智能体",
				currentLearningCourse: null,
				currentCourseDetail: null,
				currentCourseOutline: null,
				gradeCourses: [],
				followingCourses: [],
			},
		});
		fetchBranchOverviewMock.mockResolvedValue({
			years: {
				year_1: {
					grade_id: "year_1",
					grade_name: "大一",
					has_courses: false,
					has_outline_content: false,
					is_clickable: false,
					current_course_id: null,
					courses: [],
				},
				year_2: {
					grade_id: "year_2",
					grade_name: "大二",
					has_courses: false,
					has_outline_content: false,
					is_clickable: false,
					current_course_id: null,
					courses: [],
				},
				year_3: {
					grade_id: "year_3",
					grade_name: "大三",
					has_courses: true,
					has_outline_content: true,
					is_clickable: true,
					current_course_id: "year_3_course_2",
					courses: [
						{
							course_node_id: "year_3_course_1",
							course_or_chapter_theme: "已完成课程",
							course_goal: "复习",
							status: "completed",
							has_outline: true,
						},
						{
							course_node_id: "year_3_course_2",
							course_or_chapter_theme: "当前课程",
							course_goal: "学习",
							status: "current",
							has_outline: true,
						},
						{
							course_node_id: "year_3_course_3",
							course_or_chapter_theme: "锁定课程",
							course_goal: "以后学习",
							status: "locked",
							has_outline: false,
						},
					],
				},
				year_4: {
					grade_id: "year_4",
					grade_name: "大四",
					has_courses: false,
					has_outline_content: false,
					is_clickable: false,
					current_course_id: null,
					courses: [],
				},
			},
			updatedAt: "2026-06-05T00:00:00Z",
		});

		vi.stubGlobal("localStorage", {
			getItem: vi.fn((key: string) =>
				key === "mutiagent-auth"
					? JSON.stringify({
							token: "token-1",
							user: {
								uid: "user-1",
								username: "测试用户",
								identifier: "user@example.com",
								role: "student",
								school: "南山大学",
								major: "软件工程",
								class_name: "一班",
								provider: "password",
								is_active: true,
								created_at: "2026-06-02T00:00:00Z",
								last_login_at: null,
							},
						})
					: null,
			),
			setItem: vi.fn(),
			removeItem: vi.fn(),
		});

		const completedView = renderBranchWithLeafRoute();
		await waitFor(() => expect(stageText("当前课程")).toBeTruthy());
		fireEvent.click(
			screen.getByRole("button", {
				name: /大三第 1 门课程（为你规划）：已完成课程，已完成/,
			}),
		);
		fireEvent.click(
			screen.getByRole("button", {
				name: /大三第 1 门课程（为你规划）：已完成课程，已完成/,
			}),
		);
		await waitFor(() =>
			expect(screen.getByTestId("location").textContent).toBe(
				"/leaf/year_3_course_1",
			),
		);
		completedView.unmount();

		const currentView = renderBranchWithLeafRoute();
		await waitFor(() => expect(stageText("当前课程")).toBeTruthy());
		fireEvent.click(
			screen.getByRole("button", {
				name: /大三第 2 门课程（为你规划）：当前课程，进行中/,
			}),
		);
		await waitFor(() =>
			expect(screen.getByTestId("location").textContent).toBe(
				"/leaf/year_3_course_2",
			),
		);
		currentView.unmount();

		renderBranchWithLeafRoute();
		await waitFor(() => expect(stageText("当前课程")).toBeTruthy());
		fireEvent.click(
			screen.getByRole("button", {
				name: /大三第 3 门课程（为你规划）：锁定课程，未开放/,
			}),
		);
		expect(screen.getByTestId("location").textContent).toBe("/branch");
		expect(screen.getByRole("status").textContent).toBe(
			"学完「当前课程」后解锁",
		);

		// 后台刷新课程（新数组、同样的课程）不能把刚给出的提示冲掉。
		const calls = fetchBranchOverviewMock.mock.calls.length;
		await act(async () => {
			const channel = createFrameChannel();
			actionStore.start(
				branchPathKey("user-1"),
				branchPathAdapter,
				{ channel },
				BRANCH_PATH_ANCHOR,
			);
			channel.push({
				event: "agent_result",
				data: {
					agent: "learning_path_agent",
					update_type: "learning_path_generated",
					success: true,
				},
			});
			channel.end();
			await Promise.resolve();
		});
		await waitFor(() =>
			expect(fetchBranchOverviewMock.mock.calls.length).toBeGreaterThan(calls),
		);
		expect(screen.getByRole("status").textContent).toBe(
			"学完「当前课程」后解锁",
		);
	});

	it("switches the stage content when the user selects another clickable year", async () => {
		fetchProfileDashboardMock.mockResolvedValue({
			profile: {
				currentGrade: "大三",
				major: "软件工程",
				learningStage: "项目实践",
				hasClearGoal: "是",
				learningMethodPreference: "项目驱动",
				learningPacePreference: "周末集中",
				contentPreference: ["实践"],
				needGuidance: "需要",
				knowledgeFoundation: "有基础",
				strengths: "执行力强",
				weaknesses: "部署经验不足",
				experience: "做过课程项目",
				shortTermGoal: "完成 AI 项目",
				longTermGoal: "成为 AI 应用开发者",
				weeklyAvailableTime: "每周 8 小时",
				constraints: "周末集中",
			},
			profileCompleteness: 100,
			profileSummaryText: "测试摘要",
			todayLearning: {
				title: "今日学习",
				description: "测试",
				source: "学习路径智能体",
				currentLearningCourse: null,
				currentCourseDetail: null,
				currentCourseOutline: null,
				gradeCourses: [],
				followingCourses: [],
			},
		});

		fetchBranchOverviewMock.mockResolvedValue({
			years: {
				year_1: {
					grade_id: "year_1",
					grade_name: "大一",
					has_courses: true,
					has_outline_content: false,
					is_clickable: true,
					current_course_id: null,
					courses: [
						{
							course_node_id: "year_1_course_1",
							course_or_chapter_theme: "编程基础",
							course_goal: "打基础",
							status: "completed",
							has_outline: false,
						},
					],
				},
				year_2: {
					grade_id: "year_2",
					grade_name: "大二",
					has_courses: true,
					has_outline_content: false,
					is_clickable: true,
					current_course_id: null,
					courses: [
						{
							course_node_id: "year_2_course_1",
							course_or_chapter_theme: "工程化 Web 开发基础",
							course_goal: "建立工程能力",
							status: "completed",
							has_outline: false,
						},
					],
				},
				year_3: {
					grade_id: "year_3",
					grade_name: "大三",
					has_courses: true,
					has_outline_content: true,
					is_clickable: true,
					current_course_id: "year_3_course_1",
					courses: [
						{
							course_node_id: "year_3_course_1",
							course_or_chapter_theme: "AI 应用开发项目课",
							course_goal: "完成项目",
							status: "current",
							has_outline: true,
						},
					],
				},
				year_4: {
					grade_id: "year_4",
					grade_name: "大四",
					has_courses: true,
					has_outline_content: false,
					is_clickable: true,
					current_course_id: null,
					courses: [
						{
							course_node_id: "year_4_course_1",
							course_or_chapter_theme: "就业级作品集与迭代优化",
							course_goal: "完成作品集整理",
							status: "locked",
							has_outline: false,
						},
					],
				},
			},
			updatedAt: "2026-06-05T00:00:00Z",
		});

		renderBranchPage();

		await waitFor(() => {
			expect(stageText("AI 应用开发项目课")).toBeTruthy();
		});

		fireEvent.click(screen.getByRole("button", { name: "大四" }));

		await waitFor(() => {
			expect(stageText("就业级作品集与迭代优化")).toBeTruthy();
		});

		expect(screen.queryByText("AI 应用开发项目课")).toBeNull();

		fireEvent.click(screen.getByRole("button", { name: "大二" }));

		await waitFor(() => {
			expect(stageText("工程化 Web 开发基础")).toBeTruthy();
		});

		expect(screen.queryByText("就业级作品集与迭代优化")).toBeNull();

		fireEvent.click(screen.getByRole("button", { name: "大一" }));

		await waitFor(() => {
			expect(stageText("编程基础")).toBeTruthy();
		});

		expect(screen.queryByText("工程化 Web 开发基础")).toBeNull();
	});

	it("刚生成路径进入繁枝：课程在原位长出，不再盖全屏浮层，直接提示从哪里开始", async () => {
		fetchProfileDashboardMock.mockResolvedValue({
			profile: {
				currentGrade: "大三",
				major: "软件工程",
				learningStage: "项目实践",
				hasClearGoal: "是",
				learningMethodPreference: "项目驱动",
				learningPacePreference: "周末集中",
				contentPreference: ["实践"],
				needGuidance: "需要",
				knowledgeFoundation: "有基础",
				strengths: "执行力强",
				weaknesses: "部署经验不足",
				experience: "做过课程项目",
				shortTermGoal: "完成 AI 项目",
				longTermGoal: "成为 AI 应用开发者",
				weeklyAvailableTime: "每周 8 小时",
				constraints: "周末集中",
			},
			profileCompleteness: 100,
			profileSummaryText: "测试摘要",
			todayLearning: {
				title: "今日学习",
				description: "测试",
				source: "学习路径智能体",
				currentLearningCourse: null,
				currentCourseDetail: null,
				currentCourseOutline: null,
				gradeCourses: [],
				followingCourses: [],
			},
		});

		fetchBranchOverviewMock.mockResolvedValue({
			years: {
				year_1: {
					grade_id: "year_1",
					grade_name: "大一",
					has_courses: false,
					has_outline_content: false,
					is_clickable: false,
					current_course_id: null,
					courses: [],
				},
				year_2: {
					grade_id: "year_2",
					grade_name: "大二",
					has_courses: false,
					has_outline_content: false,
					is_clickable: false,
					current_course_id: null,
					courses: [],
				},
				year_3: {
					grade_id: "year_3",
					grade_name: "大三",
					has_courses: true,
					has_outline_content: true,
					is_clickable: true,
					current_course_id: "year_3_course_1",
					courses: [
						{
							course_node_id: "year_3_course_1",
							course_or_chapter_theme: "AI 应用开发项目课",
							course_goal: "完成项目",
							status: "current",
							has_outline: true,
						},
					],
				},
				year_4: {
					grade_id: "year_4",
					grade_name: "大四",
					has_courses: false,
					has_outline_content: false,
					is_clickable: false,
					current_course_id: null,
					courses: [],
				},
			},
			updatedAt: "2026-06-05T00:00:00Z",
		});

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
						role: "student",
						school: "南山大学",
						major: "软件工程",
						class_name: "一班",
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

		render(
			<AuthProvider>
				<MemoryRouter
					initialEntries={[
						{ pathname: "/branch", state: { justGeneratedPath: true } },
					]}
				>
					<Routes>
						<Route path="/branch" element={<BranchPage />} />
					</Routes>
				</MemoryRouter>
			</AuthProvider>,
		);

		await waitFor(() => {
			expect(screen.getByText("点击此处，开启第一章学习")).toBeTruthy();
		});
		// 不再有全屏浮层，也不再有写死的“剪枝精简了 2 门”之类的说法。
		expect(screen.queryByText("你的自适应学习路径已顺利编织完成。")).toBeNull();
		expect(screen.queryByText(/剪枝精简/)).toBeNull();

		// Verify coachmark balloon is rendered
		expect(screen.getByText("点击此处，开启第一章学习")).toBeTruthy();

		// Click coachmark to dismiss it
		const coachmark = screen.getByText("点击此处，开启第一章学习");
		fireEvent.click(coachmark);

		// Verify coachmark is dismissed
		await waitFor(() => {
			expect(screen.queryByText("点击此处，开启第一章学习")).toBeNull();
		});
	});

	it("对话里生成了新路径（运行时报告成功）：静默刷新繁枝，新课程在原位出现", async () => {
		fetchProfileDashboardMock.mockResolvedValue({
			profile: {
				currentGrade: "大三",
				major: "软件工程",
				learningStage: "项目实践",
				hasClearGoal: "是",
				learningMethodPreference: "项目驱动",
				learningPacePreference: "周末集中",
				contentPreference: ["实践"],
				needGuidance: "需要",
				knowledgeFoundation: "有基础",
				strengths: "执行力强",
				weaknesses: "部署经验不足",
				experience: "做过课程项目",
				shortTermGoal: "完成 AI 项目",
				longTermGoal: "成为 AI 应用开发者",
				weeklyAvailableTime: "每周 8 小时",
				constraints: "周末集中",
			},
			profileCompleteness: 100,
			profileSummaryText: "测试摘要",
			todayLearning: {
				title: "今日学习",
				description: "测试",
				source: "学习路径智能体",
				currentLearningCourse: null,
				currentCourseDetail: null,
				currentCourseOutline: null,
				gradeCourses: [],
				followingCourses: [],
			},
		});

		fetchBranchOverviewMock
			.mockResolvedValueOnce({
				years: {
					year_1: {
						grade_id: "year_1",
						grade_name: "大一",
						has_courses: false,
						has_outline_content: false,
						is_clickable: false,
						current_course_id: null,
						courses: [],
					},
					year_2: {
						grade_id: "year_2",
						grade_name: "大二",
						has_courses: false,
						has_outline_content: false,
						is_clickable: false,
						current_course_id: null,
						courses: [],
					},
					year_3: {
						grade_id: "year_3",
						grade_name: "大三",
						has_courses: true,
						has_outline_content: false,
						is_clickable: true,
						current_course_id: "year_3_course_1",
						courses: [
							{
								course_node_id: "year_3_course_1",
								course_or_chapter_theme: "旧课程路径",
								course_goal: "等待更新",
								status: "current",
								has_outline: false,
							},
						],
					},
					year_4: {
						grade_id: "year_4",
						grade_name: "大四",
						has_courses: false,
						has_outline_content: false,
						is_clickable: false,
						current_course_id: null,
						courses: [],
					},
				},
				updatedAt: "2026-06-05T00:00:00Z",
			})
			.mockResolvedValueOnce({
				years: {
					year_1: {
						grade_id: "year_1",
						grade_name: "大一",
						has_courses: false,
						has_outline_content: false,
						is_clickable: false,
						current_course_id: null,
						courses: [],
					},
					year_2: {
						grade_id: "year_2",
						grade_name: "大二",
						has_courses: false,
						has_outline_content: false,
						is_clickable: false,
						current_course_id: null,
						courses: [],
					},
					year_3: {
						grade_id: "year_3",
						grade_name: "大三",
						has_courses: true,
						has_outline_content: true,
						is_clickable: true,
						current_course_id: "year_3_course_1",
						courses: [
							{
								course_node_id: "year_3_course_1",
								course_or_chapter_theme: "AI Agent 开发基础能力搭建",
								course_goal: "完成最小功能闭环",
								status: "current",
								has_outline: true,
							},
						],
					},
					year_4: {
						grade_id: "year_4",
						grade_name: "大四",
						has_courses: false,
						has_outline_content: false,
						is_clickable: false,
						current_course_id: null,
						courses: [],
					},
				},
				updatedAt: "2026-06-05T00:01:00Z",
			});

		renderBranchPage();

		await waitFor(() => {
			expect(stageText("旧课程路径")).toBeTruthy();
		});

		await act(async () => {
			const channel = createFrameChannel();
			actionStore.start(
				branchPathKey("user-1"),
				branchPathAdapter,
				{ channel },
				BRANCH_PATH_ANCHOR,
			);
			for (const event of [
				"agent_calling",
				"data_update",
				"agent_result",
			] as const)
				channel.push({
					event,
					data: {
						agent: "learning_path_agent",
						update_type: "learning_path_generated",
						success: true,
					},
				});
			channel.end();
			await Promise.resolve();
		});

		await waitFor(() => {
			expect(fetchBranchOverviewMock).toHaveBeenCalledTimes(2);
			expect(stageText("AI Agent 开发基础能力搭建")).toBeTruthy();
		});

		expect(screen.queryByText("旧课程路径")).toBeNull();
	});

	it("merges preset courses from localStorage, unlocks custom nodes when parent is completed, and renders highlight paths when clicked", async () => {
		fetchProfileDashboardMock.mockResolvedValue({
			profile: {
				currentGrade: "大一",
				major: "计算机科学",
				learningStage: "基础学年",
				hasClearGoal: "是",
				learningMethodPreference: "系统学习",
				learningPacePreference: "标准节奏",
				contentPreference: ["理论"],
				needGuidance: "是",
				knowledgeFoundation: "零基础",
				strengths: "逻辑思维",
				weaknesses: "无实践经验",
				experience: "无",
				shortTermGoal: "掌握基础",
				longTermGoal: "做一名后端工程师",
				weeklyAvailableTime: "每周 10 小时",
				constraints: "无",
			},
			profileCompleteness: 100,
			profileSummaryText: "测试摘要",
			todayLearning: {
				title: "今日学习",
				description: "测试",
				source: "学习路径智能体",
				currentLearningCourse: null,
				currentCourseDetail: null,
				currentCourseOutline: null,
				gradeCourses: [],
				followingCourses: [],
			},
		});

		fetchBranchOverviewMock.mockResolvedValue({
			years: {
				year_1: {
					grade_id: "year_1",
					grade_name: "大一",
					has_courses: true,
					has_outline_content: true,
					is_clickable: true,
					current_course_id: "preset_parent_1",
					courses: [
						{
							course_node_id: "preset_parent_1",
							course_or_chapter_theme: "编程导论",
							course_goal: "基础编程",
							status: "completed",
							has_outline: true,
						},
					],
				},
				year_2: {
					grade_id: "year_2",
					grade_name: "大二",
					has_courses: false,
					has_outline_content: false,
					is_clickable: false,
					current_course_id: null,
					courses: [],
				},
				year_3: {
					grade_id: "year_3",
					grade_name: "大三",
					has_courses: false,
					has_outline_content: false,
					is_clickable: false,
					current_course_id: null,
					courses: [],
				},
				year_4: {
					grade_id: "year_4",
					grade_name: "大四",
					has_courses: false,
					has_outline_content: false,
					is_clickable: false,
					current_course_id: null,
					courses: [],
				},
			},
			updatedAt: "2026-06-05T00:00:00Z",
		});

		const customPresetCourse = {
			course_node_id: "custom_child_1",
			course_or_chapter_theme: "C++ 高级编程",
			course_goal: "面向对象与泛型",
			status: "locked",
			has_outline: true,
			is_custom: true,
			parent_preset_id: "preset_parent_1",
			prerequisite_ids: ["preset_parent_1"],
			time_arrangement: {
				semester_scope: "1",
				duration: "4 weeks",
			},
		};
		getMatchedProgramMock.mockResolvedValue({
			program_id: "program-1",
			admin_uid: "admin-1",
			admin_name: "测试管理员",
			admin_identifier: "admin@example.com",
			school: "南山大学",
			major: "软件工程",
			class_name: "一班",
			courses: [customPresetCourse],
			published_at: "2026-06-15T10:00:00.000Z",
			updated_at: "2026-06-15T10:00:00.000Z",
		});

		const store: Record<string, string> = {
			"mutiagent-auth": JSON.stringify({
				token: "token-1",
				user: {
					uid: "user-1",
					username: "测试用户",
					identifier: "student@example.com",
					role: "student",
					school: "南山大学",
					major: "软件工程",
					class_name: "一班",
					provider: "password",
					is_active: true,
					created_at: "2026-06-02T00:00:00Z",
					last_login_at: null,
				},
			}),
		};

		vi.stubGlobal("localStorage", {
			getItem: vi.fn((key: string) => store[key] || null),
			setItem: vi.fn((key: string, value: string) => {
				store[key] = value;
			}),
			removeItem: vi.fn((key: string) => {
				delete store[key];
			}),
		});

		render(
			<AuthProvider>
				<AiWidgetProvider>
					<MemoryRouter>
						<BranchPage />
					</MemoryRouter>
				</AiWidgetProvider>
			</AuthProvider>,
		);

		await waitFor(() => {
			expect(stageText("编程导论")).toBeTruthy();
			expect(stageText("C++ 高级编程")).toBeTruthy();
		});

		const customCardButton = within(
			document.querySelector<HTMLElement>(".trail-path") ?? document.body,
		).getByRole("button", { name: /C\+\+/ });
		expect(customCardButton).toBeTruthy();

		fireEvent.click(customCardButton);

		// 选中的培养方案课程显示在左侧课程详情里，并标明来源
		await waitFor(() => {
			const detail = document.querySelector(".trail-detail");
			expect(detail?.textContent).toContain("C++ 高级编程");
			expect(detail?.textContent).toContain("培养方案");
		});
	});

	it("renders source labels for self-selected and custom-program courses", async () => {
		fetchProfileDashboardMock.mockResolvedValue({
			profile: {
				currentGrade: "大一",
				major: "软件工程",
				learningStage: "基础学习",
				hasClearGoal: "是",
				learningMethodPreference: "项目驱动",
				learningPacePreference: "稳定推进",
				contentPreference: ["实践"],
				needGuidance: "需要",
				knowledgeFoundation: "有基础",
				strengths: "执行力强",
				weaknesses: "算法薄弱",
				experience: "做过课程项目",
				shortTermGoal: "完成基础课",
				longTermGoal: "成为工程师",
				weeklyAvailableTime: "每周 8 小时",
				constraints: "课余时间",
			},
			profileCompleteness: 100,
			profileSummaryText: "测试摘要",
			todayLearning: {
				title: "今日学习",
				description: "测试",
				source: "学习路径智能体",
				currentLearningCourse: null,
				currentCourseDetail: null,
				currentCourseOutline: null,
				gradeCourses: [],
				followingCourses: [],
			},
		});

		fetchBranchOverviewMock.mockResolvedValue({
			years: {
				year_1: {
					grade_id: "year_1",
					grade_name: "大一",
					has_courses: true,
					has_outline_content: false,
					is_clickable: true,
					current_course_id: "self_course_1",
					courses: [
						{
							course_node_id: "self_course_1",
							course_or_chapter_theme: "编程导论",
							course_goal: "建立编程基础",
							status: "current",
							has_outline: false,
						},
					],
				},
				year_2: {
					grade_id: "year_2",
					grade_name: "大二",
					has_courses: false,
					has_outline_content: false,
					is_clickable: false,
					current_course_id: null,
					courses: [],
				},
				year_3: {
					grade_id: "year_3",
					grade_name: "大三",
					has_courses: false,
					has_outline_content: false,
					is_clickable: false,
					current_course_id: null,
					courses: [],
				},
				year_4: {
					grade_id: "year_4",
					grade_name: "大四",
					has_courses: false,
					has_outline_content: false,
					is_clickable: false,
					current_course_id: null,
					courses: [],
				},
			},
			updatedAt: "2026-06-05T00:00:00Z",
		});
		getMatchedProgramMock.mockResolvedValue({
			program_id: "program-1",
			admin_uid: "admin-1",
			admin_name: "测试管理员",
			admin_identifier: "admin@example.com",
			school: "南山大学",
			major: "软件工程",
			class_name: "一班",
			courses: [
				{
					course_node_id: "program_course_1",
					course_or_chapter_theme: "C++ 高级编程",
					course_goal: "补充学校培养方案课程",
					status: "locked",
					has_outline: true,
					is_custom: false,
					time_arrangement: {
						semester_scope: "1",
						duration: "4 周",
					},
				},
			],
			published_at: "2026-06-15T10:00:00.000Z",
			updated_at: "2026-06-15T10:00:00.000Z",
		});

		const store: Record<string, string> = {
			"mutiagent-auth": JSON.stringify({
				token: "token-1",
				user: {
					uid: "user-1",
					username: "测试用户",
					identifier: "student@example.com",
					role: "student",
					school: "南山大学",
					major: "软件工程",
					class_name: "一班",
					provider: "password",
					is_active: true,
					created_at: "2026-06-02T00:00:00Z",
					last_login_at: null,
				},
			}),
		};

		vi.stubGlobal("localStorage", {
			getItem: vi.fn((key: string) => store[key] || null),
			setItem: vi.fn((key: string, value: string) => {
				store[key] = value;
			}),
			removeItem: vi.fn((key: string) => {
				delete store[key];
			}),
		});

		render(
			<AuthProvider>
				<AiWidgetProvider>
					<MemoryRouter>
						<BranchPage />
					</MemoryRouter>
				</AiWidgetProvider>
			</AuthProvider>,
		);

		await waitFor(() => {
			expect(stageText("编程导论")).toBeTruthy();
			expect(stageText("C++ 高级编程")).toBeTruthy();
		});

		expect(
			screen.getByRole("button", {
				name: /^大一第 1 门课程（为你规划）：编程导论，进行中$/,
			}),
		).toBeTruthy();
		expect(
			screen.getByRole("button", {
				name: /^大一第 2 门课程（培养方案）：C\+\+ 高级编程，未开放$/,
			}),
		).toBeTruthy();
		expect(screen.getByText(/· 为你规划$/)).toBeTruthy();
		expect(screen.getByText("班级培养方案")).toBeTruthy();
	});

	it("loads custom-program courses from the student cohort binding", async () => {
		fetchProfileDashboardMock.mockResolvedValue({
			profile: {
				currentGrade: "大一",
				major: "软件工程",
				learningStage: "基础学习",
				hasClearGoal: "是",
				learningMethodPreference: "项目驱动",
				learningPacePreference: "稳定推进",
				contentPreference: ["实践"],
				needGuidance: "需要",
				knowledgeFoundation: "有基础",
				strengths: "执行力强",
				weaknesses: "算法薄弱",
				experience: "做过课程项目",
				shortTermGoal: "完成基础课",
				longTermGoal: "成为工程师",
				weeklyAvailableTime: "每周 8 小时",
				constraints: "课余时间",
			},
			profileCompleteness: 100,
			profileSummaryText: "测试摘要",
			todayLearning: {
				title: "今日学习",
				description: "测试",
				source: "学习路径智能体",
				currentLearningCourse: null,
				currentCourseDetail: null,
				currentCourseOutline: null,
				gradeCourses: [],
				followingCourses: [],
			},
		});

		fetchBranchOverviewMock.mockResolvedValue({
			years: {
				year_1: {
					grade_id: "year_1",
					grade_name: "大一",
					has_courses: true,
					has_outline_content: false,
					is_clickable: true,
					current_course_id: "self_course_1",
					courses: [
						{
							course_node_id: "self_course_1",
							course_or_chapter_theme: "编程导论",
							course_goal: "建立编程基础",
							status: "current",
							has_outline: false,
						},
					],
				},
				year_2: {
					grade_id: "year_2",
					grade_name: "大二",
					has_courses: false,
					has_outline_content: false,
					is_clickable: false,
					current_course_id: null,
					courses: [],
				},
				year_3: {
					grade_id: "year_3",
					grade_name: "大三",
					has_courses: false,
					has_outline_content: false,
					is_clickable: false,
					current_course_id: null,
					courses: [],
				},
				year_4: {
					grade_id: "year_4",
					grade_name: "大四",
					has_courses: false,
					has_outline_content: false,
					is_clickable: false,
					current_course_id: null,
					courses: [],
				},
			},
			updatedAt: "2026-06-05T00:00:00Z",
		});
		getMatchedProgramMock.mockResolvedValue({
			program_id: "program-1",
			admin_uid: "admin-1",
			admin_name: "测试管理员",
			admin_identifier: "admin@example.com",
			school: "南山大学",
			major: "软件工程",
			class_name: "一班",
			courses: [
				{
					course_node_id: "program_course_1",
					course_or_chapter_theme: "C++ 高级编程",
					course_goal: "补充学校培养方案课程",
					status: "locked",
					has_outline: true,
					is_custom: false,
					time_arrangement: {
						semester_scope: "1",
						duration: "4 周",
					},
				},
			],
			published_at: "2026-06-15T10:00:00.000Z",
			updated_at: "2026-06-15T10:00:00.000Z",
		});

		const store: Record<string, string> = {
			"mutiagent-auth": JSON.stringify({
				token: "token-1",
				user: {
					uid: "student-1",
					username: "测试学生",
					identifier: "student@example.com",
					role: "student",
					school: "南山大学",
					major: "软件工程",
					class_name: "一班",
					provider: "password",
					is_active: true,
					created_at: "2026-06-02T00:00:00Z",
					last_login_at: null,
				},
			}),
		};

		vi.stubGlobal("localStorage", {
			getItem: vi.fn((key: string) => store[key] || null),
			setItem: vi.fn((key: string, value: string) => {
				store[key] = value;
			}),
			removeItem: vi.fn((key: string) => {
				delete store[key];
			}),
		});

		renderBranchWithLeafRoute();

		await waitFor(() => {
			expect(stageText("编程导论")).toBeTruthy();
			expect(stageText("C++ 高级编程")).toBeTruthy();
		});

		fireEvent.click(
			screen.getByRole("button", {
				name: /^大一第 2 门课程（培养方案）：C\+\+ 高级编程，未开放$/,
			}),
		);
		expect(
			await screen.findByText(/来自班级培养方案，还没排进学习路径/),
		).toBeTruthy();
		expect(screen.getByRole("button", { name: "加入学习路径" })).toBeTruthy();
		// 路由没有离开路径页
		expect(screen.queryByTestId("location")?.textContent ?? "/branch").toBe(
			"/branch",
		);
	});

	it("路径加载失败时可以重新加载", async () => {
		fetchBranchOverviewMock.mockReset();
		fetchBranchOverviewMock
			.mockRejectedValueOnce(new Error("繁枝数据加载失败"))
			.mockResolvedValue({ updatedAt: null, years: {} });
		renderBranchPage();
		fireEvent.click(await screen.findByRole("button", { name: "重新加载" }));
		await waitFor(() =>
			expect(screen.queryByText("繁枝数据加载失败")).toBeNull(),
		);
		expect(fetchBranchOverviewMock).toHaveBeenCalledTimes(2);
	});

	it("画像和培养方案读取失败时，已有路径照常显示", async () => {
		fetchBranchOverviewMock.mockReset();
		fetchBranchOverviewMock.mockResolvedValue({
			updatedAt: null,
			years: {
				year_1: {
					grade_id: "year_1",
					grade_name: "大一",
					has_courses: true,
					has_outline_content: false,
					is_clickable: true,
					current_course_id: "a",
					courses: [
						{
							course_node_id: "a",
							course_or_chapter_theme: "中国古代史",
							course_goal: "目标",
							status: "current",
							has_outline: false,
							source_mode: "general",
						},
					],
				},
			},
		});
		fetchProfileDashboardMock.mockRejectedValue(new Error("画像失败"));
		getMatchedProgramMock.mockRejectedValue(new Error("方案失败"));
		renderBranchPage();
		await waitFor(() => expect(stageText("中国古代史")).toBeTruthy());
		expect(screen.getByText(/班级培养方案没有加载出来/)).toBeTruthy();
		expect(screen.getByText("AI 编写，未引用教材")).toBeTruthy();
	});
});
