import "fake-indexeddb/auto";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ForestSubmissionError } from "../../api/forest";
import { AuthProvider } from "../../contexts/AuthContext";
import type {
	ForestAttempt,
	ForestQuiz,
	ForestQuizSession,
	ForestSubmitStreamEvent,
} from "../../types/forest";
import { ForestQuizPage } from "./ForestQuizPage";

const fetchForestQuizSessionMock = vi.fn();
const generateForestQuizMock = vi.fn();
const submitForestQuizAttemptStreamMock = vi.fn();
const streamForestAiMock = vi.fn();

vi.mock("../../api/forest", async () => ({
	...(await vi.importActual<typeof import("../../api/forest")>(
		"../../api/forest",
	)),
	fetchForestQuizSession: (...args: unknown[]) =>
		fetchForestQuizSessionMock(...args),
	generateForestQuiz: (...args: unknown[]) => generateForestQuizMock(...args),
	submitForestQuizAttemptStream: (...args: unknown[]) =>
		submitForestQuizAttemptStreamMock(...args),
	streamForestAi: (...args: unknown[]) => streamForestAiMock(...args),
}));

beforeEach(() => {
	fetchForestQuizSessionMock.mockReset();
	generateForestQuizMock.mockReset();
	submitForestQuizAttemptStreamMock.mockReset();
	streamForestAiMock.mockReset();
});

