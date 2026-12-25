import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
	type SectionExcerpt,
	type SectionSearchResult,
	type TextbookChapterPage,
	type TextbookChapters,
	type TextbookOutline,
	createBackendClient,
} from "../src/backendClient.js";
import { validateDraftCourses, catalogOf } from "../src/chat/intakeContract.js";
import { NAVIGATION_RULE, navigationTools } from "../src/chat/textbookNavigation.js";
import { BackendBusinessError, internalServiceUnavailable } from "../src/errors.js";
import { createLogger } from "../src/observability.js";

const HIT = {
	textbook_id: "tb",
	textbook_title: "Trees",
	chapter: 2,
	chapter_label: "第 2 章",
	section_id: "s9",
	section_title: "2.4 Heaps",
	snippet: "A heap is",
	score: 0.8,
};

function setup(found: Partial<SectionSearchResult> = {}) {
	const outlines = new Map<string, TextbookOutline>();
	const tools = navigationTools({
		backend: {
			async listPublishedTextbooks() {
				return { textbooks: [], total: 0, offset: 0 };
			},
			async openTextbook(id) {
				if (id !== "tb") throw new BackendBusinessError(404, "教材不存在或未发布。");
				return {
					textbook_id: "tb",
					title: "Trees",
					numbered: true,
					chapters: [
						{ chapter: 1, label: "第 1 章 Lists", has_title: true, first_section_title: "1.1 A", section_count: 70 },
						{ chapter: 2, label: "第 2 章", has_title: false, first_section_title: "2.1 B", section_count: 3 },
					],
				};
			},
			async openChapter(_id, chapter, offset = 0) {
				if (chapter !== 1) throw new BackendBusinessError(404, "章不存在。");
				const sections = [1, 2].map((n) => ({ section_id: `s${offset + n}`, title: `1.${offset + n} T`, back_matter: n === 2 }));
				return { textbook_id: "tb", title: "Trees", chapter, label: "第 1 章 Lists", sections, total: 70, offset };
			},
			async readSection(_id, section_id, offset = 0) {
				return { textbook_id: "tb", textbook_title: "Trees", section_id, title: "1.1 T", chapter: 1, text: "Body", total_chars: 10, offset };
			},
			async searchSections() {
				return { mode: "vector", results: [HIT], published_total: 3, searchable_total: 3, ...found };
			},
		},
		outlines,
		emitProgress: () => {},
	});
	const use = async (name: keyof typeof tools, params: unknown) => {
		const result = await tools[name].execute("id", params as never, undefined as never);
		return (result.content[0] as { text: string }).text;
	};
	return { outlines, use };
}

