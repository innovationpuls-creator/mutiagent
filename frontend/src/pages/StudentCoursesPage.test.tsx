import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BranchCourseNode, BranchOverview } from "../types/branch";
import { StudentCoursesPage } from "./StudentCoursesPage";

const fetchBranchOverview = vi.fn();
const fetchLeafCourse = vi.fn();
const getMatchedProgram = vi.fn();
const openWithMessage = vi.fn();
const openWithDraft = vi.fn();
vi.mock("../api/branch", () => ({
	fetchBranchOverview: (...args: unknown[]) => fetchBranchOverview(...args),
}));
vi.mock("../api/leaf", () => ({
	fetchLeafCourse: (...args: unknown[]) => fetchLeafCourse(...args),
}));
vi.mock("../api/adminProgram", () => ({
	adminProgramApi: { getMatchedProgram: () => getMatchedProgram() },
}));
vi.mock("../contexts/AuthContext", () => ({
	useAuth: () => ({ token: "token", user: { uid: "u", role: "student" } }),
}));
vi.mock("../contexts/AiWidgetContext", () => ({
	useAiWidget: () => ({
		widgetState: "HIDDEN",
		setWidgetState: vi.fn(),
		openSession: vi.fn(),
		openWithMessage,
		openWithDraft,
	}),
}));
vi.mock("../contexts/ModelConfigContext", () => ({
	useModelConfig: () => ({ needsSetup: false }),
}));
vi.mock("../api/profile", () => ({
	fetchProfileDashboard: async () => ({ hasCompleteProfile: true }),
}));
vi.mock("../api/studentState", () => ({
	fetchPendingDraft: async () => null,
}));

function course(
	id: string,
	status: BranchCourseNode["status"],
): BranchCourseNode {
	return {
		course_node_id: id,
		course_or_chapter_theme: `课程 ${id}`,
		course_goal: `目标 ${id}`,
		status,
		has_outline: true,
	};
}

function overview(courses: BranchCourseNode[]): BranchOverview {
	return {
		updatedAt: null,
		years: {
			year_1: {
				grade_id: "year_1",
				grade_name: "大一",
				has_courses: true,
				has_outline_content: true,
				is_clickable: true,
				current_course_id: null,
				courses,
			},
		},
	};
}

function renderPage(mode: "learn" | "quiz", path = "/") {
	return render(
		<MemoryRouter initialEntries={[path]}>
			<StudentCoursesPage mode={mode} />
		</MemoryRouter>,
	);
}

beforeEach(() => {
	fetchBranchOverview.mockReset();
	fetchLeafCourse.mockReset();
	getMatchedProgram.mockReset();
	getMatchedProgram.mockResolvedValue(null);
	openWithMessage.mockReset();
	openWithDraft.mockReset();
	fetchLeafCourse.mockImplementation(async (_token: string, id: string) => ({
		access_state: "open",
		course: { course_or_chapter_theme: `课程 ${id}` },
		sections: [{ section_id: "1", title: `${id} 第一章` }],
		chapter_progress: [{ chapter_id: "1", state: "available" }],
		locked_reason: null,
	}));
});
afterEach(cleanup);