afterEach(() => {
	cleanup();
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

function forestSession(
	overrides: Partial<ForestQuizSession> = {},
): ForestQuizSession {
	return {
		course: {
			course_node_id: "year_3_course_2",
			grade_id: "year_3",
			course_or_chapter_theme: "AI Agent 开发",
			course_goal: "完成 AI Agent 开发",
			status: "current",
			has_outline: true,
		},
		chapter: {
			section_id: "1",
			parent_section_id: null,
			depth: 1,
			title: "第一章：需求拆解",
			order_index: 1,
			description: "确认边界",
			key_knowledge_points: ["边界"],
		},
		quiz: null,
		latest_attempt: null,
		progress: {
			course_node_id: "year_3_course_2",
			chapter_id: "1",
			state: "available",
			best_score: 0,
			latest_attempt_id: null,
			passed_at: null,
			updated_at: "2026-06-09T00:00:00Z",
		},
		next_unlocked_chapter_id: null,
		next_course_id: null,
		...overrides,
	};
}

function ForestCatalogProbe() {
	const location = useLocation();
	return <p data-testid="forest-catalog">{location.search}</p>;
}

function renderForest(initialPath = "/forest/year_3_course_2?chapter_id=1") {
	stubAuth();
	return render(
		<AuthProvider>
			<MemoryRouter initialEntries={[initialPath]}>
				<Routes>
					<Route path="/forest/:courseNodeId" element={<ForestQuizPage />} />
					<Route path="/forest" element={<ForestCatalogProbe />} />
				</Routes>
			</MemoryRouter>
		</AuthProvider>,
	);
}

const oldQuiz: ForestQuiz = {
	quiz_id: "quiz_retake",
	quiz_version: "a".repeat(64),
	course_node_id: "year_3_course_2",
	chapter_id: "1",
	status: "ready",
	generation_error: "",
	created_at: "",
	updated_at: "",
	questions: ["q1", "q2"].map((question_id) => ({
		question_id,
		type: "single_choice",
		prompt: `旧题 ${question_id}`,
		options: [{ option_id: "A", text: "旧题选项" }],
		starter_code: "",
		image_prompt: "",
		points: 50,
	})),
};
const newQuiz: ForestQuiz = {
	...oldQuiz,
	quiz_version: "b".repeat(64),
	questions: [{ ...oldQuiz.questions[1], prompt: "新题 q2" }],
};
const oldAttempt: ForestAttempt = {
	quiz_id: oldQuiz.quiz_id,
	quiz_version: oldQuiz.quiz_version,
	attempt_id: "attempt_retake",
	score: 75,
	passed: true,
	answers: { q1: "A", q2: "A" },
	grading_result: {
		summary: "上次批改正文",
		question_results: [{ question_id: "q2", score: 25, max_score: 50 }],
	},
	created_at: "",
};

function mockRetakeSubmission(attempt = oldAttempt) {
	submitForestQuizAttemptStreamMock.mockImplementation(
		async (
			_token: string,
			_quizId: string,
			_payload: unknown,
			onEvent: (event: ForestSubmitStreamEvent) => void,
		) => {
			onEvent({
				event: "done",
				doneData: {
					attempt,
					weaknesses: [],
					canopy_overview: {
						courses: [],
						active_rate: 0,
						completed_count: 1,
						avg_score: 75,
						quiz_attempts: 1,
						growth_stage: 1,
						milestones: [],
					},
					passing_score: 70,
					next_unlocked_chapter_id: null,
					next_course_id: null,
					next_chapter: null,
				},
			});
		},
	);
}

describe("ForestQuizPage", () => {
	it("没带章节时回到章节测验目录并选中这门课", async () => {
		renderForest("/forest/year_3_course_2");

		expect((await screen.findByTestId("forest-catalog")).textContent).toBe(
			"?course=year_3_course_2",
		);
		expect(fetchForestQuizSessionMock).not.toHaveBeenCalled();
	});

	it("generates quiz, submits answers, and streams Forest AI analysis", async () => {
		fetchForestQuizSessionMock.mockResolvedValue(forestSession());
		generateForestQuizMock.mockResolvedValue({
			quiz_id: "quiz_1",
			quiz_version: "a".repeat(64),
			course_node_id: "year_3_course_2",
			chapter_id: "1",
			status: "ready",
			generation_error: "",
			created_at: "2026-06-09T00:00:00Z",
			updated_at: "2026-06-09T00:00:00Z",
			questions: [
				{
					question_id: "q1",
					type: "single_choice",
					prompt: "本章首要目标是什么？",
					options: [{ option_id: "A", text: "确认边界" }],
					starter_code: "",
					image_prompt: "",
					points: 100,
				},
			],
		});
		submitForestQuizAttemptStreamMock.mockImplementation(
			async (
				_token: string,
				_quizId: string,
				_payload: unknown,
				onEvent: (event: ForestSubmitStreamEvent) => void,
			) => {
				onEvent({ event: "status", phase: "grading", message: "正在判题…" });
				onEvent({
					event: "done",
					doneData: {
						attempt: {
							attempt_id: "attempt_1",
							quiz_id: "quiz_1",
							quiz_version: "a".repeat(64),
							score: 72,
							passed: true,
							answers: { q1: "A" },
							grading_result: {
								score: 72,
								passed: true,
								question_results: [],
								summary: "已经通过。",
							},
							created_at: "2026-06-09T00:00:00Z",
						},
						weaknesses: [],
						canopy_overview: {
							courses: [],
							active_rate: 50,
							completed_count: 1,

							avg_score: 72,
							quiz_attempts: 3,
							growth_stage: 2,

							milestones: [],
						},
						next_unlocked_chapter_id: "2",
						next_course_id: null,
					},
				});
			},
		);
		streamForestAiMock.mockImplementation(
			async (_token, _context, _message, onEvent) => {
				onEvent({ event: "forest_ai_text_chunk", chunk: "先看题干，" });
				onEvent({ event: "forest_ai_text_chunk", chunk: "再看答案。" });
				onEvent({ event: "forest_ai_completed", message: "completed" });
			},
		);

		renderForest();

		// 还没有题目时，AI 助教面板先说明题目生成后能帮什么，不空着
		expect(
			await screen.findByText(/题目生成后，可以向 AI 助教询问/),
		).toBeTruthy();
		fireEvent.click(await screen.findByRole("button", { name: "生成测验" }));
		await screen.findByRole("heading", {
			name: "本章首要目标是什么？",
			level: 2,
		});
		fireEvent.click(screen.getByLabelText("确认边界"));
		const submitButton = screen.getByRole("button", {
			name: "提交测验",
		}) as HTMLButtonElement;
		await waitFor(() => expect(submitButton.disabled).toBe(false));
		fireEvent.click(submitButton);

		await waitFor(() =>
			expect(submitForestQuizAttemptStreamMock).toHaveBeenCalledWith(
				"token-1",
				"quiz_1",
				expect.objectContaining({
					answers: { q1: "A" },
					client_submission_id: expect.any(String),
					quiz_version: "a".repeat(64),
				}),
				expect.any(Function),
			),
		);
		// Overlay should appear with score
		await waitFor(() => expect(screen.getByText("72")).toBeTruthy());
		await waitFor(() => expect(streamForestAiMock).toHaveBeenCalled());
		// The automatic explanation carries the whole graded attempt, not a slice.
		const [, context, message] = streamForestAiMock.mock.calls[0];
		expect(message).toContain("判题结果");
		expect(context).toMatchObject({
			quiz_id: "quiz_1",
			question_id: "q1",
			answer: "A",
			grading_result: { score: 72, summary: "已经通过。" },
		});
	});

	it("keeps the submitted quiz order while retaking and moves focus to the new prompt", async () => {
		fetchForestQuizSessionMock.mockResolvedValue(
			forestSession({ quiz: oldQuiz, latest_attempt: oldAttempt }),
		);
		mockRetakeSubmission();
		let finishGeneration: (quiz: ForestQuiz) => void = () => {};
		generateForestQuizMock.mockReturnValue(
			new Promise<ForestQuiz>((resolve) => {
				finishGeneration = resolve;
			}),
		);
		renderForest();

		const submit = await screen.findByRole<HTMLButtonElement>("button", {
			name: "提交测验",
		});
		await waitFor(() => expect(submit.disabled).toBe(false));
		submit.focus();
		fireEvent.click(submit);
		const dialog = await screen.findByRole("dialog", { name: "测验结果" });
		const retake = within(dialog).getByRole("button", { name: "换一套题重测" });
		retake.focus();
		fireEvent.click(retake);
		expect(document.activeElement?.textContent).toBe("正在出题");
		expect(submit.isConnected).toBe(false);
		expect(screen.getByText("上次 75 分 · 已通过")).toBeTruthy();

		await act(async () => finishGeneration(newQuiz));
		const prompt = await screen.findByRole("heading", { name: "新题 q2" });
		expect(document.activeElement).toBe(prompt);
		const review = screen.getByText("上次 75 分 · 已通过").parentElement;
		if (!review) throw new Error("缺少上次批改");
		expect(within(review).getByText("第 2 题")).toBeTruthy();
		expect(within(review).queryByText("第 1 题")).toBeNull();
		expect(within(review).getByText("上次批改正文")).toBeTruthy();
		expect(
			screen.getByRole<HTMLInputElement>("radio", { name: "旧题选项" }).checked,
		).toBe(false);
	});

	it("shows only the score and feedback after reload when the submitted prompts are unavailable", async () => {
		fetchForestQuizSessionMock.mockResolvedValue(
			forestSession({ quiz: newQuiz, latest_attempt: oldAttempt }),
		);
		renderForest("/forest/year_3_course_2?chapter_id=1&review=1");

		const headline = await screen.findByText("上次 75 分 · 已通过");
		const review = headline.parentElement;
		if (!review) throw new Error("缺少上次批改");
		expect(within(review).getByText("上次批改正文")).toBeTruthy();
		expect(within(review).queryByRole("listitem")).toBeNull();
		expect(
			screen.getByRole<HTMLInputElement>("radio", { name: "旧题选项" }).checked,
		).toBe(false);

		const message = await screen.findByPlaceholderText("向 AI 助教追问…");
		fireEvent.change(message, { target: { value: "请给我一个提示" } });
		fireEvent.click(screen.getByRole("button", { name: "发送" }));
		expect(streamForestAiMock).toHaveBeenCalledWith(
			"token-1",
			expect.objectContaining({
				quiz_id: null,
				question: expect.objectContaining({ prompt: "新题 q2" }),
				grading_result: null,
			}),
			"请给我一个提示",
			expect.any(Function),
			null,
		);
	});

	it("allows user to send custom follow-up message with handwriting canvas drawing", async () => {
		HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue({
			scale: vi.fn(),
			beginPath: vi.fn(),
			moveTo: vi.fn(),
			lineTo: vi.fn(),
			stroke: vi.fn(),
			clearRect: vi.fn(),
		});
		HTMLCanvasElement.prototype.toDataURL = vi
			.fn()
			.mockReturnValue("data:image/png;base64,drawingdata");

		fetchForestQuizSessionMock.mockResolvedValue(
			forestSession({
				quiz: {
					quiz_id: "quiz_1",
					quiz_version: "a".repeat(64),
					course_node_id: "year_3_course_2",
					chapter_id: "1",
					status: "ready",
					generation_error: "",
					created_at: "2026-06-09T00:00:00Z",
					updated_at: "2026-06-09T00:00:00Z",
					questions: [
						{
							question_id: "q1",
							type: "single_choice",
							prompt: "本章首要目标是什么？",
							options: [{ option_id: "A", text: "确认边界" }],
							starter_code: "",
							image_prompt: "",
							points: 100,
						},
					],
				},
			}),
		);

		streamForestAiMock.mockImplementation(
			async (_token, _context, message, onEvent) => {
				onEvent({
					event: "forest_ai_text_chunk",
					chunk: `解析自定义问题：${message}`,
				});
				onEvent({ event: "forest_ai_completed", message: "completed" });
			},
		);

		renderForest();

		const textarea = await screen.findByPlaceholderText("向 AI 助教追问…");
		const penButton = screen.getByTitle("手写画板");
		fireEvent.click(penButton);

		expect(screen.getByText("手写笔记/草图")).toBeTruthy();

		const saveButton = screen.getByRole("button", { name: "确认导出" });
		fireEvent.click(saveButton);

		await waitFor(() => expect(screen.queryByText("手写笔记/草图")).toBeNull());
		expect(screen.getByAltText("预览")).toBeTruthy();

		fireEvent.change(textarea, {
			target: { value: "为什么这里的A是正确答案？" },
		});

		const sendButton = screen.getByRole("button", { name: "发送" });
		fireEvent.click(sendButton);

		await waitFor(() => {
			expect(streamForestAiMock).toHaveBeenCalledWith(
				"token-1",
				expect.any(Object),
				"为什么这里的A是正确答案？",
				expect.any(Function),
				"data:image/png;base64,drawingdata",
			);
		});

		await waitFor(() => {
			expect(
				screen.getByText("解析自定义问题：为什么这里的A是正确答案？"),
			).toBeTruthy();
		});
	});

	it("restores a multiline short answer draft, submits it, and shows it on review", async () => {
		const quiz: ForestQuiz = {
			...newQuiz,
			quiz_id: "quiz_short_answer",
			questions: [
				{
					...newQuiz.questions[0],
					type: "short_answer",
					options: [],
					prompt: "比较两种观点",
				},
			],
		};
		const answer = "第一段论据。\n第二段结论。";
		const attempt = {
			...oldAttempt,
			quiz_id: quiz.quiz_id,
			quiz_version: quiz.quiz_version,
			answers: { q2: answer },
			grading_result: { summary: "简答批改结果" },
		};
		fetchForestQuizSessionMock.mockResolvedValue(forestSession({ quiz }));
		mockRetakeSubmission(attempt);
		streamForestAiMock.mockResolvedValue(undefined);
		const draftView = renderForest();
		const field = await screen.findByRole<HTMLTextAreaElement>("textbox", {
			name: "简答答案",
		});
		await waitFor(() => expect(field.disabled).toBe(false));
		fireEvent.change(field, { target: { value: answer } });
		await screen.findByText(/已保存到本机/);
		draftView.unmount();

		const restoredView = renderForest();
		const restored = await screen.findByRole<HTMLTextAreaElement>("textbox", {
			name: "简答答案",
		});
		await waitFor(() => expect(restored.value).toBe(answer));
		fireEvent.click(screen.getByRole("button", { name: "提交测验" }));
		await waitFor(() =>
			expect(submitForestQuizAttemptStreamMock).toHaveBeenCalledWith(
				"token-1",
				quiz.quiz_id,
				expect.objectContaining({ answers: { q2: answer } }),
				expect.any(Function),
			),
		);
		await screen.findByRole("dialog", { name: "测验结果" });
		restoredView.unmount();

		fetchForestQuizSessionMock.mockResolvedValue(
			forestSession({ quiz, latest_attempt: attempt }),
		);
		renderForest();
		const reviewed = await screen.findByRole<HTMLTextAreaElement>("textbox", {
			name: "简答答案",
		});
		await waitFor(() => expect(reviewed.value).toBe(answer));
		await screen.findByText("简答批改结果");
	});

	it("links to model configuration when generation reports a capability mismatch", async () => {
		fetchForestQuizSessionMock.mockResolvedValue(forestSession());
		generateForestQuizMock.mockRejectedValue(
			new ForestSubmissionError(
				"模型能力不匹配",
				422,
				"MODEL_CAPABILITY_MISMATCH",
			),
		);
		renderForest();
		fireEvent.click(await screen.findByRole("button", { name: "生成测验" }));
		expect(
			await screen.findByRole("link", { name: "去配置模型" }),
		).toBeTruthy();
	});

	it("keeps the real rejection message when grading is refused before saving (428)", async () => {
		fetchForestQuizSessionMock.mockResolvedValue(forestSession());
		generateForestQuizMock.mockResolvedValue({
			// 草稿按测验隔离：前面的用例用 quiz_1 提交过，它们排队中的草稿写入在高负载下
			// 可能晚于清理才落盘，留下“待确认提交”把这里的作答区锁住。
			quiz_id: "quiz_428",
			quiz_version: "a".repeat(64),
			course_node_id: "year_3_course_2",
			chapter_id: "1",
			status: "ready",
			generation_error: "",
			created_at: "2026-06-09T00:00:00Z",
			updated_at: "2026-06-09T00:00:00Z",
			questions: [
				{
					question_id: "q1",
					type: "single_choice",
					prompt: "本章首要目标是什么？",
					options: [{ option_id: "A", text: "确认边界" }],
					starter_code: "",
					image_prompt: "",
					points: 100,
				},
			],
		});
		submitForestQuizAttemptStreamMock.mockImplementation(async () => {
			throw new ForestSubmissionError(
				"尚未配置可用的视觉模型，请先前往“模型配置”完成设置。",
				428,
				"MODEL_NOT_CONFIGURED",
			);
		});

		renderForest();
		fireEvent.click(await screen.findByRole("button", { name: "生成测验" }));
		await screen.findByRole("heading", {
			name: "本章首要目标是什么？",
			level: 2,
		});
		const option = screen.getByLabelText("确认边界") as HTMLInputElement;
		// The answer fieldset stays disabled until the local draft finished loading.
		await waitFor(() => expect(option.disabled).toBe(false), { timeout: 5000 });
		fireEvent.click(option);
		const submitButton = screen.getByRole("button", {
			name: "提交测验",
		}) as HTMLButtonElement;
		await waitFor(() => expect(submitButton.disabled).toBe(false), {
			timeout: 5000,
		});
		fireEvent.click(submitButton);

		await screen.findByText(/尚未配置可用的视觉模型/);
		expect(screen.getByRole("link", { name: "去配置模型" })).toBeTruthy();
		expect(screen.queryByText(/尚未确认本次提交是否保存/)).toBeNull();
	}, 15_000); // 内部两段等待各允许 5s，整条测试的上限要容得下它们
});
