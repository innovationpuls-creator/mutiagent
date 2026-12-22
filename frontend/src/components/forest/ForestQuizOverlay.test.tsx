import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { motionBudget } from "../../lib/motion/budget";
import { resetStageForTest, takeTurn } from "../../lib/motion/stage";
import type {
	ForestAttempt,
	ForestQuizSession,
	ForestSubmitStreamDonePayload,
} from "../../types/forest";
import { ForestQuizOverlay } from "./ForestQuizOverlay";

const navigate = vi.fn();
vi.mock("react-router-dom", async () => ({
	...(await vi.importActual<typeof import("react-router-dom")>(
		"react-router-dom",
	)),
	useNavigate: () => navigate,
}));

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
	vi.restoreAllMocks();
});

const session: ForestQuizSession = {
	course: {
		course_node_id: "course",
		course_or_chapter_theme: "数学",
		grade_id: "year_1",
		status: "current",
		course_goal: "",
		has_outline: true,
	},
	chapter: {
		section_id: "1",
		parent_section_id: null,
		title: "第一章",
		depth: 0,
		order_index: 0,
		description: "",
		key_knowledge_points: [],
		source_textbook_id: "",
		source_textbook_title: "",
		source_section_ids: [],
		source_section_titles: [],
		source_content_chars: 0,
	},
	quiz: null,
	latest_attempt: null,
	progress: {
		course_node_id: "course",
		chapter_id: "1",
		state: "available",
		best_score: 0,
		latest_attempt_id: null,
		passed_at: null,
		updated_at: "",
	},
	passing_score: 70,
	next_unlocked_chapter_id: null,
	next_course_id: null,
	next_chapter: null,
	weaknesses: [],
};
const attempt: ForestAttempt = {
	attempt_id: "attempt",
	quiz_id: "quiz",
	answers: {},
	created_at: "2026-06-09T00:00:00Z",
	score: 85,
	passed: true,
	grading_result: {
		summary: "批改结果",
		question_results: [
			{ question_id: "q2", max_score: 40, score: 25, feedback: "缺少边界检查" },
			{ question_id: "q1", max_score: 60, score: 60 },
		],
	},
};
const result: ForestSubmitStreamDonePayload = {
	attempt,
	weaknesses: [
		{
			knowledge_point_id: "point",
			knowledge_point_name: "递归",
			severity: 2,
			section_id: "1.2",
			section_title: "递归",
		},
	],
	canopy_overview: {
		courses: [],
		active_rate: 0,
		completed_count: 0,
		avg_score: 0,
		quiz_attempts: 0,
		growth_stage: 1,
		milestones: [],
	},
	passing_score: 70,
	next_unlocked_chapter_id: "2",
	next_course_id: null,
	next_chapter: { section_id: "2", title: "第二章", section_count: 3 },
};

function overlay(
	overrides: Partial<Parameters<typeof ForestQuizOverlay>[0]> = {},
) {
	return (
		<MemoryRouter>
			<ForestQuizOverlay
				isOpen
				onClose={vi.fn()}
				onRegenerate={vi.fn()}
				origin="forest-submit"
				session={session}
				result={result}
				questionIds={["q1", "q2"]}
				{...overrides}
			/>
		</MemoryRouter>
	);
}

