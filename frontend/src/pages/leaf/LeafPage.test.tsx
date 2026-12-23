import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AiWidgetProvider } from "../../contexts/AiWidgetContext";
import { AuthProvider } from "../../contexts/AuthContext";
import { actionStore } from "../../lib/ai-action";
import { buildCourseOutlineDraft } from "../../onboarding/learningPathFlow";
import { LeafPage } from "./LeafPage";
import { notifyLeafDataChanged } from "./leafDataEvents";

const fetchLeafCourseMock = vi.fn();
const openWithMessageMock = vi.fn();
const openWithDraftMock = vi.fn();

vi.mock("../../api/leaf", () => ({
	fetchLeafCourse: (...args: unknown[]) => fetchLeafCourseMock(...args),
}));

vi.mock("../../contexts/AiWidgetContext", async () => {
	const actual = await vi.importActual<
		typeof import("../../contexts/AiWidgetContext")
	>("../../contexts/AiWidgetContext");
	return {
		...actual,
		useAiWidget: () => ({
			widgetState: "HIDDEN",
			setWidgetState: vi.fn(),
			pendingMessage: null,
			openWithMessage: openWithMessageMock,
			openWithDraft: openWithDraftMock,
			clearPendingMessage: vi.fn(),
		}),
	};
});

afterEach(() => {
	cleanup();
	fetchLeafCourseMock.mockReset();
	openWithMessageMock.mockReset();
	openWithDraftMock.mockReset();
	actionStore.clear();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

function stubAuth() {
	const store: Record<string, string> = {
		"mutiagent-auth": JSON.stringify({
			token: "token-1",
			user: {
				uid: "user-1",
				username: "测试用户",
				identifier: "user@example.com",
				provider: "password",
				is_active: true,
				created_at: "2026-06-02T00:00:00Z",
				last_login_at: null,
			},
		}),
	};
	vi.stubGlobal("localStorage", {
		getItem: vi.fn((key: string) => store[key] ?? null),
		setItem: vi.fn((key: string, value: string) => {
			store[key] = value;
		}),
		removeItem: vi.fn((key: string) => {
			delete store[key];
		}),
	});
}

function leafPayload(overrides: Record<string, unknown> = {}) {
	return {
		access_state: "available",
		course: {
			course_node_id: "year_3_course_1",
			grade_id: "year_3",
			course_or_chapter_theme: "AI Agent 开发",
			course_goal: "完成 AI Agent 开发",
			status: "current",
			has_outline: true,
		},
		outline: { course_id: "year_3_course_1", course_name: "AI Agent 开发" },
		sections: [
			{
				section_id: "1",
				parent_section_id: null,
				depth: 1,
				title: "第一章：需求拆解",
				order_index: 1,
				description: "确认边界",
				key_knowledge_points: ["边界"],
				source_textbook_id: "textbook-rag",
				source_textbook_title: "AI 应用开发项目教程",
				source_section_ids: ["2.1"],
				source_section_titles: ["知识库问答边界"],
				source_content_chars: 2400,
			},
			{
				section_id: "1.1",
				parent_section_id: "1",
				depth: 2,
				title: "学习目标",
				order_index: 2,
				description: "明确目标",
				key_knowledge_points: ["目标"],
				source_textbook_id: "textbook-rag",
				source_textbook_title: "AI 应用开发项目教程",
				source_section_ids: ["2.1"],
				source_section_titles: ["知识库问答边界"],
				source_content_chars: 2400,
			},
		],
		section_progress: {},
		section_composed_markdowns: {
			"1.1": {
				section_id: "1.1",
				parent_section_id: "1",
				title: "学习目标",
				markdown: "# 学习目标",
				generated_at: "2026-06-06T00:00:00Z",
				blocks: [
					{
						type: "markdown",
						markdown: "# 学习目标\n\n正文内容\n\n上一版第二段",
					},
					{
						type: "video",
						brief_id: "video_1",
						title: "导入视频",
						purpose: "建立直觉",
						status: "unavailable",
						videos: [],
					},
					{
						type: "animation",
						brief_id: "anim_1",
						title: "目标动画",
						status: "unavailable",
						html: "",
					},
				],
			},
		},
		generation_status: null,
		can_generate: true,
		first_generatable_chapter_id: "1",
		locked_reason: null,
		...overrides,
	};
}

interface StreamFrame {
	event: string;
	data: Record<string, unknown>;
}

/** 生成接口的假 SSE：测试按需推帧，验证页面只消费网关契约。 */
function stubGenerationStream() {
	const encoder = new TextEncoder();
	let controller: ReadableStreamDefaultController<Uint8Array> | null = null;
	let captured: { url: string; init: RequestInit } | null = null;
	const body = new ReadableStream<Uint8Array>({
		start(c) {
			controller = c;
		},
	});
	vi.stubGlobal(
		"fetch",
		vi.fn((url: string, init: RequestInit) => {
			captured = { url, init };
			init.signal?.addEventListener("abort", () => {
				try {
					controller?.error(new DOMException("aborted", "AbortError"));
				} catch {
					/* already closed */
				}
			});
			return Promise.resolve(
				new Response(body, {
					status: 200,
					headers: { "Content-Type": "text/event-stream" },
				}),
			);
		}),
	);
	return {
		request: () => captured,
		push(frame: StreamFrame) {
			controller?.enqueue(
				encoder.encode(
					`event: ${frame.event}\ndata: ${JSON.stringify(frame.data)}\n\n`,
				),
			);
		},
		end() {
			controller?.close();
		},
	};
}

function sectionFrame(
	event: string,
	phase: string,
	status: string,
): StreamFrame {
	return {
		event,
		data: {
			kind: "course_resource_section",
			course_id: "year_3_course_1",
			chapter_section_id: "1",
			section_id: "1.1",
			phase,
			status,
			success: status === "completed",
			message: "",
		},
	};
}

function decodeSvgDataUrl(value: string) {
	const parts = value.split(",", 2);
	return parts[1] ? decodeURIComponent(parts[1]) : "";
}

function renderLeaf(initialPath = "/leaf/year_3_course_1") {
	stubAuth();
	return render(
		<AuthProvider>
			<AiWidgetProvider>
				<MemoryRouter initialEntries={[initialPath]}>
					<Routes>
						<Route path="/leaf/:courseNodeId" element={<LeafPage />} />
						<Route path="/branch" element={<div>Branch Page</div>} />
						<Route
							path="/forest/:courseNodeId"
							element={<div>Forest Page</div>}
						/>
					</Routes>
				</MemoryRouter>
			</AiWidgetProvider>
		</AuthProvider>,
	);
}

async function findSelectedLeafHeading(name: string) {
	return screen.findByRole("heading", { name, level: 1 }, { timeout: 3000 });
}

/** 没有大纲时唯一的"生成课程大纲"按钮，在正文的空状态里（侧栏不再重复一个）。 */
function outlineButton() {
	const main = document.querySelector<HTMLElement>(".leaf-page-main");
	return main
		? within(main).queryByRole("button", { name: "生成课程大纲" })
		: null;
}

describe("LeafPage", () => {
	it("loads course content and selects first generated leaf section", async () => {
		fetchLeafCourseMock.mockResolvedValue(leafPayload());

		renderLeaf();

		expect(await findSelectedLeafHeading("1.1 学习目标")).toBeTruthy();
		expect(screen.getByLabelText("AI Agent 开发课程内容")).toBeTruthy();
		expect(screen.getByText("正文内容")).toBeTruthy();
		expect(screen.getByText(/这一节暂时没有找到合适的视频/)).toBeTruthy();
		expect(screen.queryByText("视频生成失败")).toBeNull();
		expect(screen.getByText("动画生成失败")).toBeTruthy();
		expect(screen.queryByText("Key Concept")).toBeNull();
		expect(screen.queryByText("Lesson Quiz")).toBeNull();
		expect(screen.queryByText("Question 1 of 3")).toBeNull();
		expect(
			screen.queryByText("It provides a foundational overview."),
		).toBeNull();
	});

	it("renders generated teaching tables and code blocks as markdown content", async () => {
		fetchLeafCourseMock.mockResolvedValue(
			leafPayload({
				section_composed_markdowns: {
					"1.1": {
						section_id: "1.1",
						parent_section_id: "1",
						title: "学习目标",
						markdown: "# 学习目标",
						generated_at: "2026-06-06T00:00:00Z",
						blocks: [
							{
								type: "markdown",
								markdown: [
									"## 步骤讲解",
									"",
									"| 步骤 | 输入材料 | 产出物 |",
									"| --- | --- | --- |",
									"| 目标收敛 | 画像、学习路径、章节大纲 | 可验收学习目标 |",
									"",
									"```json",
									'{"model":"qwen","messages":[]}',
									"```",
								].join("\n"),
							},
						],
					},
				},
			}),
		);

		renderLeaf();

		expect(await findSelectedLeafHeading("1.1 学习目标")).toBeTruthy();
		expect(screen.getByRole("table")).toBeTruthy();
		expect(screen.getByRole("columnheader", { name: "步骤" })).toBeTruthy();
		expect(screen.getByRole("cell", { name: "可验收学习目标" })).toBeTruthy();
		expect(screen.getByText('{"model":"qwen","messages":[]}')).toBeTruthy();
	});

	it("renders fenced code blocks without a language as block code", async () => {
		fetchLeafCourseMock.mockResolvedValue(
			leafPayload({
				section_composed_markdowns: {
					"1.1": {
						section_id: "1.1",
						parent_section_id: "1",
						title: "学习目标",
						markdown: "# 学习目标",
						generated_at: "2026-06-06T00:00:00Z",
						blocks: [
							{
								type: "markdown",
								markdown: [
									"普通说明文字",
									"",
									"```",
									"plain block line",
									"```",
								].join("\n"),
							},
						],
					},
				},
			}),
		);

		const view = renderLeaf();

		expect(await findSelectedLeafHeading("1.1 学习目标")).toBeTruthy();
		expect(screen.getByText("plain block line")).toBeTruthy();
		expect(screen.getByRole("button", { name: "复制代码" })).toBeTruthy();
		expect(
			view.container.querySelector(".code-block pre code")?.textContent,
		).toContain("plain block line");
	});

	it("renders the video cover when a video resource is available", async () => {
		fetchLeafCourseMock.mockResolvedValue(
			leafPayload({
				section_composed_markdowns: {
					"1.1": {
						section_id: "1.1",
						parent_section_id: "1",
						title: "学习目标",
						markdown: "# 学习目标",
						generated_at: "2026-06-06T00:00:00Z",
						blocks: [
							{
								type: "video",
								brief_id: "video_1",
								title: "导入视频",
								purpose: "建立直觉",
								status: "available",
								videos: [
									{
										title: "深入 LangChain 系列 - PromptTemplate",
										url: "https://www.youtube.com/watch?v=nQX61qSL-uE",
										cover_url:
											"https://img.youtube.com/vi/nQX61qSL-uE/hqdefault.jpg",
										cover_status: "provided",
										source: "youtube",
									},
								],
							},
						],
					},
				},
			}),
		);

		renderLeaf();

		const image = await screen.findByAltText(
			"深入 LangChain 系列 - PromptTemplate",
		);
		expect(image.getAttribute("src")).toBe(
			"https://img.youtube.com/vi/nQX61qSL-uE/hqdefault.jpg",
		);
		expect(
			screen.getByText("深入 LangChain 系列 - PromptTemplate"),
		).toBeTruthy();
	});

	it("falls back to a local svg cover when cover_url is empty", async () => {
		fetchLeafCourseMock.mockResolvedValue(
			leafPayload({
				section_composed_markdowns: {
					"1.1": {
						section_id: "1.1",
						parent_section_id: "1",
						title: "学习目标",
						markdown: "# 学习目标",
						generated_at: "2026-06-06T00:00:00Z",
						blocks: [
							{
								type: "video",
								brief_id: "video_1",
								title: "导入视频",
								purpose: "建立直觉",
								status: "available",
								videos: [
									{
										title: "PromptTemplate 实战",
										url: "https://www.youtube.com/watch?v=nQX61qSL-uE",
										cover_url: "",
										cover_status: "",
										source: "youtube",
									},
								],
							},
						],
					},
				},
			}),
		);

		renderLeaf();

		const image = await screen.findByAltText("PromptTemplate 实战");
		const src = image.getAttribute("src") ?? "";
		expect(src.startsWith("data:image/svg+xml;utf8,")).toBe(true);
		expect(decodeSvgDataUrl(src)).toContain("PromptTemplate 实战");
	});

	it("falls back to a local svg cover when the remote image fails to load", async () => {
		fetchLeafCourseMock.mockResolvedValue(
			leafPayload({
				section_composed_markdowns: {
					"1.1": {
						section_id: "1.1",
						parent_section_id: "1",
						title: "学习目标",
						markdown: "# 学习目标",
						generated_at: "2026-06-06T00:00:00Z",
						blocks: [
							{
								type: "video",
								brief_id: "video_1",
								title: "导入视频",
								purpose: "建立直觉",
								status: "available",
								videos: [
									{
										title: "LCEL 表达式基础",
										url: "https://www.youtube.com/watch?v=nQX61qSL-uE",
										cover_url:
											"https://img.youtube.com/vi/nQX61qSL-uE/missing.jpg",
										cover_status: "provided",
										source: "youtube",
									},
								],
							},
						],
					},
				},
			}),
		);

		renderLeaf();

		const image = await screen.findByAltText("LCEL 表达式基础");
		expect(image.getAttribute("src")).toBe(
			"https://img.youtube.com/vi/nQX61qSL-uE/missing.jpg",
		);

		fireEvent.error(image);

		const src = image.getAttribute("src") ?? "";
		expect(src.startsWith("data:image/svg+xml;utf8,")).toBe(true);
		expect(decodeSvgDataUrl(src)).toContain("LCEL 表达式基础");
	});

	it("starts chapter generation in place through the gateway instead of the chat", async () => {
		fetchLeafCourseMock.mockResolvedValue(
			leafPayload({ section_composed_markdowns: {} }),
		);
		const stream = stubGenerationStream();

		renderLeaf();

		const button = await screen.findByRole("button", {
			name: "让 AI 生成本章内容",
		});
		fireEvent.click(button);

		expect(openWithMessageMock).not.toHaveBeenCalled();
		await waitFor(() => expect(stream.request()).not.toBeNull());
		expect(stream.request()?.url).toContain(
			"/api/leaf/courses/year_3_course_1/chapters/1/generate",
		);
		expect(JSON.parse(String(stream.request()?.init.body))).toEqual({
			mode: "generate",
		});
		expect(
			await screen.findByRole("button", { name: "暂停生成" }),
		).toBeTruthy();
	});

	it("章本身没有正文：列出本章小节和状态，点一节就去读", async () => {
		fetchLeafCourseMock.mockResolvedValue(leafPayload());
		renderLeaf("/leaf/year_3_course_1?section_id=1");

		const list = await screen.findByRole("region", { name: "本章小节" });
		expect(within(list).getAllByText("可以阅读").length).toBeGreaterThan(0);
		expect(screen.queryByText(/还没有内容$/)).toBeNull();
		fireEvent.click(within(list).getByRole("button", { name: /^开始读/ }));
		await waitFor(() =>
			expect(screen.queryByRole("region", { name: "本章小节" })).toBeNull(),
		);
	});

	it("opens AI draft prompt from the left outline generation entry", async () => {
		const base = leafPayload();
		fetchLeafCourseMock.mockResolvedValue(
			leafPayload({
				course: {
					...(base.course as Record<string, unknown>),
					has_outline: false,
				},
				outline: null,
				sections: [],
				section_composed_markdowns: {},
				first_generatable_chapter_id: "1",
			}),
		);

		renderLeaf();

		await waitFor(() => expect(outlineButton()).toBeTruthy());
		fireEvent.click(outlineButton() as HTMLElement);

		expect(openWithMessageMock).toHaveBeenCalledWith(
			buildCourseOutlineDraft("AI Agent 开发", "year_3_course_1"),
		);
	});

	it("refreshes leaf outline after course outline generation completes and hides the outline entry", async () => {
		const base = leafPayload();
		fetchLeafCourseMock
			.mockResolvedValueOnce(
				leafPayload({
					course: {
						...(base.course as Record<string, unknown>),
						has_outline: false,
					},
					outline: null,
					sections: [],
					section_composed_markdowns: {},
					first_generatable_chapter_id: "1",
				}),
			)
			.mockResolvedValueOnce(leafPayload());

		renderLeaf();

		await waitFor(() => expect(outlineButton()).toBeTruthy());

		notifyLeafDataChanged("year_3_course_1");

		await waitFor(() => expect(fetchLeafCourseMock).toHaveBeenCalledTimes(2));
		await waitFor(() => expect(screen.queryByText("生成课程大纲")).toBeNull());
		expect(await findSelectedLeafHeading("1.1 学习目标")).toBeTruthy();
	});

	it("首屏还在加载时收到大纲更新：旧快照作废，再读一次", async () => {
		const base = leafPayload();
		let answerOld: (value: unknown) => void = () => {};
		fetchLeafCourseMock
			.mockReturnValueOnce(
				new Promise((resolve) => {
					answerOld = resolve;
				}),
			)
			.mockResolvedValue(base);
		renderLeaf();
		await waitFor(() => expect(fetchLeafCourseMock).toHaveBeenCalledTimes(1));

		notifyLeafDataChanged("year_3_course_1");
		answerOld(
			leafPayload({
				course: {
					...(base.course as Record<string, unknown>),
					has_outline: false,
				},
				outline: null,
				sections: [],
				section_composed_markdowns: {},
				first_generatable_chapter_id: "1",
			}),
		);

		expect(await findSelectedLeafHeading("1.1 学习目标")).toBeTruthy();
		expect(outlineButton()).toBeNull();
		expect(fetchLeafCourseMock).toHaveBeenCalledTimes(2);
	});

	it("hides the generation entry when the selected chapter is not the first generatable chapter", async () => {
		const base = leafPayload({
			sections: [
				{
					section_id: "1",
					parent_section_id: null,
					depth: 1,
					title: "第一章：需求拆解",
					order_index: 1,
					description: "确认边界",
					key_knowledge_points: ["边界"],
					source_textbook_id: "textbook-rag",
					source_textbook_title: "AI 应用开发项目教程",
					source_section_ids: ["2.1"],
					source_section_titles: ["知识库问答边界"],
					source_content_chars: 2400,
				},
				{
					section_id: "1.1",
					parent_section_id: "1",
					depth: 2,
					title: "学习目标",
					order_index: 2,
					description: "明确目标",
					key_knowledge_points: ["目标"],
					source_textbook_id: "textbook-rag",
					source_textbook_title: "AI 应用开发项目教程",
					source_section_ids: ["2.1"],
					source_section_titles: ["知识库问答边界"],
					source_content_chars: 2400,
				},
				{
					section_id: "3",
					parent_section_id: null,
					depth: 1,
					title: "第三章：Vector Similarity Search Implementation",
					order_index: 3,
					description: "实现向量检索",
					key_knowledge_points: ["向量检索"],
					source_textbook_id: "textbook-rag",
					source_textbook_title: "AI 应用开发项目教程",
					source_section_ids: ["3.1"],
					source_section_titles: ["向量检索"],
					source_content_chars: 2400,
				},
				{
					section_id: "3.1",
					parent_section_id: "3",
					depth: 2,
					title: "学习目标",
					order_index: 4,
					description: "明确第三章目标",
					key_knowledge_points: ["向量检索目标"],
					source_textbook_id: "textbook-rag",
					source_textbook_title: "AI 应用开发项目教程",
					source_section_ids: ["3.1"],
					source_section_titles: ["向量检索"],
					source_content_chars: 2400,
				},
			],
			section_composed_markdowns: {
				"1.1": {
					section_id: "1.1",
					parent_section_id: "1",
					title: "学习目标",
					markdown: "# 学习目标",
					generated_at: "2026-06-06T00:00:00Z",
					blocks: [{ type: "markdown", markdown: "# 学习目标\n\n正文内容" }],
				},
			},
			first_generatable_chapter_id: "1",
		});
		fetchLeafCourseMock.mockResolvedValue(base);

		renderLeaf("/leaf/year_3_course_1?section_id=3.1");

		expect(await findSelectedLeafHeading("3.1 学习目标")).toBeTruthy();
		expect(screen.queryByText("让 AI 生成本章内容")).toBeNull();
	});

	it("asks for a focus before regenerating a chapter that is already generated", async () => {
		fetchLeafCourseMock.mockResolvedValue(leafPayload());
		const stream = stubGenerationStream();

		renderLeaf();

		const button = await screen.findByRole("button", {
			name: "按侧重点重新生成",
		});
		fireEvent.click(button);
		const field = await screen.findByLabelText("下一版需要侧重哪里？");
		expect(document.activeElement).toBe(field);
		fireEvent.change(field, { target: { value: "多一些代码例子" } });
		fireEvent.click(screen.getByRole("button", { name: "开始重新生成" }));

		await waitFor(() => expect(stream.request()).not.toBeNull());
		expect(JSON.parse(String(stream.request()?.init.body))).toEqual({
			mode: "regenerate",
			focus: "多一些代码例子",
		});
		expect(openWithMessageMock).not.toHaveBeenCalled();
		// 旧内容不算进本次进度：重新生成从 0 节数起。
		stream.push({
			event: "agent_calling",
			data: {
				kind: "course_resource_chapter",
				course_id: "year_3_course_1",
				chapter_section_id: "1",
				section_ids: ["1.1"],
			},
		});
		expect(await screen.findByText("生成中 · 0/1 节")).toBeTruthy();
	});

	it("closes the focus panel with Escape and returns focus to the trigger", async () => {
		fetchLeafCourseMock.mockResolvedValue(leafPayload());

		renderLeaf();

		const button = await screen.findByRole("button", {
			name: "按侧重点重新生成",
		});
		fireEvent.click(button);
		const field = await screen.findByLabelText("下一版需要侧重哪里？");
		fireEvent.keyDown(field, { key: "Escape" });

		await waitFor(() =>
			expect(screen.queryByLabelText("下一版需要侧重哪里？")).toBeNull(),
		);
		expect(document.activeElement).toBe(button);
	});

	it("没有大纲时正文给出「生成课程大纲」，不显示针对本章的生成按钮", async () => {
		const base = leafPayload();
		fetchLeafCourseMock.mockResolvedValue(
			leafPayload({
				course: {
					...(base.course as Record<string, unknown>),
					has_outline: false,
				},
				outline: null,
				sections: [],
				section_composed_markdowns: {},
				first_generatable_chapter_id: "1",
			}),
		);
		const stream = stubGenerationStream();

		renderLeaf();

		await waitFor(() =>
			expect(screen.getByText("还没有课程大纲")).toBeTruthy(),
		);
		expect(screen.queryByText("让 AI 生成本章内容")).toBeNull();
		const main = document.querySelector(".leaf-page-main") as HTMLElement;
		fireEvent.click(within(main).getByRole("button", { name: "生成课程大纲" }));

		expect(openWithMessageMock).toHaveBeenCalledWith(
			expect.stringContaining("course_node_id: year_3_course_1"),
		);
		expect(stream.request()).toBeNull();
	});

	it("有大纲但没有教材来源的课照常按章生成，并注明 AI 编写", async () => {
		const base = leafPayload();
		fetchLeafCourseMock.mockResolvedValue(
			leafPayload({
				course: {
					...(base.course as Record<string, unknown>),
					has_outline: true,
					source_mode: "general",
				},
				sections: (base.sections as Record<string, unknown>[]).map(
					(section) => ({
						...section,
						source_textbook_id: "",
						source_textbook_title: "",
						source_section_ids: [],
						source_section_titles: [],
						source_content_chars: 0,
					}),
				),
				section_composed_markdowns: {},
			}),
		);
		const stream = stubGenerationStream();

		renderLeaf();

		expect(await screen.findByText("AI 编写，未引用教材")).toBeTruthy();
		fireEvent.click(
			screen.getAllByRole("button", { name: /让 AI 生成本章内容/ })[0],
		);
		await waitFor(() => expect(stream.request()).not.toBeNull());
		expect(openWithMessageMock).not.toHaveBeenCalled();
	});

	it("只在培养方案里的课说明不能生成的原因，并给出加入路径的入口", async () => {
		const base = leafPayload();
		const reason = "这门课来自培养方案，还没有排进你的学习路径。";
		fetchLeafCourseMock.mockResolvedValue(
			leafPayload({
				course: {
					...(base.course as Record<string, unknown>),
					has_outline: false,
				},
				outline: null,
				sections: [],
				section_composed_markdowns: {},
				can_generate: false,
				first_generatable_chapter_id: null,
				generation_blocked_reason: reason,
			}),
		);

		renderLeaf();

		expect(await screen.findByText(reason)).toBeTruthy();
		expect(screen.queryByRole("button", { name: "生成课程大纲" })).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "加入学习路径" }));
		expect(openWithDraftMock).toHaveBeenCalledWith(
			expect.stringContaining("《AI Agent 开发》"),
		);
	});

	it("does not show generation entry for completed course", async () => {
		const base = leafPayload();
		fetchLeafCourseMock.mockResolvedValue(
			leafPayload({
				course: {
					...(base.course as Record<string, unknown>),
					status: "completed",
				},
				can_generate: false,
				first_generatable_chapter_id: null,
			}),
		);

		renderLeaf();

		expect(await findSelectedLeafHeading("1.1 学习目标")).toBeTruthy();
		expect(screen.queryByText("让 AI 生成本章内容")).toBeNull();
	});

	it("grows the section in place and refreshes only after its compose step lands", async () => {
		fetchLeafCourseMock
			.mockResolvedValueOnce(leafPayload({ section_composed_markdowns: {} }))
			.mockResolvedValue(leafPayload());
		const stream = stubGenerationStream();

		renderLeaf("/leaf/year_3_course_1?section_id=1.1");

		fireEvent.click(
			await screen.findByRole("button", { name: "让 AI 生成本章内容" }),
		);
		await waitFor(() => expect(stream.request()).not.toBeNull());
		stream.push(sectionFrame("agent_progress", "markdown", "running"));

		expect(await screen.findByText(/^正在生成 1\.1 · \d\/4 步$/)).toBeTruthy();
		expect(screen.getByText("正在写讲解")).toBeTruthy();
		expect(fetchLeafCourseMock).toHaveBeenCalledTimes(1);

		stream.push(sectionFrame("agent_result", "markdown", "completed"));
		stream.push(sectionFrame("agent_result", "compose", "completed"));

		await waitFor(() => expect(fetchLeafCourseMock).toHaveBeenCalledTimes(2));
		await waitFor(() =>
			expect(screen.getByTestId("leaf-announcer").textContent).toContain(
				"已生成",
			),
		);

		stream.push({
			event: "generation_completed",
			data: {
				outcome: "completed",
				message: "本章已生成",
				chapter_section_id: "1",
				succeeded: ["1.1"],
				failed: [],
			},
		});
		stream.end();
		await waitFor(() =>
			expect(screen.getByTestId("leaf-announcer").textContent).toBe(
				"本章内容已全部生成",
			),
		);
	});

	it("pauses in place, keeps finished steps, and offers to continue", async () => {
		fetchLeafCourseMock.mockResolvedValue(
			leafPayload({ section_composed_markdowns: {} }),
		);
		const stream = stubGenerationStream();

		renderLeaf("/leaf/year_3_course_1?section_id=1.1");

		fireEvent.click(
			await screen.findByRole("button", { name: "让 AI 生成本章内容" }),
		);
		await waitFor(() => expect(stream.request()).not.toBeNull());
		stream.push(sectionFrame("agent_result", "markdown", "completed"));
		stream.push(sectionFrame("agent_progress", "video", "running"));

		const pause = await screen.findByRole("button", { name: "暂停生成" });
		// 紧跟“生成”的第二下点击会被当作双击余波忽略；真人隔一会儿再点暂停。
		await new Promise((resolve) => setTimeout(resolve, 420));
		fireEvent.click(pause);

		expect(stream.request()?.init.signal?.aborted).toBe(true);
		expect(
			await screen.findByRole("button", { name: "继续生成" }),
		).toBeTruthy();
		expect(screen.getByText(/^已暂停 · 已完成 \d\/4 步$/)).toBeTruthy();
		expect(screen.getByText("完成")).toBeTruthy();
		expect(screen.getByTestId("leaf-announcer").textContent).toContain(
			"已暂停",
		);
	});

	it("ignores the echo of a double click: generate does not turn into generate + pause", async () => {
		fetchLeafCourseMock.mockResolvedValue(
			leafPayload({ section_composed_markdowns: {} }),
		);
		const stream = stubGenerationStream();

		renderLeaf();

		const button = await screen.findByRole("button", {
			name: "让 AI 生成本章内容",
		});
		fireEvent.click(button);
		const pause = await screen.findByRole("button", { name: "暂停生成" });
		fireEvent.click(pause);

		expect(stream.request()?.init.signal?.aborted).toBe(false);
		expect(screen.getByRole("button", { name: "暂停生成" })).toBeTruthy();
	});

	it("shows a terminal error with a way to fix it, without reloading stale content", async () => {
		fetchLeafCourseMock.mockResolvedValue(
			leafPayload({ section_composed_markdowns: {} }),
		);
		const stream = stubGenerationStream();

		renderLeaf();

		fireEvent.click(
			await screen.findByRole("button", { name: "让 AI 生成本章内容" }),
		);
		await waitFor(() => expect(stream.request()).not.toBeNull());
		stream.push({
			event: "generation_error",
			data: {
				message: "模型授权已过期，请重新登录。",
				retryable: false,
				error_code: "model_oauth_expired",
				action: "open_model_settings",
			},
		});
		stream.end();

		expect((await screen.findByRole("alert")).textContent).toContain(
			"模型授权已过期",
		);
		expect(screen.getByRole("button", { name: "去模型设置" })).toBeTruthy();
		expect(fetchLeafCourseMock).toHaveBeenCalledTimes(1);
	});

	it("重新生成某一节失败：旧讲解照常显示，上方提示，重试不要求重填侧重点", async () => {
		fetchLeafCourseMock.mockResolvedValue(
			leafPayload({
				section_resource_errors: {
					"1.1": {
						section_id: "1.1",
						phase: "markdown",
						message: "小节 1.1 的文案生成失败：模型未提交文档",
						retryable: true,
						updated_at: "2026-06-06T00:00:00Z",
					},
				},
				section_progress: {
					"1.1": {
						markdown: "failed",
						video: null,
						animation: null,
						compose: null,
					},
				},
				regenerating_section_ids: ["1.1"],
			}),
		);
		const stream = stubGenerationStream();
		renderLeaf("/leaf/year_3_course_1?section_id=1.1");

		expect(await screen.findByText("上一版第二段")).toBeTruthy();
		expect(
			await screen.findByText("这一节重新生成没有成功，下面是上一版讲解。"),
		).toBeTruthy();
		expect(screen.queryByText("这一节生成失败")).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "重试未完成的小节" }));
		await waitFor(() => expect(stream.request()).not.toBeNull());
		expect(JSON.parse(String(stream.request()?.init.body))).toEqual({
			mode: "generate",
		});
		expect(screen.queryByLabelText("下一版需要侧重哪里？")).toBeNull();
	});

	it("重新生成中途停下后刷新：显示上一版讲解和“继续生成”", async () => {
		fetchLeafCourseMock.mockResolvedValue(
			leafPayload({ regenerating_section_ids: ["1.1"] }),
		);
		renderLeaf("/leaf/year_3_course_1?section_id=1.1");
		expect(await screen.findByText("上一版第二段")).toBeTruthy();
		expect(
			await screen.findByText("这一节的重新生成还没有完成，下面是上一版讲解。"),
		).toBeTruthy();
		expect(screen.getByRole("button", { name: "继续生成" })).toBeTruthy();
	});

	it("重新生成时点暂停：不用刷新也提示正文是上一版", async () => {
		fetchLeafCourseMock.mockResolvedValue(leafPayload());
		const stream = stubGenerationStream();
		renderLeaf("/leaf/year_3_course_1?section_id=1.1");
		fireEvent.click(
			await screen.findByRole("button", { name: "按侧重点重新生成" }),
		);
		fireEvent.change(screen.getByLabelText("下一版需要侧重哪里？"), {
			target: { value: "多举例" },
		});
		fireEvent.click(screen.getByRole("button", { name: "开始重新生成" }));
		await waitFor(() => expect(stream.request()).not.toBeNull());
		stream.push({
			event: "agent_calling",
			data: { kind: "course_resource_chapter", section_ids: ["1.1"] },
		});
		stream.push(sectionFrame("agent_result", "markdown", "completed"));
		await screen.findByText(/· 1\/4 步$/);
		expect(screen.queryByText(/下面是上一版讲解/)).toBeNull();
		// 同一按钮 400ms 内的第二下算双击余波。
		await new Promise((resolve) => setTimeout(resolve, 420));
		fireEvent.click(screen.getByRole("button", { name: "暂停生成" }));
		expect(
			await screen.findByText("这一节的重新生成还没有完成，下面是上一版讲解。"),
		).toBeTruthy();
	});

	it.each([
		["停下", "继续生成", null],
		["失败", "重试未完成的小节", "failed"],
	])("重新生成%s后可以换个侧重点从头开始", async (_label, main, markdown) => {
		fetchLeafCourseMock.mockResolvedValue(
			leafPayload({
				regenerating_section_ids: ["1.1"],
				section_resource_errors: {},
				section_progress: {
					"1.1": { markdown, video: null, animation: null, compose: null },
				},
			}),
		);
		const stream = stubGenerationStream();
		renderLeaf("/leaf/year_3_course_1?section_id=1.1");

		expect(await screen.findByRole("button", { name: main })).toBeTruthy();
		const change = screen.getByRole("button", { name: "换个侧重点重新生成" });
		fireEvent.click(change);
		const field = await screen.findByLabelText("下一版需要侧重哪里？");
		fireEvent.keyDown(field, { key: "Escape" });
		await waitFor(() =>
			expect(screen.queryByLabelText("下一版需要侧重哪里？")).toBeNull(),
		);
		expect(document.activeElement).toBe(change);

		fireEvent.click(change);
		fireEvent.change(await screen.findByLabelText("下一版需要侧重哪里？"), {
			target: { value: "少讲概念" },
		});
		fireEvent.click(screen.getByRole("button", { name: "开始重新生成" }));
		await waitFor(() => expect(stream.request()).not.toBeNull());
		expect(JSON.parse(String(stream.request()?.init.body))).toEqual({
			mode: "regenerate",
			focus: "少讲概念",
		});
		expect(
			screen.queryByRole("button", { name: "换个侧重点重新生成" }),
		).toBeNull();
	});

	it("刚发起重新生成就暂停：马上可以改侧重点", async () => {
		fetchLeafCourseMock.mockResolvedValue(leafPayload());
		const stream = stubGenerationStream();
		renderLeaf("/leaf/year_3_course_1?section_id=1.1");
		fireEvent.click(
			await screen.findByRole("button", { name: "按侧重点重新生成" }),
		);
		fireEvent.change(screen.getByLabelText("下一版需要侧重哪里？"), {
			target: { value: "写错了" },
		});
		fireEvent.click(screen.getByRole("button", { name: "开始重新生成" }));
		await waitFor(() => expect(stream.request()).not.toBeNull());
		await new Promise((resolve) => setTimeout(resolve, 420));
		fireEvent.click(screen.getByRole("button", { name: "暂停生成" }));
		expect(
			await screen.findByRole("button", { name: "换个侧重点重新生成" }),
		).toBeTruthy();
	});

	it("重新生成被错误打断：可以接着做，也可以换个侧重点", async () => {
		fetchLeafCourseMock.mockResolvedValue(leafPayload());
		const stream = stubGenerationStream();
		renderLeaf("/leaf/year_3_course_1?section_id=1.1");
		fireEvent.click(
			await screen.findByRole("button", { name: "按侧重点重新生成" }),
		);
		fireEvent.change(screen.getByLabelText("下一版需要侧重哪里？"), {
			target: { value: "多举例" },
		});
		fireEvent.click(screen.getByRole("button", { name: "开始重新生成" }));
		await waitFor(() => expect(stream.request()).not.toBeNull());
		stream.push({
			event: "agent_calling",
			data: { kind: "course_resource_chapter", section_ids: ["1.1"] },
		});
		stream.push({
			event: "generation_error",
			data: { code: "MODEL_REQUEST_FAILED", message: "生成中断" },
		});
		expect(
			await screen.findByRole("button", { name: "继续生成" }),
		).toBeTruthy();
		expect(
			screen.getByRole("button", { name: "换个侧重点重新生成" }),
		).toBeTruthy();
	});

	it("首次生成停下时没有“换个侧重点重新生成”", async () => {
		fetchLeafCourseMock.mockResolvedValue(
			leafPayload({
				section_composed_markdowns: {},
				section_progress: {
					"1.1": {
						markdown: "completed",
						video: null,
						animation: null,
						compose: null,
					},
				},
			}),
		);
		renderLeaf("/leaf/year_3_course_1?section_id=1.1");
		expect(
			await screen.findByRole("button", { name: "继续生成" }),
		).toBeTruthy();
		expect(
			screen.queryByRole("button", { name: "换个侧重点重新生成" }),
		).toBeNull();
	});

	it("本章不能再生成时，不提示重新生成没有完成", async () => {
		fetchLeafCourseMock.mockResolvedValue(
			leafPayload({
				regenerating_section_ids: ["1.1"],
				first_generatable_chapter_id: "2",
			}),
		);
		renderLeaf("/leaf/year_3_course_1?section_id=1.1");
		expect(await screen.findByText("上一版第二段")).toBeTruthy();
		expect(screen.queryByText(/下面是上一版讲解/)).toBeNull();
	});

	it("代码块里的“# 注释”不当作标题删掉", async () => {
		const payload = leafPayload();
		payload.section_composed_markdowns["1.1"].blocks = [
			{
				type: "markdown",
				markdown: "先看代码。\n\n```\n# 关键：这里开始循环\nloop()\n```",
			},
		];
		fetchLeafCourseMock.mockResolvedValue(payload);
		renderLeaf("/leaf/year_3_course_1?section_id=1.1");
		expect(await screen.findByText(/# 关键：这里开始循环/)).toBeTruthy();
	});

	it("shows retry entry only for the failed section and keeps other composed sections intact", async () => {
		fetchLeafCourseMock.mockResolvedValue(
			leafPayload({
				sections: [
					{
						section_id: "1",
						parent_section_id: null,
						depth: 1,
						title: "第一章：需求拆解",
						order_index: 1,
						description: "确认边界",
						key_knowledge_points: ["边界"],
						source_textbook_id: "textbook-rag",
						source_textbook_title: "AI 应用开发项目教程",
						source_section_ids: ["2.1"],
						source_section_titles: ["知识库问答边界"],
						source_content_chars: 2400,
					},
					{
						section_id: "1.1",
						parent_section_id: "1",
						depth: 2,
						title: "失败章节",
						order_index: 2,
						description: "生成失败",
						key_knowledge_points: ["失败"],
						source_textbook_id: "textbook-rag",
						source_textbook_title: "AI 应用开发项目教程",
						source_section_ids: ["2.1"],
						source_section_titles: ["知识库问答边界"],
						source_content_chars: 2400,
					},
				],
				section_composed_markdowns: {
					"1": {
						section_id: "1",
						parent_section_id: null,
						title: "第一章：需求拆解",
						markdown: "# 第一章：需求拆解\n\n既有内容",
						generated_at: "2026-06-06T00:00:00Z",
						blocks: [
							{ type: "markdown", markdown: "# 第一章：需求拆解\n\n既有内容" },
						],
					},
				},
				section_resource_errors: {
					"1.1": {
						section_id: "1.1",
						phase: "markdown",
						message: "课程资源生成失败：Markdown 文档未生成，请稍后重试。",
						retryable: true,
						updated_at: "2026-06-06T00:00:00Z",
					},
				},
				section_progress: {
					"1.1": {
						markdown: "failed",
						video: null,
						animation: null,
						compose: null,
					},
				},
				first_generatable_chapter_id: "1",
			}),
		);
		const stream = stubGenerationStream();

		renderLeaf("/leaf/year_3_course_1?section_id=1.1");

		const retry = await screen.findByRole("button", {
			name: "重试未完成的小节",
		});
		expect(
			screen.getByText("课程资源生成失败：Markdown 文档未生成，请稍后重试。"),
		).toBeTruthy();
		expect(screen.queryByText("让 AI 生成本章内容")).toBeNull();
		fireEvent.click(retry);
		await waitFor(() => expect(stream.request()).not.toBeNull());
		expect(JSON.parse(String(stream.request()?.init.body))).toEqual({
			mode: "generate",
		});
		expect(openWithMessageMock).not.toHaveBeenCalled();
	});
});

