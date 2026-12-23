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
import { saveUnsentMessage } from "../../../lib/unsentMessage";
import { seedAuth } from "../../../test/modelConfigHarness";
import type { AuthResponse } from "../../../types/auth";
import { AiGreetingInput } from "../AiGreetingInput";

vi.mock("../../../api/profile", () => ({
	fetchProfileDashboard: () => Promise.reject(new Error("no dashboard")),
}));
vi.mock("../../../api/studentState", () => ({
	fetchPendingDraft: () => Promise.resolve(null),
}));

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), { status });
const completed = (id: string) =>
	`event: session_completed\ndata: ${JSON.stringify({ session_id: id })}\n\n`;

interface Call {
	url: string;
	body: Record<string, unknown>;
}

/** 每次 /start 给一个新会话号（s-1、s-2…）；读会话返回 `history`。 */
function stubChat(
	history: (id: string) => unknown[] | null = (id) => [
		{ type: "ai", data: { content: `来自会话 ${id}` } },
	],
) {
	const calls: Call[] = [];
	let starts = 0;
	vi.stubGlobal(
		"fetch",
		vi.fn(async (url: string, init?: RequestInit) => {
			const body = init?.body ? JSON.parse(String(init.body)) : {};
			calls.push({ url, body });
			if (url.endsWith("/api/chat/start")) {
				starts += 1;
				return json({
					session_id: `s-${starts}`,
					reply_text: "",
					profile: null,
					year_learning_paths: null,
					course_knowledge: null,
				});
			}
			if (url.endsWith("/api/chat/message"))
				return new Response(completed(body.session_id));
			if (url.includes("/api/chat/sessions/")) {
				const id = url.split("/").pop() ?? "";
				const messages = history(id);
				if (!messages) return json({ detail: "会话不存在" }, 404);
				return json({
					session_id: id,
					user_uid: "uid-student",
					messages,
					profile: null,
					year_learning_paths: null,
					course_knowledge: null,
					updated_at: "2026-12-01T00:00:00Z",
				});
			}
			return json({ detail: "Not Found" }, 404);
		}),
	);
	const to = (suffix: string) =>
		calls.filter((call) => call.url.endsWith(suffix)).map((call) => call.body);
	return { starts: () => to("/start"), messages: () => to("/message") };
}

let auth = {} as ReturnType<typeof useAuth>;
let widget = {} as ReturnType<typeof useAiWidget>;

function Page({ chat }: { chat: boolean }) {
	auth = useAuth();
	widget = useAiWidget();
	const { user } = auth;
	const { setWidgetState } = widget;
	// biome-ignore lint/correctness/useExhaustiveDependencies: 换账号后要重新展开
	useEffect(() => setWidgetState("EXPANDED"), [setWidgetState, user?.uid]);
	return user && chat ? <AiGreetingInput key={user.uid} /> : null;
}

/** chat=false：去了不显示对话框的页面（成林、模型配置），对话框卸载。 */
const app = (chat = true) => (
	<MemoryRouter>
		<AuthProvider>
			<AiWidgetProvider>
				<Page chat={chat} />
			</AiWidgetProvider>
		</AuthProvider>
	</MemoryRouter>
);

const input = () =>
	screen.findByLabelText<HTMLTextAreaElement>("发送给 AI 的消息");
const send = () => fireEvent.click(screen.getByLabelText("发送消息"));

async function say(text: string) {
	fireEvent.change(await input(), { target: { value: text } });
	send();
}

const urlHas = (sessionId: string) =>
	waitFor(() =>
		expect(window.location.search).toBe(`?session_id=${sessionId}`),
	);

const loginAs = (uid: string): AuthResponse => ({
	access_token: `token-${uid}`,
	token_type: "bearer",
	authType: "login",
	user: {
		uid,
		username: "同学",
		identifier: `${uid}@example.test`,
		role: "student",
		school: "",
		major: "",
		class_name: "",
		provider: "password",
		is_active: true,
		created_at: "2026-12-01T00:00:00Z",
		last_login_at: null,
	},
});

beforeEach(() => {
	seedAuth("student");
	window.sessionStorage.clear();
	window.history.replaceState({}, "", "/sprout");
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	window.sessionStorage.clear();
	window.history.replaceState({}, "", "/");
});

