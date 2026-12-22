import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { useEffect } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	AiWidgetProvider,
	useAiWidget,
} from "../../../contexts/AiWidgetContext";
import { AuthProvider, useAuth } from "../../../contexts/AuthContext";
import { readUnsentMessage } from "../../../lib/unsentMessage";
import { LEAF_DATA_CHANGED_EVENT } from "../../../pages/leaf/leafDataEvents";
import { seedAuth } from "../../../test/modelConfigHarness";
import { AiGreetingInput } from "../AiGreetingInput";

const mocks = vi.hoisted(() => ({
	dashboard: vi.fn(),
	draft: vi.fn(),
}));
vi.mock("../../../api/profile", () => ({
	fetchProfileDashboard: () =>
		mocks.dashboard() ?? Promise.reject(new Error("no dashboard")),
}));
vi.mock("../../../api/studentState", () => ({
	fetchPendingDraft: () => mocks.draft() ?? Promise.resolve(null),
}));

const encoder = new TextEncoder();
const frame = (event: string, data: object) =>
	`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
const started = frame("session_started", { session_id: "s-1" });
const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), { status });

interface ChatStub {
	messages: { body: { message: string }; signal: AbortSignal }[];
}

/** 对话接口：/start 给会话号，/message 依次返回排好的流，其余会话读取返回空会话。 */
function stubChat(replies: (string | (() => Response))[]): ChatStub {
	const stub: ChatStub = { messages: [] };
	vi.stubGlobal(
		"fetch",
		vi.fn(async (url: string, init?: RequestInit) => {
			if (url.endsWith("/api/chat/start"))
				return json({
					session_id: "s-1",
					reply_text: "",
					profile: null,
					year_learning_paths: null,
					course_knowledge: null,
				});
			if (url.endsWith("/api/chat/message")) {
				stub.messages.push({
					body: JSON.parse(String(init?.body)),
					signal: init?.signal as AbortSignal,
				});
				const reply = replies.shift();
				if (typeof reply === "function") return reply();
				return new Response(reply ?? "", { status: 200 });
			}
			if (url.includes("/api/chat/sessions/")) {
				const sessionId = url.split("/").pop();
				return json({
					session_id: sessionId,
					user_uid: "uid-student",
					messages: [
						{ type: "ai", data: { content: `来自会话 ${sessionId} 的草案` } },
					],
					profile: null,
					year_learning_paths: null,
					course_knowledge: null,
					updated_at: "2026-12-01T00:00:00Z",
				});
			}
			return json({ detail: "Not Found" }, 404);
		}),
	);
	return stub;
}

function OpenChat() {
	const { user } = useAuth();
	const { setWidgetState } = useAiWidget();
	useEffect(() => setWidgetState("EXPANDED"), [setWidgetState]);
	return user ? <AiGreetingInput key={user.uid} /> : null;
}

function renderChat() {
	return render(
		<MemoryRouter>
			<AuthProvider>
				<AiWidgetProvider>
					<OpenChat />
				</AiWidgetProvider>
			</AuthProvider>
		</MemoryRouter>,
	);
}

const input = () =>
	screen.getByLabelText<HTMLTextAreaElement>("发送给 AI 的消息");

async function say(text: string) {
	await screen.findByLabelText("发送给 AI 的消息");
	fireEvent.change(input(), { target: { value: text } });
	fireEvent.click(screen.getByLabelText("发送消息"));
}

beforeEach(() => {
	seedAuth("student");
	window.sessionStorage.clear();
	window.history.replaceState({}, "", "/sprout");
});
afterEach(() => {
	cleanup();
	mocks.dashboard.mockReset();
	mocks.draft.mockReset();
	vi.unstubAllGlobals();
	window.history.replaceState({}, "", "/");
});

describe("对话流中断", () => {
	it("回复途中可以停止：断开请求、保留已收到的内容，并能重新回答", async () => {
		const open = () =>
			new Response(
				new ReadableStream({
					start(controller) {
						controller.enqueue(
							encoder.encode(
								started +
									frame("text_chunk", { chunk: "先看体温。\n\n再看脉搏" }),
							),
						);
					},
				}),
			);
		const chat = stubChat([open, open]);
		renderChat();
		await say("讲讲护理评估");
		expect(await screen.findByText("先看体温。")).toBeTruthy();

		fireEvent.click(screen.getByRole("button", { name: "停止回复" }));

		expect(await screen.findByText("已停止，这条回复不完整。")).toBeTruthy();
		expect(chat.messages[0]?.signal.aborted).toBe(true);
		expect(screen.getByText("再看脉搏")).toBeTruthy();
		expect(input().disabled).toBe(false);

		fireEvent.click(screen.getByRole("button", { name: "重新回答" }));
		await waitFor(() => expect(chat.messages).toHaveLength(2));
		expect(chat.messages[1]?.body.message).toBe("讲讲护理评估");
	});

	it("流关闭却没有完成事件：按失败处理，输入框恢复，可以重试", async () => {
		const chat = stubChat([
			started + frame("text_chunk", { chunk: "讲到一半" }),
			started,
		]);
		renderChat();
		await say("讲讲史料辨析");

		expect(await screen.findByText(/回复没有传完/)).toBeTruthy();
		expect(input().disabled).toBe(false);
		fireEvent.click(screen.getByRole("button", { name: "重试" }));
		await waitFor(() => expect(chat.messages).toHaveLength(2));
	});
});

describe("大纲生成后的刷新", () => {
	it("按网关的 course_ids 逐门通知，不只通知当前课程", async () => {
		const fixture = readFileSync(
			resolve(process.cwd(), "../contracts/sse/chat-outline-batch.jsonl"),
			"utf8",
		)
			.trim()
			.split("\n")
			.map((line) => JSON.parse(line) as { event: string; data: object })
			.map(({ event, data }) => frame(event, data))
			.join("");
		stubChat([fixture]);
		const changed: string[] = [];
		const listener = (event: Event) =>
			changed.push(
				(event as CustomEvent<{ courseId: string }>).detail.courseId,
			);
		window.addEventListener(LEAF_DATA_CHANGED_EVENT, listener);
		renderChat();
		await say("生成本学年所有课程的大纲");
		await screen.findByText(/本年级 2 门课程的章节大纲已生成/);
		window.removeEventListener(LEAF_DATA_CHANGED_EVENT, listener);
		expect(changed).toEqual(["year_3_course_1", "year_3_course_2"]);
	});
});

describe("还没配置模型", () => {
	const notConfigured = () =>
		json(
			{ detail: "尚未配置可用的个人模型", error_code: "MODEL_NOT_CONFIGURED" },
			428,
		);

	it("没发出的消息撤回输入框，离开再回来仍在", async () => {
		stubChat([notConfigured]);
		const first = renderChat();
		await say("我是大一护理专业");

		const link = await screen.findByRole("link", { name: "去配置模型" });
		expect(input().value).toBe("我是大一护理专业");
		// 只剩输入框里这一份，对话里没有一条“失败”的消息。
		expect(
			screen.queryByText("我是大一护理专业", { selector: "p" }),
		).toBeNull();
		expect(link.getAttribute("href")).toBe(
			"/settings/models?return=%2Fsprout%3Fsession_id%3Ds-1",
		);
		first.unmount();

		expect(readUnsentMessage("uid-student")).toMatchObject({
			text: "我是大一护理专业",
			returnTo: "/sprout?session_id=s-1",
		});
		expect(readUnsentMessage("another-user")).toBeNull();
		renderChat();
		await screen.findByLabelText("发送给 AI 的消息");
		expect(input().value).toBe("我是大一护理专业");
	});

	it("发送成功后不再保留", async () => {
		stubChat([
			notConfigured,
			started +
				frame("message_completed", { full_text: "收到" }) +
				frame("session_completed", { session_id: "s-1", has_profile: false }),
		]);
		renderChat();
		await say("我学历史");
		await screen.findByRole("link", { name: "去配置模型" });
		fireEvent.click(screen.getByLabelText("发送消息"));
		await screen.findByText("收到");
		expect(readUnsentMessage("uid-student")).toBeNull();
	});
});

describe("未完成的课程草案", () => {
	it("新对话里可以继续之前的草案，打开它所在的会话", async () => {
		mocks.draft.mockReturnValue(
			Promise.resolve({
				sessionId: "s-draft",
				status: "draft",
				gradeName: "大二",
				courseTitles: ["中国古代史", "史学概论"],
			}),
		);
		stubChat([]);
		renderChat();
		fireEvent.click(
			await screen.findByRole("button", { name: "继续确认课程草案" }),
		);
		expect(await screen.findByText("来自会话 s-draft 的草案")).toBeTruthy();
		expect(window.location.search).toBe("?session_id=s-draft");
		expect(
			screen.queryByRole("button", { name: "继续确认课程草案" }),
		).toBeNull();
	});
});
