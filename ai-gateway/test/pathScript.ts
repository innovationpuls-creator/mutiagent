/** 课程草案与学习路径的脚本数据：intake 测试与 SSE 契约录制共用。 */

export const TITLES = ["数据结构入门", "线性结构实践", "树与递归", "查找排序与哈希"];

export function intake(status: "draft" | "risk_pending" | "confirmed", titles = TITLES) {
	return {
		type: "learning_path_intake" as const,
		status,
		grade_year: "year_3",
		grade_name: "大三",
		learning_topic: "数据结构",
		courses: titles.map((title, i) => ({
			title,
			purpose: `覆盖 ${title} 的学习边界`,
			source_textbook_id: "tb-ds",
			source_textbook_title: "数据结构教材",
			source_outline_section_ids: [`tb-ds-s${i + 1}`],
		})),
		recommendation_reasons: ["目标是学习数据结构"],
		user_modification_summary: "",
		risk_warnings: status === "risk_pending" ? ["替换/删除已开始学习的课程《操作系统》"] : [],
		requires_second_confirmation: status === "risk_pending",
	};
}

export const delegate = { tool: "delegate_learning_path_intake", args: { reason: "课程草案" } } as const;

function spec(theme: string) {
	return {
		theme,
		semester_scope: "上学期",
		duration: "6 周",
		pace_reason: "按周推进",
		goal: `完成 ${theme}`,
		stage_titles: ["入门", "实践", "复盘"],
		key_points: ["要点一", "要点二", "要点三"],
		difficult_points: ["难点"],
		acceptance_criteria: ["能独立完成练习"],
		difficulty_level: "基础",
	};
}

export const plan = (themes = TITLES) => ({
	goal_type: "项目实践",
	grade_goal: "完成数据结构主线",
	desired_outcome: "完成综合项目",
	four_year_outcome: "形成作品集",
	current_focus: "先打牢基础",
	next_action: "先完成第一门课的需求拆解",
	course_specs: themes.map(spec),
});