describe("textbook navigation tools", () => {
	it("goes from chapters to sections to an excerpt, naming the way back", async () => {
		const { use } = setup();
		const book = await use("openTextbook", { textbook_id: "tb" });
		expect(book).toContain("chapter=1｜第 1 章 Lists（70 个小节）");
		expect(book).toContain("chapter=2｜第 2 章（3 个小节，首节：2.1 B）");
		const chapter = await use("openChapter", { textbook_id: "tb", chapter: 1 });
		expect(chapter).toContain("- s2｜1.2 T（习题、注释或文献）");
		expect(chapter).toContain("用 offset=2 继续");
		expect(chapter).toContain("open_textbook");
		expect(await use("readSection", { textbook_id: "tb", section_id: "s1" })).toContain("用 offset=4 继续");
	});

	it("explains unknown ids instead of failing", async () => {
		const { use } = setup();
		expect(await use("openTextbook", { textbook_id: "nope" })).toContain("list_textbooks");
		expect(await use("openChapter", { textbook_id: "tb", chapter: 9 })).toContain("open_textbook");
	});

	it("only sections that were shown may be cited, whichever tool showed them", async () => {
		const { outlines, use } = setup();
		await use("openTextbook", { textbook_id: "tb" });
		expect(outlines.size).toBe(0);
		await use("openChapter", { textbook_id: "tb", chapter: 1 });
		await use("searchSections", { query: "heap" });
		await use("readSection", { textbook_id: "tb", section_id: "s1" });
		const shown = catalogOf([...outlines.values()]);
		expect([...shown.get("tb")!.sectionIds]).toEqual(["s1", "s2", "s9"]);
		expect(shown.get("tb")!.title).toBe("Trees");
		const course = (id: string) => ({ title: "课", purpose: "学", source_mode: "textbook", source_textbook_id: "tb", source_outline_section_ids: [id] });
		const errorsFor = (id: string) =>
			validateDraftCourses(["s1", "s2", "s9", id].map(course), { catalog: shown, existing: [], textbooksListed: true }).errors.length;
		expect(errorsFor("s50")).toBeGreaterThan(errorsFor("s1"));
	});

	it("says what a search could not see", async () => {
		expect(await setup().use("searchSections", { query: "heap" })).toContain("tb｜Trees｜chapter=2｜s9｜2.4 Heaps");
		const partial = await setup({ mode: "full_text", searchable_total: 1, results: [] }).use("searchSections", { query: "heap" });
		expect(partial).toContain("2 本还没有建好索引");
		expect(partial).toContain("语义搜索暂不可用");
		expect(partial).toContain("没有找到相关小节");
	});

	it("states what a search could not do in the words the rule uses", async () => {
		const reply = await setup({ mode: "full_text", searchable_total: 1, results: [] }).use("searchSections", { query: "heap" });
		for (const words of ["没有找到相关小节", "还没有建好索引", "语义搜索暂不可用"]) {
			expect(reply).toContain(words);
			expect(NAVIGATION_RULE).toContain(words);
		}
	});

	it("asks for independent calls in one turn", () => {
		expect(NAVIGATION_RULE).toContain("放在同一轮里一起调用");
	});

	it("searches first, and opens chapters before listing textbooks", () => {
		const order = ["search_sections", "open_chapter", "open_textbook", "list_textbooks"].map((name) => NAVIGATION_RULE.indexOf(name));
		expect(order).toEqual([...order].sort((a, b) => a - b));
		expect(order[0]).toBeGreaterThan(0);
	});

	it("continues an excerpt by code points, as the backend counts them", async () => {
		const body = "𝑥🌳".repeat(1500);
		const points = [...body];
		const asked: number[] = [];
		const tools = navigationTools({
			backend: {
				async readSection(_id: string, section_id: string, offset = 0) {
					asked.push(offset);
					const text = points.slice(offset, offset + 2000).join("");
					return { textbook_id: "tb", textbook_title: "Trees", section_id, title: "T", chapter: 1, text, total_chars: points.length, offset };
				},
			} as never,
			outlines: new Map(),
			emitProgress: () => {},
		});
		const read = async (offset: number) => {
			const result = await tools.readSection.execute("id", { textbook_id: "tb", section_id: "s1", offset } as never);
			return (result.content[0] as { text: string }).text;
		};
		expect(await read(0)).toContain("已读到 2000，共 3000 字符；用 offset=2000 继续");
		expect(await read(2000)).toContain("已到结尾");
		expect(asked).toEqual([0, 2000]);
	});
});

/** The real client against a `fetchImpl`, with the navigation tools on top. */
function overHttp(fetchImpl: typeof fetch) {
	const backend = createBackendClient({
		baseUrl: "http://backend:8000",
		internalToken: "secret-token",
		timeoutMs: 20,
		logger: createLogger(() => {}),
		fetchImpl,
	});
	const outlines = new Map<string, TextbookOutline>();
	const tools = navigationTools({ backend, outlines, emitProgress: () => {} });
	return { backend, outlines, tools };
}

describe("search failure", () => {
	const search = async (fetchImpl: typeof fetch, signal?: AbortSignal) =>
		overHttp(fetchImpl).tools.searchSections.execute("id", { query: "heap" } as never, signal);

	it.each<[string, typeof fetch]>([
		["a server error", async () => new Response("{}", { status: 500 })],
		["a rejected query", async () => new Response('{"detail":"x"}', { status: 422 })],
		[
			"a timeout",
			(_url, init) =>
				new Promise((_resolve, reject) => init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason))),
		],
	])("sends the model to browse after %s", async (_name, fetchImpl) => {
		const result = await search(fetchImpl);
		const text = (result.content[0] as { text: string }).text;
		expect(text).toContain("搜索暂时不可用");
		for (const name of ["list_textbooks", "open_textbook", "open_chapter"]) expect(text).toContain(name);
	});

	it("does not swallow the student cancelling", async () => {
		const cancelled = new AbortController();
		cancelled.abort();
		const failing = async (): Promise<Response> => {
			throw internalServiceUnavailable();
		};
		await expect(search(failing, cancelled.signal)).rejects.toThrow();
	});
});

