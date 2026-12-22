import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useAiWidget } from "../../contexts/AiWidgetContext";
import {
	renderWithModels,
	seedAuth,
	stubFetch,
} from "../../test/modelConfigHarness";
import { SproutStage } from "./SproutStage";
import type { SproutStage as Stage } from "./sproutStageModel";

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

const stage: Stage = {
	kind: "year-done",
	tone: "gold",
	mascot: "bloom",
	courseId: null,
	eyebrow: { lead: "已完成", course: "史学概论", tail: null },
	say: "本学年课程已完成。",
	lead: "",
	primary: { kind: "next-year", label: "规划大二课程", grade: "大二" },
	secondary: null,
	path: null,
} as Stage;

function Probe() {
	const { pendingMessage, widgetState } = useAiWidget();
	return (
		<output>
			{widgetState}:{JSON.stringify(pendingMessage)}
		</output>
	);
}

function renderStage() {
	seedAuth();
	renderWithModels(
		<>
			<SproutStage stage={stage} onOutline={() => {}} />
			<Probe />
		</>,
		"/sprout",
	);
}

it("规划下一学年：先更新年级，再打开对话请 AI 出草案", async () => {
	const { calls } = stubFetch({
		"PUT /api/profile/grade": {
			current_grade: "大二",
			grade_year: "year_2",
			next_grade: "大三",
		},
	});
	renderStage();
	fireEvent.click(screen.getByRole("button", { name: "规划大二课程" }));
	await waitFor(() =>
		expect(screen.getByRole("status").textContent).toContain(
			"帮我生成大二的学习路径",
		),
	);
	const put = calls.find((call) => call.method === "PUT");
	expect(put?.body).toEqual({ current_grade: "大二" });
});

it("年级更新失败时留在原处并说明原因，不打开对话", async () => {
	stubFetch({
		"PUT /api/profile/grade": {
			status: 409,
			json: { detail: "请先完成学习画像" },
		},
	});
	renderStage();
	fireEvent.click(screen.getByRole("button", { name: "规划大二课程" }));
	expect((await screen.findByRole("alert")).textContent).toBe(
		"请先完成学习画像",
	);
	expect(screen.getByRole("status").textContent).not.toContain("EXPANDED");
});