describe("student course pages", () => {
	it("测验页进来就选中当前在学的课程，右栏直接列出它的章节", async () => {
		fetchBranchOverview.mockResolvedValue(
			overview([
				course("a", "completed"),
				course("b", "current"),
				course("c", "locked"),
			]),
		);
		renderPage("quiz");
		const panel = await screen.findByRole("region", { name: "章节进度" });
		await waitFor(() => expect(panel.textContent).toContain("b 第一章"));
		expect(fetchLeafCourse).toHaveBeenCalledTimes(1);
		const pressed = screen
			.getAllByRole("button", { name: "查看章节" })
			.map((button) => button.getAttribute("aria-pressed"));
		expect(pressed).toEqual(["false", "true"]);
	});

	it("地址里指定了可学的课程时选中它；指定的是锁定课程则仍选当前课程", async () => {
		const courses = [
			course("a", "completed"),
			course("b", "current"),
			course("c", "locked"),
		];
		fetchBranchOverview.mockResolvedValue(overview(courses));
		renderPage("quiz", "/forest?course=a");
		const panel = await screen.findByRole("region", { name: "章节进度" });
		await waitFor(() => expect(panel.textContent).toContain("a 第一章"));
		cleanup();

		fetchLeafCourse.mockClear();
		renderPage("quiz", "/forest?course=c");
		const fallback = await screen.findByRole("region", { name: "章节进度" });
		await waitFor(() => expect(fallback.textContent).toContain("b 第一章"));
		expect(fetchLeafCourse).not.toHaveBeenCalledWith(expect.anything(), "c");
	});

	it("课程都完成时选中第一门可学的课程", async () => {
		fetchBranchOverview.mockResolvedValue(
			overview([course("a", "completed"), course("b", "completed")]),
		);
		renderPage("quiz");
		await waitFor(() =>
			expect(fetchLeafCourse).toHaveBeenCalledWith("token", "a"),
		);
	});

	it("窄屏下换课程时把章节区滚回视口；宽屏不滚动", async () => {
		const scrollIntoView = vi.fn();
		Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
			configurable: true,
			value: scrollIntoView,
		});
		let narrow = true;
		vi.stubGlobal("matchMedia", (query: string) => ({
			matches: query.includes("max-width") ? narrow : false,
		}));
		fetchBranchOverview.mockResolvedValue(
			overview([course("a", "completed"), course("b", "current")]),
		);
		renderPage("quiz");
		const [first] = await screen.findAllByRole("button", { name: "查看章节" });
		fireEvent.click(first);
		expect(scrollIntoView).toHaveBeenCalledWith(
			expect.objectContaining({ block: "start" }),
		);
		narrow = false;
		scrollIntoView.mockClear();
		fireEvent.click(screen.getAllByRole("button", { name: "查看章节" })[1]);
		expect(scrollIntoView).not.toHaveBeenCalled();
		vi.unstubAllGlobals();
	});

	it("学习页只有课程列表，不请求章节，也不留右栏", async () => {
		fetchBranchOverview.mockResolvedValue(
			overview([course("a", "current"), course("b", "locked")]),
		);
		const { container } = renderPage("learn");
		// 正在学的课程会同时出现在顶部课程卡和年级列表里
		await screen.findByRole("heading", { level: 3, name: "课程 a" });
		expect(
			container
				.querySelector(".student-course-layout")
				?.getAttribute("data-mode"),
		).toBe("learn");
		expect(screen.queryByRole("region", { name: "章节进度" })).toBeNull();
		expect(fetchLeafCourse).not.toHaveBeenCalled();
	});

	it("学习页按年级分组：正在学的课程单独放在最上面，锁定课程收起并写明前置课程", async () => {
		const locked = { ...course("c", "locked"), prerequisite_ids: ["b"] };
		fetchBranchOverview.mockResolvedValue(
			overview([course("a", "completed"), course("b", "current"), locked]),
		);
		renderPage("learn");

		const spotlight = await screen.findByRole("region", {
			name: "正在学习的课程",
		});
		expect(spotlight.textContent).toContain("课程 b");
		expect(
			screen.getByRole("link", { name: /继续学习/ }).getAttribute("href"),
		).toBe("/leaf/b");
		const grade = screen.getByRole("region", { name: "大一" });
		expect(grade.textContent).toContain("路径已学完 1 / 3 门");
		expect(screen.getByText("还有 1 门课程尚未解锁")).toBeTruthy();
		expect(screen.getByText("学完「课程 b」后解锁")).toBeTruthy();
	});

	it("班级培养方案的课程单列一组、单独计数，路径进度和首页一致", async () => {
		const program = { ...course("p", "current"), is_custom: true };
		fetchBranchOverview.mockResolvedValue(
			overview([course("a", "completed"), course("b", "current"), program]),
		);
		renderPage("learn");

		const grade = await screen.findByRole("region", { name: "大一" });
		expect(grade.textContent).toContain(
			"路径已学完 1 / 2 门培养方案已学完 0 / 1 门",
		);
		// 数字会从 0 数上去：读屏读的（.sr-only）一开始就是最终值
		const summary = [
			...document.querySelectorAll(".catalog-summary .stat-figure"),
		].map(
			(item) =>
				`${item.querySelector("dt")?.textContent}${item.querySelector(".sr-only")?.textContent} ${item.querySelector("small")?.textContent}`,
		);
		expect(summary).toEqual([
			"路径课程已学完1 / 2 门",
			"培养方案已学完0 / 1 门",
		]);
		const programList = within(grade).getByRole("list", {
			name: "大一班级培养方案课程",
		});
		expect(within(programList).getByText("课程 p")).toBeTruthy();
		const pathList = within(grade).getByRole("list", {
			name: "大一为你规划的课程",
		});
		expect(within(pathList).queryByText("课程 p")).toBeNull();
	});

	it("还没有课程时可以直接生成学习路径", async () => {
		fetchBranchOverview.mockResolvedValue(overview([]));
		renderPage("learn");
		fireEvent.click(
			await screen.findByRole("button", { name: "生成学习路径" }),
		);
		expect(openWithMessage).toHaveBeenCalledWith(
			"帮我生成学习路径，先给我一份课程草案",
		);
	});

	it("培养方案加载失败时照常显示学习路径，并能重新加载", async () => {
		fetchBranchOverview.mockResolvedValue(overview([course("b", "current")]));
		getMatchedProgram.mockRejectedValueOnce(new Error("boom"));
		renderPage("learn");
		expect(await screen.findByText(/班级培养方案没有加载出来/)).toBeTruthy();
		expect(screen.getAllByText("课程 b").length).toBeGreaterThan(0);
		fireEvent.click(screen.getByRole("button", { name: "重新加载" }));
		await waitFor(() =>
			expect(screen.queryByText(/班级培养方案没有加载出来/)).toBeNull(),
		);
		expect(getMatchedProgram).toHaveBeenCalledTimes(2);
	});

	it("只在培养方案里的课不当作可以学习的课，给出加入路径的入口", async () => {
		fetchBranchOverview.mockResolvedValue(overview([course("b", "current")]));
		getMatchedProgram.mockResolvedValue({
			courses: [
				{
					...course("p", "locked"),
					time_arrangement: { semester_scope: "1", duration: "" },
				},
			],
		});
		renderPage("learn");
		fireEvent.click(
			await screen.findByRole("button", { name: "加入学习路径" }),
		);
		expect(openWithDraft).toHaveBeenCalledWith(
			"把班级培养方案里的《课程 p》排进我的学习路径",
		);
		expect(document.querySelector('a[href="/leaf/p"]')).toBeNull();
	});
});
