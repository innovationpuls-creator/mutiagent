import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiWidgetProvider } from "../../contexts/AiWidgetContext";
import type { CanopyOverview } from "../../types/canopy";
import type { LeafCourseResponse } from "../../types/leaf";
import { CanopyPage } from "./CanopyPage";

const fetchCanopyOverviewMock = vi.fn();
const fetchLeafCourseMock = vi.fn();

vi.mock("../../api/branch", () => ({
	fetchCanopyOverview: (...args: unknown[]) => fetchCanopyOverviewMock(...args),
}));
vi.mock("../../api/profile", () => ({
	fetchProfileDashboard: () => Promise.reject(new Error("没有画像")),
}));
vi.mock("../../api/leaf", () => ({
	fetchLeafCourse: (...args: unknown[]) => fetchLeafCourseMock(...args),
}));
vi.mock("../../api/forest", () => ({
	fetchForestQuizSession: () => Promise.reject(new Error("没有测验")),
}));
vi.mock("../../contexts/AuthContext", () => ({
	useAuth: () => ({
		token: "test-token",
		isAuthReady: true,
		user: { uid: "u1" },
		login: vi.fn(),
		logout: vi.fn(),
	}),
}));

const OVERVIEW: CanopyOverview = {
	courses: [
		{
			id: "math",
			title: "数学基础与复杂度分析",
			grade: "year_1",
			status: "in_progress",
			description: "",
			prerequisite_ids: [],
		},
		{
			id: "arrays",
			title: "基于数组的结构",
			grade: "year_1",
			status: "in_progress",
			description: "",
			prerequisite_ids: [],
		},
	],
	growthStage: 3,
	completedCount: 1,
	activeRate: 25,
	avgScore: 81,
	quizAttempts: 2,
	milestones: [],
	focusCourseId: "math",
};

function leaf(): LeafCourseResponse {
	const chapter = (id: string, title: string) => [
		{ section_id: id, parent_section_id: null, title },
		...[1, 2, 3].map((n) => ({
			section_id: `${id}.${n}`,
			parent_section_id: id,
			title: `小节 ${n}`,
		})),
	];
	const ready = ["1.1", "1.2", "1.3", "2.1", "2.2", "2.3"];
	return {
		access_state: "available",
		course: {
			course_node_id: "math",
			grade_id: "year_1",
			course_or_chapter_theme: "数学基础与复杂度分析",
			course_goal: "",
			status: "current",
			has_outline: true,
		},
		outline: {
			sections: [
				...chapter("1", "第一章：指数与对数"),
				...chapter("2", "第二章：计算模型"),
			],
		},
		sections: [],
		section_composed_markdowns: {},
		section_resource_errors: {},
		section_progress: Object.fromEntries(
			ready.map((id) => [id, { compose: "completed" }]),
		),
		chapter_progress: [
			{
				chapter_id: "1",
				state: "passed",
				best_score: 81,
				latest_attempt_id: "a1",
				latest_score: 81,
				latest_passed: true,
				passing_score: 70,
				weak_section_ids: [],
			},
			{
				chapter_id: "2",
				state: "available",
				best_score: 0,
				latest_attempt_id: null,
				latest_score: null,
				latest_passed: null,
				passing_score: 70,
				weak_section_ids: [],
			},
		],
		generation_status: null,
		can_generate: true,
		first_generatable_chapter_id: null,
		locked_reason: null,
	} as unknown as LeafCourseResponse;
}

const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
	getItem: (key: string) => store.get(key) ?? null,
	setItem: (key: string, value: string) => store.set(key, value),
	removeItem: (key: string) => store.delete(key),
	clear: () => store.clear(),
});

function renderPage() {
	return render(
		<MemoryRouter initialEntries={["/canopy"]}>
			<AiWidgetProvider>
				<CanopyPage />
			</AiWidgetProvider>
		</MemoryRouter>,
	);
}

describe("CanopyPage", () => {
	afterEach(cleanup);
	beforeEach(() => {
		localStorage.clear();
		fetchCanopyOverviewMock.mockReset().mockResolvedValue(OVERVIEW);
		fetchLeafCourseMock.mockReset().mockResolvedValue(leaf());
	});

	it("首屏写下一步动作：有本机阅读位置时继续读那一节", async () => {
		localStorage.setItem("onetree:reading:u1:math", "2.2");
		renderPage();
		expect(
			await screen.findByRole("heading", { level: 1, name: /继续读\s*2\.2/ }),
		).toBeDefined();
		expect(
			screen.getByRole("link", { name: /继续读 2\.2/ }).getAttribute("href"),
		).toBe("/leaf/math?section_id=2.2");
		expect(
			screen.getByRole("img", {
				name: "数学基础与复杂度分析：第一章已通过，第二章读到 2.2",
			}),
		).toBeDefined();
		expect(
			screen.getByRole("link", { name: "基于数组的结构 ›" }),
		).toBeDefined();
	});

	it("没有本机阅读位置时只说在学，不说读到哪", async () => {
		renderPage();
		expect(
			await screen.findByRole("heading", { level: 1, name: /读\s*第二章/ }),
		).toBeDefined();
		expect(screen.queryByText(/读到/)).toBeNull();
	});

	it("总览加载失败时给出重试", async () => {
		fetchCanopyOverviewMock
			.mockReset()
			.mockRejectedValue(new Error("网络错误"));
		renderPage();
		expect(
			await screen.findByRole("heading", { level: 1, name: /加载失败/ }),
		).toBeDefined();
		fetchCanopyOverviewMock.mockResolvedValue(OVERVIEW);
		screen.getByRole("button", { name: "重试" }).click();
		expect(
			await screen.findByRole("heading", { level: 1, name: /读\s*第二章/ }),
		).toBeDefined();
	});
});