describe("离开再回来接着原来的对话", () => {
	async function talkThenLeave() {
		const view = render(app());
		await say("我是大一护理专业");
		await urlHas("s-1");
		view.rerender(app(false));
		// 导航链接不带 session_id。
		window.history.replaceState({}, "", "/sprout");
		localStorage.removeItem("session-s-1");
		return view;
	}

	it("对话框重新出现、地址里没有会话时，读回原来那段并继续用它", async () => {
		const chat = stubChat();
		const view = await talkThenLeave();
		view.rerender(app());
		await screen.findByText("来自会话 s-1");
		await urlHas("s-1");
		await say("继续");
		await waitFor(() => expect(chat.messages()).toHaveLength(2));
		expect(chat.messages()[1]?.session_id).toBe("s-1");
		expect(chat.starts()).toHaveLength(1);
	});

	it("地址里写明了另一段对话时以地址为准", async () => {
		stubChat();
		const view = await talkThenLeave();
		window.history.replaceState({}, "", "/sprout?session_id=s-other");
		view.rerender(app());
		await screen.findByText("来自会话 s-other");
		expect(screen.queryByText("来自会话 s-1")).toBeNull();
	});

	it("选了「开始新对话」之后，离开再回来也不会换回旧对话", async () => {
		let broken = true;
		const chat = stubChat((id) => {
			if (id === "s-1" && broken) throw new Error("断网");
			return [{ type: "ai", data: { content: `来自会话 ${id}` } }];
		});
		const view = await talkThenLeave();
		view.rerender(app());
		fireEvent.click(await screen.findByRole("button", { name: "开始新对话" }));
		broken = false;
		view.rerender(app(false));
		view.rerender(app());
		await input();
		await act(async () => {});
		expect(screen.queryByText("来自会话 s-1")).toBeNull();
		expect(window.location.search).toBe("");
		await say("换个话题");
		await waitFor(() => expect(chat.starts()).toHaveLength(2));
	});

	it("点「新对话」：从空白开始，输入框里没发的字还在，之后发进新会话", async () => {
		const chat = stubChat();
		const view = render(app());
		expect(screen.queryByRole("button", { name: "新对话" })).toBeNull();
		await say("我是大一护理专业");
		await urlHas("s-1");
		await waitFor(() =>
			expect(
				screen.getByRole<HTMLButtonElement>("button", { name: "新对话" })
					.disabled,
			).toBe(false),
		);
		fireEvent.change(await input(), { target: { value: "还没发的话" } });
		fireEvent.click(screen.getByRole("button", { name: "新对话" }));
		expect(screen.queryByText("我是大一护理专业")).toBeNull();
		expect(window.location.search).toBe("");
		expect((await input()).value).toBe("还没发的话");
		expect(document.activeElement).toBe(await input());
		// 去别的页面再回来，也不会换回旧对话。
		view.rerender(app(false));
		view.rerender(app());
		await say("换个话题");
		await waitFor(() => expect(chat.messages()).toHaveLength(2));
		expect(chat.starts()).toHaveLength(2);
		expect(chat.messages()[1]?.session_id).toBe("s-2");
	});

	it("误点了「新对话」可以回到刚才那段并接着说", async () => {
		const chat = stubChat();
		render(app());
		await say("我是大一护理专业");
		await urlHas("s-1");
		const button = await screen.findByRole<HTMLButtonElement>("button", {
			name: "新对话",
		});
		await waitFor(() => expect(button.disabled).toBe(false));
		fireEvent.click(button);
		fireEvent.click(
			await screen.findByRole("button", { name: "回到刚才的对话" }),
		);
		await screen.findByText("我是大一护理专业");
		await urlHas("s-1");
		await say("继续");
		await waitFor(() => expect(chat.messages()).toHaveLength(2));
		expect(chat.messages()[1]?.session_id).toBe("s-1");
		expect(chat.starts()).toHaveLength(1);
	});

	it("上一轮补取的数据晚到，不会把新对话换回旧会话", async () => {
		stubChat();
		const base = globalThis.fetch;
		let release: ((response: Response) => void) | null = null;
		vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
			if (url.endsWith("/api/chat/message"))
				return Promise.resolve(
					new Response(
						`event: data_update\ndata: ${JSON.stringify({ update_type: "profile_saved" })}\n\n${completed("s-1")}`,
					),
				);
			if (url.includes("/api/chat/sessions/"))
				return new Promise<Response>((resolve) => {
					release = resolve;
				});
			return base(url, init);
		});
		render(app());
		await say("我是大一护理专业");
		const button = await screen.findByRole<HTMLButtonElement>("button", {
			name: "新对话",
		});
		await waitFor(() => expect(button.disabled).toBe(false));
		await waitFor(() => expect(release).not.toBeNull());
		fireEvent.click(button);
		await act(async () =>
			release?.(
				json({
					session_id: "s-1",
					user_uid: "uid-student",
					messages: [],
					profile: null,
					year_learning_paths: null,
					course_knowledge: null,
					updated_at: "2026-12-01T00:00:00Z",
				}),
			),
		);
		expect(window.location.search).toBe("");
		expect(screen.queryByRole("button", { name: "新对话" })).toBeNull();
	});

	it("原来那段已经不存在：从空白对话开始，不会反复去读", async () => {
		const chat = stubChat(() => null);
		const view = await talkThenLeave();
		view.rerender(app());
		await input();
		await act(async () => {});
		await say("你好");
		await waitFor(() => expect(chat.starts()).toHaveLength(2));
	});

	it.each([
		["登出后同一个人再登录", "uid-student", true],
		["登出后换一个人登录", "uid-other", true],
		["没登出直接换人", "uid-other", false],
	])("%s：从空白对话开始", async (_name, uid, logout) => {
		const chat = stubChat();
		const view = await talkThenLeave();
		if (logout) act(() => auth.logout());
		act(() => auth.login(loginAs(uid)));
		view.rerender(app());
		await input();
		await act(async () => {});
		expect(screen.queryByText("来自会话 s-1")).toBeNull();
		await say("你好");
		await waitFor(() => expect(chat.starts()).toHaveLength(2));
	});
});

