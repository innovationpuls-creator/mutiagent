import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { UserProfile } from "../../types/profile";
import { ProfileDetailOverlay } from "./ProfileDetailOverlay";

afterEach(cleanup);

const profile: UserProfile = {
	currentGrade: "大一",
	major: "软件工程",
	learningStage: "入门阶段",
	hasClearGoal: "有明确目标",
	learningMethodPreference: "先看例子再练习",
	learningPacePreference: "稳步推进",
	contentPreference: ["例子讲解", "练习题"],
	needGuidance: "需要",
	knowledgeFoundation: "C 语言基础一般",
	strengths: "",
	weaknesses: "",
	experience: "未提供",
	shortTermGoal: "学好高数",
	longTermGoal: "做后端",
	weeklyAvailableTime: "每晚 1.5 小时",
	constraints: "",
};

describe("ProfileDetailOverlay", () => {
	it('三组画像都列出来，没聊到的字段写"还没聊到"而不是替学生编结论', () => {
		render(<ProfileDetailOverlay isOpen onClose={vi.fn()} profile={profile} />);
		expect(screen.getByText("软件工程 · 大一 · 入门阶段")).toBeTruthy();
		const status = screen.getByRole("region", { name: "你的现状" });
		expect(within(status).getAllByText("还没聊到")).toHaveLength(3);
		expect(screen.queryByText("一帆风顺，暂无阻碍")).toBeNull();
		expect(screen.queryByText("暂无限制，自由探索")).toBeNull();
		const pace = screen.getByRole("region", { name: "你的节奏" });
		expect(within(pace).getByText("例子讲解、练习题")).toBeTruthy();
	});
});