describe("ForestQuizOverlay", () => {
	it("displays the status, next step and question results in quiz order", () => {
		render(overlay());
		expect(screen.getByText("85")).toBeTruthy();
		expect(screen.getByText("/ 100 · 已通过")).toBeTruthy();
		expect(screen.getByText("开始第二章")).toBeTruthy();
		expect(screen.getByText("本章最高 85 分", { exact: false })).toBeTruthy();
		expect(
			screen.getAllByRole("listitem").map((row) => row.textContent),
		).toEqual(["第 1 题60 / 60", expect.stringContaining("第 2 题25 / 40")]);
		expect(screen.getAllByText("查看失分原因")).toHaveLength(1);
	});

	it("sends a first failed attempt to the weakest section", () => {
		render(
			overlay({
				result: {
					...result,
					attempt: { ...attempt, passed: false, score: 55 },
				},
			}),
		);
		expect(screen.getByText("/ 100 · 未通过")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "去复习" }));
		expect(navigate).toHaveBeenCalledWith("/leaf/course?section_id=1.2");
	});

	it("preserves chapter progression when a retake fails", () => {
		render(
			overlay({
				result: {
					...result,
					attempt: { ...attempt, passed: false, score: 55 },
				},
				session: {
					...session,
					progress: { ...session.progress, state: "passed", best_score: 90 },
				},
			}),
		);
		expect(screen.getByText("本章最高 90 分", { exact: false })).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "开始下一章" }));
		expect(navigate).toHaveBeenCalledWith("/leaf/course?section_id=2");
	});

	it("offers another quiz and returns focus to the submission control when closed", async () => {
		const origin = document.createElement("button");
		origin.dataset.motionOrigin = "forest-submit";
		document.body.append(origin);
		const onClose = vi.fn();
		const onRegenerate = vi.fn();
		const { rerender } = render(overlay({ onClose, onRegenerate }));
		fireEvent.click(screen.getByRole("button", { name: "换一套题重测" }));
		expect(onRegenerate).toHaveBeenCalledOnce();
		fireEvent.click(screen.getByRole("button", { name: "关闭" }));
		expect(onClose).toHaveBeenCalledOnce();
		rerender(overlay({ isOpen: false }));
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(document.activeElement).toBe(origin);
		origin.remove();
	});

	it("leaves native Tab navigation to both grading summaries before wrapping", () => {
		vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue(
			Object.assign([new DOMRect(0, 0, 10, 10)], {
				item: (index: number) =>
					index === 0 ? new DOMRect(0, 0, 10, 10) : null,
			}),
		);
		render(
			overlay({
				result: {
					...result,
					attempt: {
						...attempt,
						grading_result: {
							...attempt.grading_result,
							summary: "[复习资料](/leaf/course)",
						},
					},
				},
			}),
		);
		const dialog = within(screen.getByRole("dialog"));
		const close = dialog.getByRole("button", { name: "关闭" });
		const retake = dialog.getByRole("button", { name: "换一套题重测" });
		const loss = dialog.getByText("查看失分原因");
		const full = dialog.getByText("查看完整批改");

		retake.focus();
		expect(fireEvent.keyDown(retake, { key: "Tab" })).toBe(true);
		loss.focus();
		expect(document.activeElement).toBe(loss);
		expect(fireEvent.keyDown(loss, { key: "Tab" })).toBe(true);
		expect(fireEvent.keyDown(loss, { key: "Tab", shiftKey: true })).toBe(true);

		full.focus();
		expect(document.activeElement).toBe(full);
		expect(fireEvent.keyDown(full, { key: "Tab" })).toBe(false);
		expect(document.activeElement).toBe(close);
		expect(fireEvent.keyDown(close, { key: "Tab", shiftKey: true })).toBe(
			false,
		);
		expect(document.activeElement).toBe(full);

		full.parentElement?.setAttribute("open", "");
		const material = dialog.getByRole("link", { name: "复习资料" });
		expect(fireEvent.keyDown(full, { key: "Tab" })).toBe(true);
		material.focus();
		expect(fireEvent.keyDown(material, { key: "Tab" })).toBe(false);
		expect(document.activeElement).toBe(close);
	});

	it("uses the chapter-completion transition when a passed result opens Canopy", () => {
		resetStageForTest();
		motionBudget.reset();
		render(overlay());
		fireEvent.click(screen.getByRole("button", { name: "查看成森进度" }));
		expect(takeTurn()).toBe("chapter-complete");
		expect(navigate).toHaveBeenCalledWith("/canopy");
	});
});