describe("LeafPage 窄屏章节导航", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		cleanup();
	});

	function stubNarrowScreen() {
		vi.stubGlobal(
			"matchMedia",
			vi.fn((query: string) => ({
				matches: query === "(max-width: 767px)",
				media: query,
				onchange: null,
				addEventListener: vi.fn(),
				removeEventListener: vi.fn(),
				addListener: vi.fn(),
				removeListener: vi.fn(),
				dispatchEvent: vi.fn(),
			})),
		);
	}

	it("手机上章节导航默认收起成抽屉，展开后选章节会收起并切到该章节", async () => {
		stubNarrowScreen();
		const base = leafPayload();
		fetchLeafCourseMock.mockResolvedValue(
			leafPayload({
				sections: [
					...base.sections,
					{
						...base.sections[1],
						section_id: "1.2",
						title: "实践",
						order_index: 3,
					},
				],
				chapter_progress: [{ chapter_id: "1", state: "available" }],
				section_progress: {},
			}),
		);
		renderLeaf();

		expect(await findSelectedLeafHeading("1.1 学习目标")).toBeTruthy();
		expect(screen.queryByLabelText("收起章节导航")).toBeNull();

		const entry = screen.getAllByRole("button", { name: "本章目录" })[0];
		entry.focus();
		fireEvent.click(entry);
		expect(await screen.findByLabelText("收起章节导航")).toBeTruthy();
		fireEvent.keyDown(window, { key: "Escape" });
		await waitFor(() =>
			expect(screen.queryByLabelText("收起章节导航")).toBeNull(),
		);
		expect(document.activeElement).toBe(entry);
		fireEvent.click(entry);
		const card = (await screen.findAllByRole("button")).find((button) =>
			button.textContent?.includes("实践"),
		);
		if (!card) throw new Error("drawer should list the chapter");
		fireEvent.click(card);
		await waitFor(() =>
			expect(screen.queryByLabelText("收起章节导航")).toBeNull(),
		);
		expect(await findSelectedLeafHeading("1.2 实践")).toBeTruthy();
		expect(
			screen.getByRole("navigation", { name: "本章小节" }).textContent,
		).toContain("第一章测验 ›");
	});

	it("手机上没有大纲时不用打开抽屉，正文里就能发起生成大纲", async () => {
		stubNarrowScreen();
		const base = leafPayload();
		fetchLeafCourseMock.mockResolvedValue(
			leafPayload({
				course: {
					...(base.course as Record<string, unknown>),
					has_outline: false,
				},
				outline: null,
				sections: [],
				section_composed_markdowns: {},
				first_generatable_chapter_id: "1",
			}),
		);
		renderLeaf();

		await waitFor(() => expect(outlineButton()).toBeTruthy());
		fireEvent.click(outlineButton() as HTMLElement);

		expect(openWithMessageMock).toHaveBeenCalledWith(
			buildCourseOutlineDraft("AI Agent 开发", "year_3_course_1"),
		);
		// 抽屉里只说明章节会列在哪里，不再放第二个同名按钮。
		expect(document.querySelector(".leaf-outline-draft-button")).toBeNull();
	});
});
