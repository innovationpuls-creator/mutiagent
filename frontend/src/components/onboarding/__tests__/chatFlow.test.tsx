import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
	act,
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
import {
	hasUnsentContent,
	readUnsentMessage,
	saveUnsentMessage,
} from "../../../lib/unsentMessage";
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
	messages: {
		body: { message: string; session_id: string; turn_id?: string };
		signal: AbortSignal;
	}[];
	starts: number;
	sessionReads: string[];
}

/** 对话接口：/start 给会话号，/message 依次返回排好的流，其余会话读取返回空会话。 */
function stubChat(
	replies: (string | (() => Response | Promise<Response>))[],
	readSession: (id: string) => Promise<Response | undefined> | undefined = () =>
		undefined,
): ChatStub {
	const stub: ChatStub = { messages: [], starts: 0, sessionReads: [] };
	vi.stubGlobal(
		"fetch",
		vi.fn(async (url: string, init?: RequestInit) => {
			if (url.endsWith("/api/chat/start")) {
				stub.starts += 1;
				return json({
					session_id: "s-1",
					reply_text: "",
					profile: null,
					year_learning_paths: null,
					course_knowledge: null,
				});
			}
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
				const sessionId = url.split("/").pop() ?? "";
				stub.sessionReads.push(sessionId);
				const custom = await readSession(sessionId);
				if (custom) return custom;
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

let widget = {} as ReturnType<typeof useAiWidget>;
let auth = {} as ReturnType<typeof useAuth>;

function OpenChat({ onPage = true }: { onPage?: boolean }) {
	const currentAuth = useAuth();
	const currentWidget = useAiWidget();
	auth = currentAuth;
	widget = currentWidget;
	const { user } = currentAuth;
	const { setWidgetState } = currentWidget;
	// biome-ignore lint/correctness/useExhaustiveDependencies: 换账号后对话框会收起，这里重新展开
	useEffect(() => setWidgetState("EXPANDED"), [setWidgetState, user?.uid]);
	return user && onPage ? <AiGreetingInput key={user.uid} /> : null;
}

/** onPage=false：到了不显示助手的页面，只有对话框卸载，登录环境还在。 */
const chatTree = (onPage = true) => (
	<MemoryRouter>
		<AuthProvider>
			<AiWidgetProvider>
				<OpenChat onPage={onPage} />
			</AiWidgetProvider>
		</AuthProvider>
	</MemoryRouter>
);

function renderChat() {
	return render(chatTree());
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

describe("没发出的内容", () => {
	const collapse = () =>
		fireEvent.click(screen.getByRole("button", { name: "收起 AI 对话" }));

	it("写了文字后收起对话，仍算有未发内容；清空后不算", async () => {
		stubChat([]);
		renderChat();
		await screen.findByLabelText("发送给 AI 的消息");
		expect(hasUnsentContent()).toBe(false);
		fireEvent.change(input(), { target: { value: "写到一半" } });
		collapse();
		expect(screen.queryByLabelText("发送给 AI 的消息")).toBeNull();
		expect(hasUnsentContent()).toBe(true);

		act(() => widget.setWidgetState("EXPANDED"));
		fireEvent.change(input(), { target: { value: "" } });
		expect(hasUnsentContent()).toBe(false);
	});

	it("只有图片也算；对话框卸载后不再算", async () => {
		saveUnsentMessage("uid-student", {
			text: "",
			image: "data:image/png;base64,AA==",
			returnTo: "/sprout",
		});
		stubChat([]);
		const view = renderChat();
		await screen.findByAltText("Preview");
		expect(hasUnsentContent()).toBe(true);
		collapse();
		expect(hasUnsentContent()).toBe(true);
		view.unmount();
		expect(hasUnsentContent()).toBe(false);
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

/** 一条一直开着的回复：由测试决定什么时候送下一帧。 */
function openStream(first: string) {
	let push: (text: string) => void = () => {};
	const reply = () =>
		new Response(
			new ReadableStream({
				start(controller) {
					push = (text) => {
						try {
							controller.enqueue(encoder.encode(text));
						} catch {
							// 已经被中止的流：送不进去就是送不进去。
						}
					};
					push(first);
				},
			}),
		);
	return { reply, push: (text: string) => push(text) };
}

const type = (value: string) =>
	fireEvent.change(input(), { target: { value } });

describe("打开已有会话", () => {
	const recovered = (id: string) =>
		json({
			session_id: id,
			user_uid: "uid-student",
			messages: [{ type: "ai", data: { content: "课程草案在这里" } }],
			profile: null,
			year_learning_paths: null,
			course_knowledge: null,
			updated_at: "2026-12-01T00:00:00Z",
		});

	it("读回来之前不能发送，写的内容留着；读完后发进这个会话", async () => {
		let answer: (response: Response) => void = () => {};
		const chat = stubChat(
			[started],
			() =>
				new Promise<Response>((resolve) => {
					answer = resolve;
				}),
		);
		renderChat();
		await screen.findByLabelText("发送给 AI 的消息");
		act(() => widget.openSession("s-draft"));
		await screen.findByText("正在读取对话…");
		type("确认");
		fireEvent.keyDown(input(), { key: "Enter" });
		fireEvent.submit(input().closest("form") as HTMLFormElement);
		expect(chat.messages).toHaveLength(0);
		expect(chat.starts).toBe(0);

		await act(async () => answer(recovered("s-draft")));
		await screen.findByText("课程草案在这里");
		expect(input().value).toBe("确认");
		fireEvent.click(screen.getByLabelText("发送消息"));
		await waitFor(() => expect(chat.messages).toHaveLength(1));
		expect(chat.messages[0]?.body.session_id).toBe("s-draft");
		expect(chat.starts).toBe(0);
	});

	it("没读到可以重新读取；也可以不等了，开始新对话", async () => {
		let ok = false;
		const chat = stubChat([started], async (id) =>
			ok ? recovered(id) : json({ detail: "服务暂不可用" }, 503),
		);
		renderChat();
		await screen.findByLabelText("发送给 AI 的消息");
		act(() => widget.openSession("s-draft"));
		await screen.findByText("对话读取失败。");
		expect(window.location.search).toBe("?session_id=s-draft");
		ok = true;
		fireEvent.click(screen.getByRole("button", { name: "重新读取" }));
		await screen.findByText("课程草案在这里");

		ok = false;
		act(() => widget.openSession("s-other"));
		fireEvent.click(await screen.findByRole("button", { name: "开始新对话" }));
		expect(window.location.search).toBe("");
		await say("换个话题");
		await waitFor(() => expect(chat.messages).toHaveLength(1));
		expect(chat.starts).toBe(1);
	});
});

describe("再次打开同一段会话", () => {
	const draft = {
		sessionId: "s-draft",
		status: "draft",
		gradeName: "大二",
		courseTitles: ["史学概论"],
	};

	it.each([
		["draft", "确认并生成学习路径", "可以，确认生成"],
		["risk_pending", "确认删除并继续", "确认删除并继续"],
		["risk_pending", "先不改", "先不改"],
	])("当前对话有待确认的草案（%s）时，点「%s」就能回复", async (status, name, sent) => {
		mocks.draft.mockReturnValue(Promise.resolve({ ...draft, status }));
		const chat = stubChat([openStream(started).reply]);
		window.history.replaceState({}, "", "/sprout?session_id=s-draft");
		renderChat();
		fireEvent.click(await screen.findByRole("button", { name }));
		await waitFor(() => expect(chat.messages).toHaveLength(1));
		expect(chat.messages[0]?.body.message).toBe(sent);
		// 回复进行中不能再点一次。
		expect(screen.queryByRole("button", { name })).toBeNull();
	});

	it("读取失败后点「继续确认课程草案」会重新读取", async () => {
		mocks.draft.mockReturnValue(Promise.resolve(draft));
		let ok = false;
		const chat = stubChat([], async () =>
			ok ? undefined : json({ detail: "服务暂不可用" }, 503),
		);
		window.history.replaceState({}, "", "/sprout?session_id=s-draft");
		renderChat();
		await screen.findByText("对话读取失败。");
		ok = true;
		fireEvent.click(
			await screen.findByRole("button", { name: "继续确认课程草案" }),
		);
		expect(await screen.findByText("来自会话 s-draft 的草案")).toBeTruthy();
		expect(chat.sessionReads).toEqual(["s-draft", "s-draft"]);
	});

	it("另一段还没读完就换回原来那段：重新读回来，不会停在空白对话", async () => {
		stubChat([], (id) =>
			id === "s-slow" ? new Promise<Response>(() => {}) : undefined,
		);
		renderChat();
		await screen.findByLabelText("发送给 AI 的消息");
		act(() => widget.openSession("s-first"));
		await screen.findByText("来自会话 s-first 的草案");
		act(() => widget.openSession("s-slow"));
		await screen.findByText("正在读取对话…");
		window.localStorage.removeItem("session-s-first");
		act(() => widget.openSession("s-first"));
		expect(await screen.findByText("来自会话 s-first 的草案")).toBeTruthy();
	});
});

describe("输入框里没发的内容", () => {
	it("页面填入的文字没改过就换成新的；改过就留着", async () => {
		stubChat([]);
		renderChat();
		await screen.findByLabelText("发送给 AI 的消息");
		act(() => widget.openWithDraft("把《史学概论》排进路径"));
		await waitFor(() => expect(input().value).toBe("把《史学概论》排进路径"));
		act(() => widget.openWithDraft("把《中国古代史》排进路径"));
		await waitFor(() => expect(input().value).toBe("把《中国古代史》排进路径"));
		type("把《中国古代史》排进路径，放到下学期");
		act(() => widget.openWithDraft("把《世界史》排进路径"));
		await waitFor(() => expect(widget.pendingMessage).toBeNull());
		expect(input().value).toBe("把《中国古代史》排进路径，放到下学期");
	});

	it("页面发来的指令不会清掉它", async () => {
		const chat = stubChat([started]);
		renderChat();
		await screen.findByLabelText("发送给 AI 的消息");
		type("我还没写完");
		act(() => widget.openWithMessage("生成课程大纲"));
		await waitFor(() => expect(chat.messages).toHaveLength(1));
		expect(chat.messages[0]?.body.message).toBe("生成课程大纲");
		expect(input().value).toBe("我还没写完");

		await screen.findByText(/回复没有传完/);
		act(() => widget.openWithDraft("帮我规划大二"));
		await waitFor(() => expect(widget.pendingMessage).toBeNull());
		expect(input().value).toBe("我还没写完");
	});

	it("重试上一条不会清掉它，指令没配置模型被撤回时也不会覆盖它", async () => {
		const chat = stubChat([
			started,
			() => json({ detail: "未配置", error_code: "MODEL_NOT_CONFIGURED" }, 428),
		]);
		renderChat();
		await say("讲讲史料辨析");
		const retry = await screen.findByRole("button", { name: "重试" });
		type("另一个问题");
		fireEvent.click(retry);
		await waitFor(() => expect(chat.messages).toHaveLength(2));
		await screen.findByRole("link", { name: "去配置模型" });
		expect(input().value).toBe("另一个问题");
	});

	it("没配置模型时存下的草稿，删掉以后回来不会再出现", async () => {
		stubChat([
			() => json({ detail: "未配置", error_code: "MODEL_NOT_CONFIGURED" }, 428),
		]);
		const first = renderChat();
		await say("我学历史");
		await screen.findByRole("link", { name: "去配置模型" });
		expect(readUnsentMessage("uid-student")?.text).toBe("我学历史");
		type("");
		expect(readUnsentMessage("uid-student")).toBeNull();
		first.unmount();
		renderChat();
		await screen.findByLabelText("发送给 AI 的消息");
		expect(input().value).toBe("");
	});
});

describe("一轮对话的归属和终点", () => {
	it("换账号时旧账号的对话流中止，迟到的帧不会动新账号的草稿", async () => {
		const stream = openStream(started);
		const chat = stubChat([stream.reply]);
		renderChat();
		await say("我是大一护理专业");
		await waitFor(() => expect(chat.messages).toHaveLength(1));
		saveUnsentMessage("uid-other", {
			text: "新账号的草稿",
			image: null,
			returnTo: "/sprout",
		});
		act(() =>
			auth.login({
				access_token: "token-2",
				token_type: "bearer",
				authType: "login",
				user: {
					uid: "uid-other",
					username: "小红",
					identifier: "other@example.test",
					role: "student",
					school: "",
					major: "",
					class_name: "",
					provider: "password",
					is_active: true,
					created_at: "2026-12-01T00:00:00Z",
					last_login_at: null,
				},
			}),
		);
		expect(chat.messages[0]?.signal.aborted).toBe(true);
		await act(async () =>
			stream.push(
				frame("session_completed", { session_id: "s-1", has_profile: false }),
			),
		);
		expect(readUnsentMessage("uid-other")?.text).toBe("新账号的草稿");
		expect(input().value).toBe("新账号的草稿");
	});

	it("离开页面不打断正在进行的回复：大纲照常通知课程页，回来后等它结束再读会话", async () => {
		const stream = openStream(started);
		const chat = stubChat([stream.reply]);
		const refreshed = vi.fn();
		window.addEventListener(LEAF_DATA_CHANGED_EVENT, refreshed);
		const view = renderChat();
		await say("帮我生成大纲");
		await waitFor(() => expect(chat.messages).toHaveLength(1));
		await waitFor(() =>
			expect(window.location.search).toContain("session_id=s-1"),
		);
		view.rerender(chatTree(false));
		expect(chat.messages[0]?.signal.aborted).toBe(false);

		view.rerender(chatTree());
		await screen.findByText("AI 还在处理上一条消息，完成后显示在这里。");
		expect(chat.sessionReads).toEqual([]);

		stream.push(
			frame("data_update", {
				update_type: "course_knowledge_generated",
				course_ids: ["c-1"],
			}) + frame("session_completed", { session_id: "s-1" }),
		);
		await waitFor(() => expect(refreshed).toHaveBeenCalled());
		await screen.findByText("来自会话 s-1 的草案");
		window.removeEventListener(LEAF_DATA_CHANGED_EVENT, refreshed);
	});

	it("离开页面后换账号，仍会中止上一个人的回复", async () => {
		const chat = stubChat([openStream(started).reply]);
		const view = renderChat();
		await say("讲讲护理评估");
		await waitFor(() => expect(chat.messages).toHaveLength(1));
		view.rerender(chatTree(false));
		act(() => auth.logout());
		expect(chat.messages[0]?.signal.aborted).toBe(true);
	});

	it("收到完成帧就算结束：连接还挂着也马上补取卡片", async () => {
		const chat = stubChat([
			openStream(
				started +
					frame("data_update", { update_type: "learning_path_loaded" }) +
					frame("message_completed", { full_text: "路径在这里" }) +
					frame("session_completed", { session_id: "s-1", has_paths: true }),
			).reply,
		]);
		renderChat();
		await say("看看我的路径");
		await screen.findByText("路径在这里");
		await waitFor(() => expect(chat.sessionReads).toEqual(["s-1"]));
	});

	it("会话建好、消息还没回应时停止：重试沿用同一个会话和同一个 turn_id", async () => {
		const chat = stubChat([() => new Promise<Response>(() => {}), started]);
		renderChat();
		await say("讲讲护理评估");
		await waitFor(() => expect(chat.messages).toHaveLength(1));
		fireEvent.click(screen.getByRole("button", { name: "停止回复" }));
		fireEvent.click(await screen.findByRole("button", { name: "重新回答" }));
		await waitFor(() => expect(chat.messages).toHaveLength(2));
		expect(chat.starts).toBe(1);
		const [first, second] = chat.messages.map((message) => message.body);
		expect(first?.turn_id).toBeTruthy();
		expect(second).toEqual(first);

		await screen.findByText(/回复没有传完/);
		await say("另一个问题");
		await waitFor(() => expect(chat.messages).toHaveLength(3));
		expect(chat.messages[2]?.body.turn_id).not.toBe(first?.turn_id);
	});
});