it("上一个账号排队的消息和会话不会带给下一个账号", async () => {
	const chat = stubChat();
	const view = render(app());
	await input();
	view.rerender(app(false));
	act(() => {
		widget.openWithMessage("生成学习路径");
		widget.openSession("s-draft");
	});
	act(() => auth.logout());
	act(() => auth.login(loginAs("uid-other")));
	view.rerender(app());
	await input();
	await act(async () => {});
	expect(widget.pendingMessage).toBeNull();
	expect(widget.pendingSession).toBeNull();
	expect(chat.starts()).toHaveLength(0);
	expect(chat.messages()).toHaveLength(0);
	expect(screen.queryByText("来自会话 s-draft")).toBeNull();
});

describe("带图片的消息", () => {
	it("只有图片也能发出去，气泡里只显示图片", async () => {
		const chat = stubChat();
		saveUnsentMessage("uid-student", { text: "", image: PNG, returnTo: "/" });
		render(app());
		await input();
		send();
		await waitFor(() => expect(chat.messages()).toHaveLength(1));
		expect(chat.starts()).toEqual([{ query: "", has_image: true }]);
		expect(chat.messages()[0]).toMatchObject({
			message: "",
			image_attachment: PNG,
		});
		expect(document.querySelector("[data-user-message] img")).toBeTruthy();
		expect(document.querySelector("[data-user-message] p")).toBeNull();
	});

	it("从服务器恢复时文字和图片都在，只有图片的也不丢", async () => {
		const image = { type: "image_url", image_url: { url: PNG } };
		const human = (content: unknown) => ({ type: "human", data: { content } });
		stubChat(() => [
			human([{ type: "text", text: "这道题怎么做" }, image]),
			human([image]),
			human([{ type: "text", text: "" }, image]),
			human([]),
			{ type: "ai", data: { content: "先看第一步" } },
		]);
		window.history.replaceState({}, "", "/sprout?session_id=s-image");
		render(app());
		await screen.findByText("先看第一步");
		expect(screen.getByText("这道题怎么做")).toBeTruthy();
		expect(document.querySelectorAll("[data-user-message]")).toHaveLength(3);
		expect(document.querySelectorAll("[data-user-message] img")).toHaveLength(
			3,
		);
	});
});
