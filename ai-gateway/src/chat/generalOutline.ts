import { arr, obj, str } from "@earendil-works/pi-schema";
import type { OutlineSourceCourse } from "../backendClient.js";

/** 无教材课要自己排章节，比只起名字更容易出结构错误，多给一次修正机会。 */
export const MAX_GENERAL_CORRECTIONS = 2;

export const GENERAL_OUTLINE_SCHEMA = obj({
	personalization_summary: str(),
	sections: arr(
		obj({
			section_id: str(),
			parent_section_id: str(),
			title: str(),
			description: str(),
			key_knowledge_points: arr(str()),
		}),
	),
});

export function buildGeneralOutlinePrompt(course: OutlineSourceCourse, userText: string): string {
	return [
		"你是 OneTree 的「课程大纲智能体」。这门课没有合适的已发布教材，章和小节由你按课程目标编写。",
		"规则：",
		"1. 调用 submit_outline_naming 提交全部章和小节。章的 section_id 用 1、2、3，parent_section_id 填空字符串；小节用 1.1、1.2，parent_section_id 填所属章的编号。编号必须从 1 开始连续，只有章和小节两级。",
		"2. 共 3-10 章，每章 1-8 个小节，每章至少一个小节。章参考课程信息里 stage_plan 的阶段顺序，可以拆分或调整；小节大小以一次能学完、能练习为准。",
		"3. 内容以本科阶段通行、公认的知识结构为准，先基础后应用，覆盖课程目标，不要写有争议或拿不准的细节。",
		"4. 不得出现具体教材名、页码或“依据教材”一类说法，也不要假装引用了资料。",
		"5. title 和 description 用自然的简体中文；key_knowledge_points 每节 2-5 个，可以在中文后用括号注明外文术语，例如「现在完成时（Present Perfect）」。",
		"6. personalization_summary 用一两句话说明这份大纲如何贴合该学生的课程目标与节奏。",
		"7. 工具返回错误时按错误信息修正后，重新提交完整的章节列表；不要输出长文。",
		`课程：${JSON.stringify(course.naming_context)}`,
		`学生最新输入：${userText}`,
	].join("\n");
}
