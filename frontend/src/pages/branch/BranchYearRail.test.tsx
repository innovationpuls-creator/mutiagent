import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BranchCourseNode } from "../../types/branch";
import { PathSession } from "./PathSession";

afterEach(cleanup);

const course = (
	index: number,
	status: BranchCourseNode["status"],
	extra: Partial<BranchCourseNode> = {},
): BranchCourseNode => ({
	course_node_id: `c${index}`,
	course_or_chapter_theme: `课程${index}`,
	course_goal: "",
	status,
	has_outline: true,
	...extra,
});

const COURSES = [
	course(1, "completed"),
	course(2, "current"),
	course(3, "locked"),
	course(4, "locked"),
	course(5, "locked"),
	course(6, "current", { is_custom: true }),
];

function stageNames() {
	const stage = document.querySelector<HTMLElement>(".branch-stage");
	if (!stage) throw new Error("no stage");
	return COURSES.map((item) => item.course_or_chapter_theme).filter(
		(name) => within(stage).queryByText(name) !== null,
	);
}

describe("BranchYearRail", () => {
	it("lists the whole year and moves the stage to the course picked on the rail", () => {
		render(
			<PathSession
				gradeName="大一"
				courses={COURSES}
				currentCourseId="c2"
				onOpenCourse={vi.fn()}
			/>,
		);
		// 舞台只放聚焦课程和前后各一门。
		expect(stageNames()).toEqual(["课程1", "课程2", "课程3"]);

		const rail = screen.getByRole("navigation", { name: "这一学年的全部课程" });
		const path = within(rail).getByRole("list", { name: "为你规划的路径" });
		expect(within(path).getAllByRole("button")).toHaveLength(5);
		// 培养方案课程不参与顺序解锁，单列一组；页头分开计数，和首页的"已学完 x / 5 门"对得上。
		const program = within(rail).getByRole("list", {
			name: "班级培养方案课程",
		});
		expect(within(program).getByRole("button", { name: "课程6" })).toBeTruthy();
		expect(
			screen.getByText(
				"这一学年为你规划了 5 门课程，按顺序解锁；另有 1 门班级培养方案课程。",
			),
		).toBeTruthy();

		fireEvent.click(within(path).getByRole("button", { name: "课程5" }));
		expect(stageNames()).toEqual(["课程4", "课程5", "课程6"]);
		expect(
			within(path)
				.getByRole("button", { name: "课程5" })
				.getAttribute("aria-current"),
		).toBe("true");
		// 未开放的课程只是被聚焦，给出提示，不会进入学习。
		expect(screen.getByRole("status").textContent).toContain("课程5");
	});
});
