/**
 * The two groups. B is the flow of `main` at 64b4771, its tools and prompt sentence copied
 * from that commit; do not follow product changes. E is the product in this tree, imported.
 */
import { readFileSync } from "node:fs";
import type { AgentTool } from "@earendil-works/pi-agent-core";
import { arr, int, obj, opt, str } from "@earendil-works/pi-schema";
import type { TextbookOutline } from "../../src/backendClient.js";
import { MAX_AGENT_TURNS } from "../../src/chat/agentRunner.js";
import { NAVIGATION_RULE, navigationTools, toolText } from "../../src/chat/textbookNavigation.js";
import type { Library, SectionRef } from "./library.js";

const RESULT_LIMIT = 10;
/** Same allowance as MAX_INTAKE_CORRECTIONS. */
const MAX_CORRECTIONS = 2;
const LIST_PAGE = 50;

/** State of one run. */
export interface Session {
	/** Every section shown to the model; only these may be submitted. */
	outlines: Map<string, TextbookOutline>;
	submitted?: SectionRef[];
	rejected: number;
	/** The library failed or search fell back to full text: the run is not scored. */
	broken?: string;
}

export interface Group {
	id: "B" | "E";
	/** Step 1 of the prompt up to the common "call submit_sections" clause. */
	howToFind: string;
	maxTurns: number;
	/** Tools besides `submit_sections`. */
	tools(library: Library, session: Session): AgentTool<any>[];
}

export const keyOf = (section: SectionRef): string => `${section.textbook_id}/${section.section_id}`;

/** The intake agent's turn limit is not exported; read it rather than copy it. */
function intakeTurnLimit(): number {
	const source = readFileSync(new URL("../../src/chat/intakeAgent.ts", import.meta.url), "utf8");
	const found = /^const MAX_INTAKE_TURNS = (\d+);/m.exec(source);
	if (!found) throw new Error("MAX_INTAKE_TURNS not found in intakeAgent.ts");
	return Number(found[1]);
}

const groupB: Group = {
	id: "B",
	howToFind:
		"先用 list_textbooks 看知识库里有哪些已发布教材，自己判断哪些相关（教材可能是英文标题，别靠字面匹配），再用 get_textbook_outline 查看相关教材的小节目录，",
	maxTurns: MAX_AGENT_TURNS,
	tools: (library, session) => [
		{
			name: "list_textbooks",
			label: "查看已发布教材",
			description:
				"分页列出知识库里的已发布教材（id、标题、标签、简介、小节数）。由你判断哪些与学习方向相关；query 只是可选的关键词过滤（教材可能是英文标题，过滤没命中不代表没有，可不带 query 翻页浏览）。",
			parameters: obj({ query: opt(str()), offset: opt(int()) }),
			async execute(_id, params: any) {
				const offset = Math.max(0, Math.trunc(params?.offset ?? 0));
				const page = await library.backend.listPublishedTextbooks({ query: String(params?.query ?? ""), offset, limit: LIST_PAGE });
				if (page.total === 0) return toolText(params?.query ? `没有教材命中「${params.query}」（可不带 query 浏览全部）。` : "知识库里还没有任何已发布教材。");
				const lines = page.textbooks.map((t) =>
					[
						`${t.textbook_id}｜${t.title}（${t.section_count} 个小节）`,
						t.tags.length > 0 ? `标签：${t.tags.join("、")}` : "",
						t.description ? `简介：${t.description}` : "",
					]
						.filter(Boolean)
						.join("｜"),
				);
				const end = offset + page.textbooks.length;
				const more = end < page.total ? `\n（共 ${page.total} 本，已显示 ${offset + 1}-${end}；用 offset=${end} 继续翻页）` : `\n（共 ${page.total} 本，已全部显示）`;
				return toolText(lines.join("\n") + more);
			},
		},
		{
			name: "get_textbook_outline",
			label: "查看教材目录",
			description: "查看一本已发布教材的小节 ID 与标题（大书分页，用 offset 继续）；草案里引用的小节 ID 必须来自你看过的目录。",
			parameters: obj({ textbook_id: str(), offset: opt(int()) }),
			async execute(_id, params: any) {
				const textbookId = String(params?.textbook_id ?? "").trim();
				if (!textbookId) return toolText("缺少 textbook_id。", { isError: true });
				const offset = Math.max(0, Math.trunc(params?.offset ?? 0));
				const page = await library.outline(textbookId, offset);
				if (!page) return toolText(`教材 ${textbookId} 不存在或未发布，请先用 list_textbooks 查看可用教材。`, { isError: true });
				const known = new Map((session.outlines.get(page.textbook_id)?.sections ?? []).map((section) => [section.section_id, section]));
				for (const section of page.sections) known.set(section.section_id, section);
				session.outlines.set(page.textbook_id, { ...page, sections: [...known.values()] });
				const total = page.total ?? page.sections.length;
				const end = offset + page.sections.length;
				const tail = end < total ? `\n（共 ${total} 个小节，已显示 ${offset + 1}-${end}；用 offset=${end} 继续）` : "";
				const sections = page.sections.map((section) => `- ${section.section_id}｜${section.title}`).join("\n");
				return toolText(`教材 ${page.textbook_id}｜${page.title}\n${sections}${tail}`);
			},
		},
	],
};

const groupE: Group = {
	id: "E",
	howToFind: `${NAVIGATION_RULE}。`,
	maxTurns: intakeTurnLimit(),
	tools: (library, session) => {
		const { listTextbooks, openTextbook, openChapter, readSection, searchSections } = navigationTools({
			backend: library.backend,
			outlines: session.outlines,
			emitProgress: () => {},
		});
		return [listTextbooks, openTextbook, openChapter, readSection, searchSections];
	},
};

export const GROUPS: readonly Group[] = [groupB, groupE];

export function systemPrompt(group: Group): string {
	return [
		"你是 OneTree 的教材检索助手。学生会说出想学的内容或遇到的问题，你要从知识库已发布教材里找出能回答它的小节。",
		`1. ${group.howToFind}最后调用 submit_sections 提交。`,
		`2. 按相关程度从高到低提交，最多 ${RESULT_LIMIT} 个；ID 逐字复制你看过的目录，不允许编造，也不要硬凑不相关的小节。`,
		"3. 教材里都没有讲到时，提交空列表。",
		"4. 工具返回错误时，按错误信息修正后再调用。",
	].join("\n");
}

export function submitTool(session: Session): AgentTool<any> {
	const seen = ({ textbook_id, section_id }: SectionRef): boolean =>
		session.outlines.get(textbook_id)?.sections.some((section) => section.section_id === section_id) ?? false;
	return {
		name: "submit_sections",
		label: "提交小节",
		description: "提交按相关程度排序的小节；没有合适的小节就提交空列表。",
		parameters: obj({ sections: arr(obj({ textbook_id: str(), section_id: str() })) }),
		async execute(_id, params: any) {
			const unique = new Map<string, SectionRef>();
			for (const { textbook_id, section_id } of params.sections as SectionRef[]) {
				const section = { textbook_id, section_id };
				unique.set(keyOf(section), section);
			}
			const unseen = [...unique.values()].filter((section) => !seen(section));
			if (unseen.length > 0 && session.rejected < MAX_CORRECTIONS) {
				session.rejected += 1;
				const ids = unseen.map((section) => section.section_id).join("、");
				return toolText(`这些小节不在你看过的目录里，请修正后重新提交：${ids}`, { isError: true });
			}
			session.submitted = [...unique.values()].filter(seen).slice(0, RESULT_LIMIT);
			return toolText("已提交。", { terminate: true });
		},
	};
}
