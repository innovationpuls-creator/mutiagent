import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import type { CourseNode, TodayLearning } from "../../types/profile";
import { YearPathStrip } from "./YearPathStrip";

afterEach(cleanup);

function node(id: string): CourseNode {
	return {
		course_node_id: id,
		grade_id: "year_1",
		course_or_chapter_theme: `课程 ${id}`,
		time_arrangement: {
			semester_scope: "上学期",
			duration: "4 周",
			pace_reason: "",
		},
		course_goal: "",
		prerequisite_node_ids: [],
		chapter_nodes: [],
		core_knowledge_points: [],
		key_points: [],
		difficult_points: [],
		learning_sequence: [],
		knowledge_relations: [],
		downstream_resource_direction_ids: [],
		acceptance_criteria: [],
	};
}

function today(
	currentId: string | null,
	progress: "in_progress" | "completed" = "in_progress",
): TodayLearning {
	return {
		title: "",
		description: "",
		source: "",
		currentLearningCourse: currentId
			? {
					grade_id: "year_1",
					course_node_id: currentId,
					course_or_chapter_theme: `课程 ${currentId}`,
					course_goal: "",
					time_arrangement: {
						semester_scope: "上学期",
						duration: "4 周",
						pace_reason: "",
					},
					current_focus: "",
					progress_state: progress,
					next_action: "",
				}
			: null,
		currentCourseDetail: null,
		currentCourseOutline: null,
		gradeCourses: [node("a"), node("b"), node("c")],
		followingCourses: [],
	};
}

function renderStrip(data: TodayLearning) {
	return render(
		<MemoryRouter>
			<YearPathStrip data={data} />
		</MemoryRouter>,
	);
}

describe("YearPathStrip", () => {
	it("当前课程之前的算已学完，只有当前课程可点进学习", () => {
		renderStrip(today("b"));
		const region = screen.getByRole("region", { name: "这一学年的路径" });
		expect(region.textContent).toContain("已学完 1 / 3 门，正在学第 2 门");
		const steps = within(region).getAllByRole("listitem");
		expect(steps.map((step) => step.dataset.step)).toEqual([
			"done",
			"current",
			"next",
		]);
		const links = within(
			region.querySelector("ol") as HTMLElement,
		).getAllByRole("link");
		expect(links).toHaveLength(1);
		expect(links[0].getAttribute("href")).toBe("/leaf/b");
		expect(steps[1].getAttribute("aria-current")).toBe("step");
		expect(
			within(region)
				.getByRole("link", { name: /查看完整路径/ })
				.getAttribute("href"),
		).toBe("/branch");
	});

	it("当前课程已完成时计入已学完", () => {
		renderStrip(today("c", "completed"));
		expect(screen.getByText("已学完 3 / 3 门")).toBeTruthy();
	});

	it("还没有学习路径时不渲染", () => {
		const { container } = renderStrip(today(null));
		expect(container.innerHTML).toBe("");
	});
});