// 与后端共用：改了字段名，两边的测试都会失败。
const CONTRACT = JSON.parse(readFileSync(new URL("../../contracts/internal/textbook-tools.json", import.meta.url), "utf8"));

/** 类型检查保证这里列全了接口的字段，运行时再与样例逐一比对。 */
type Fields<T> = Record<keyof T, true>;
const CHAPTERS: Fields<TextbookChapters> = { textbook_id: true, title: true, numbered: true, chapters: true };
const CHAPTER_ROW: Fields<TextbookChapters["chapters"][number]> = {
	chapter: true,
	label: true,
	has_title: true,
	first_section_title: true,
	section_count: true,
};
const CHAPTER: Fields<TextbookChapterPage> = {
	textbook_id: true,
	title: true,
	chapter: true,
	label: true,
	sections: true,
	total: true,
	offset: true,
};
const SECTION_ROW: Fields<TextbookChapterPage["sections"][number]> = { section_id: true, title: true, back_matter: true };
const SECTION: Fields<SectionExcerpt> = {
	textbook_id: true,
	textbook_title: true,
	section_id: true,
	title: true,
	chapter: true,
	text: true,
	total_chars: true,
	offset: true,
};
const SEARCH: Fields<SectionSearchResult> = { mode: true, results: true, published_total: true, searchable_total: true };
const HIT_ROW: Fields<SectionSearchResult["results"][number]> = {
	textbook_id: true,
	textbook_title: true,
	chapter: true,
	chapter_label: true,
	section_id: true,
	section_title: true,
	snippet: true,
	score: true,
};

it("reads the answers of the four backend routes (shared contract)", async () => {
	const base = "http://backend:8000/internal/knowledge-base";
	const routes: Record<string, unknown> = {
		[`${base}/published-textbooks/tb/chapters`]: CONTRACT.chapters,
		[`${base}/published-textbooks/tb/chapters/1?offset=0`]: CONTRACT.chapter,
		[`${base}/published-textbooks/tb/sections/sec_1_1?offset=0`]: CONTRACT.section,
		[`${base}/section-search?query=queue`]: CONTRACT.search,
	};
	const { backend, outlines, tools } = overHttp(async (url) => {
		const body = routes[String(url)];
		return new Response(JSON.stringify(body ?? {}), { status: body ? 200 : 404 });
	});
	const fields = (value: object) => Object.keys(value).sort();
	const chapters = await backend.openTextbook("tb");
	const chapter = await backend.openChapter("tb", 1);
	const section = await backend.readSection("tb", "sec_1_1");
	const found = await backend.searchSections("queue");
	for (const [answer, expected] of [
		[chapters, CHAPTERS],
		[chapters.chapters[0]!, CHAPTER_ROW],
		[chapter, CHAPTER],
		[chapter.sections[0]!, SECTION_ROW],
		[section, SECTION],
		[found, SEARCH],
		[found.results[0]!, HIT_ROW],
	] as const) {
		expect(fields(answer)).toEqual(fields(expected));
	}

	const say = async (name: keyof typeof tools, params: unknown) =>
		((await tools[name].execute("id", params as never)).content[0] as { text: string }).text;
	const shown = [
		await say("openTextbook", { textbook_id: "tb" }),
		await say("openChapter", { textbook_id: "tb", chapter: 1 }),
		await say("readSection", { textbook_id: "tb", section_id: "sec_1_1" }),
		await say("searchSections", { query: "queue" }),
	];
	for (const text of shown) expect(text).not.toContain("undefined");
	expect([...outlines.get("tb")!.sections]).toEqual([{ section_id: "sec_1_1", title: "1.1 Queues" }]);
	// A section that was only read still names its textbook.
	const read = overHttp(async () => new Response(JSON.stringify(CONTRACT.section)));
	await read.tools.readSection.execute("id", { textbook_id: "tb", section_id: "sec_1_1" } as never);
	expect(read.outlines.get("tb")!.title).toBe("Open Data Structures");
});
