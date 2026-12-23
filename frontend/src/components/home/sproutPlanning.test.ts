import { expect, it } from "vitest";
import type { PendingDraft, StudentGrade } from "../../api/studentState";
import {
	noCourse,
	pendingDraft,
	withModelSetup,
	withPlanning,
	yearDone,
} from "./sproutPlanning";

const draft: PendingDraft = {
	sessionId: "s-1",
	status: "draft",
	gradeName: "大一",
	courseTitles: ["中国古代史", "历史文献学"],
};
const grade = (overrides: Partial<StudentGrade>): StudentGrade => ({
	currentGrade: "大一",
	gradeYear: "year_1",
	nextGrade: "大二",
	...overrides,
});

it("有未完成草案时回到那个会话继续", () => {
	expect(pendingDraft(draft).primary).toEqual({
		kind: "resume-draft",
		label: "继续确认课程草案",
		sessionId: "s-1",
	});
	expect(pendingDraft({ ...draft, status: "confirmed" }).primary.label).toBe(
		"继续生成",
	);
});

it("学完一学年可以规划下一学年", () => {
	const stage = yearDone("史学概论", 3, "year_1", grade({}));
	expect(stage.primary).toEqual({
		kind: "next-year",
		label: "规划大二课程",
		grade: "大二",
	});
	expect(stage.secondary?.label).toBe("查看成长记录");
});

it("年级已经改成下一学年时直接开始规划，不再改年级", () => {
	const stage = yearDone(
		"史学概论",
		3,
		"year_1",
		grade({ currentGrade: "大二", gradeYear: "year_2", nextGrade: "大三" }),
	);
	expect(stage.primary).toEqual({
		kind: "start-path",
		label: "规划大二课程",
		message: "帮我生成大二的学习路径，先给我一份课程草案",
	});
});

it("大四学完是终点，只给五年制学生一个大五入口；专科三年级没有", () => {
	const fourth = grade({
		currentGrade: "大四",
		gradeYear: "year_4",
		nextGrade: null,
	});
	const stage = yearDone("毕业论文", 2, "year_4", fourth);
	expect(stage.primary.label).toBe("查看成长记录");
	expect(stage.secondary).toMatchObject({ kind: "next-year", grade: "大五" });

	const college = grade({
		currentGrade: "专科三年级",
		gradeYear: "year_3",
		nextGrade: null,
	});
	expect(yearDone("实训", 2, "year_3", college).secondary?.label).toBe(
		"查看学习路径",
	);
});

it("没配置模型时，要用 AI 的主按钮先去配置，不用 AI 的不变", () => {
	expect(withModelSetup(noCourse()).primary).toEqual({
		kind: "link",
		label: "先配置模型",
		to: "/settings/models?return=%2Fsprout",
	});
	expect(
		withModelSetup(yearDone("史学概论", 3, "year_1", grade({}))).primary.label,
	).toBe("先配置模型");
	const end = yearDone("史学概论", 3, "year_1", null);
	expect(withModelSetup(end)).toEqual(end);
});

it("没配置模型时，五年制的大五入口也先去配置，不直接改年级", () => {
	const stage = withModelSetup(
		yearDone(
			"毕业实习",
			3,
			"year_4",
			grade({ currentGrade: "大四", gradeYear: "year_4", nextGrade: null }),
		),
	);
	expect(stage.primary.label).toBe("查看成长记录");
	expect(stage.secondary).toEqual({
		kind: "link",
		label: "五年制，规划大五课程（先配置模型）",
		to: "/settings/models?return=%2Fsprout",
	});
});

it("对话里正在规划时，主按钮改成看进度；与规划无关的状态不变", () => {
	const stage = withPlanning(pendingDraft(draft), true);
	expect(stage.say).toBe("正在规划课程。");
	expect(stage.primary).toEqual({ kind: "open-ai", label: "查看进度" });
	expect(withPlanning(pendingDraft(draft), false)).toEqual(pendingDraft(draft));
	const studying = { ...noCourse(), kind: "continue" as const };
	expect(withPlanning(studying, true)).toBe(studying);
});
