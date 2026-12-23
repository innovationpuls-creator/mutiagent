import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { actionStore } from "../../lib/ai-action";
import { makeConfig, seedAuth } from "../../test/modelConfigHarness";
import type { AuthResponse } from "../../types/auth";
import { AuthProvider, useAuth } from "../AuthContext";
import { ModelConfigProvider, useModelConfig } from "../ModelConfigContext";

let signIn: (response: AuthResponse) => void = () => {};

let models = {} as Pick<
	ReturnType<typeof useModelConfig>,
	"setConfig" | "quickSwitch"
>;

function Probe() {
	const { user, login } = useAuth();
	const { config, setConfig, quickSwitch } = useModelConfig();
	signIn = login;
	models = { setConfig, quickSwitch };
	return (
		<p>
			{user?.uid ?? "未登录"}：{config ? "有配置" : "无配置"}
			<span data-testid="thinking">
				{config?.preferences.default_thinking_level}
			</span>
		</p>
	);
}

const other: AuthResponse = {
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
};

beforeEach(() => seedAuth("student"));
afterEach(() => {
	cleanup();
	actionStore.clear();
	vi.unstubAllGlobals();
});

it("没登出就换账号：上一个人的 AI 动作中止，模型配置立刻清掉", async () => {
	vi.stubGlobal(
		"fetch",
		vi.fn(async (url: string, init?: RequestInit) => {
			const auth = new Headers(init?.headers).get("Authorization");
			// 新账号的配置一直不返回，看旧配置会不会留在界面上。
			if (auth === "Bearer token-2") return new Promise<Response>(() => {});
			return new Response(
				JSON.stringify(
					url.includes("catalog") ? { providers: [] } : makeConfig(),
				),
			);
		}),
	);
	render(
		<AuthProvider>
			<ModelConfigProvider>
				<Probe />
			</ModelConfigProvider>
		</AuthProvider>,
	);
	await screen.findByText(/uid-student：有配置/);
	let aborted = false;
	actionStore.start(
		"leaf.chapter:year_1_course_1:1",
		{
			kind: "leaf.chapter",
			start: async function* (_params: undefined, signal: AbortSignal) {
				signal.addEventListener("abort", () => {
					aborted = true;
				});
				await new Promise(() => {});
				yield { event: "never", data: {} };
			},
			reduce: (state) => state,
			canResume: () => false,
			anchorOf: () => null,
		},
		undefined,
		"leaf",
	);
	await act(async () => {});

	act(() => signIn(other));

	expect(aborted).toBe(true);
	await waitFor(() =>
		expect(screen.getByText(/uid-other：无配置/)).toBeTruthy(),
	);
});

/** 旧账号的 `held` 请求先扣住，换号以后再由测试放行；其余请求正常返回。 */
function holdOldAccount(held: (url: string, init?: RequestInit) => boolean) {
	let release: (response: Response) => void = () => {};
	vi.stubGlobal(
		"fetch",
		vi.fn((url: string, init?: RequestInit) => {
			const token = new Headers(init?.headers).get("Authorization");
			if (token !== "Bearer token-2" && held(url, init))
				return new Promise<Response>((resolve) => {
					release = resolve;
				});
			return Promise.resolve(
				new Response(
					JSON.stringify(
						url.includes("catalog") ? { providers: [] } : makeConfig(),
					),
				),
			);
		}),
	);
	return (body: unknown, status = 200) =>
		release(new Response(JSON.stringify(body), { status }));
}

const renderProbe = () =>
	render(
		<AuthProvider>
			<ModelConfigProvider>
				<Probe />
			</ModelConfigProvider>
		</AuthProvider>,
	);

it.each([
	[401, "AUTH_INVALID"],
	[403, "ACCOUNT_DISABLED"],
])("旧账号迟到的 %i %s 不会把新账号踢下线", async (status, error_code) => {
	const answerOld = holdOldAccount((url) => !url.includes("catalog"));
	renderProbe();
	await screen.findByText(/uid-student/);
	act(() => signIn(other));
	await screen.findByText(/uid-other：有配置/);
	await act(async () => answerOld({ detail: "失效", error_code }, status));
	expect(screen.getByText(/uid-other：有配置/)).toBeTruthy();
});

it("当前账号的凭证失效照常退出", async () => {
	const answer = holdOldAccount((url) => !url.includes("catalog"));
	renderProbe();
	await screen.findByText(/uid-student/);
	await act(async () =>
		answer({ detail: "失效", error_code: "AUTH_INVALID" }, 401),
	);
	expect(await screen.findByText(/未登录/)).toBeTruthy();
});

it("旧账号迟到的模型设置写回不会盖住新账号的配置", async () => {
	const old = makeConfig();
	const oldPreferences = {
		...old.preferences,
		default_thinking_level: "high" as const,
	};
	const answerOld = holdOldAccount((_url, init) =>
		["PATCH", "PUT", "POST"].includes(init?.method ?? "GET"),
	);
	renderProbe();
	await screen.findByText(/uid-student：有配置/);
	const { setConfig, quickSwitch } = models;
	let switching: Promise<void> = Promise.resolve();
	act(() => {
		switching = quickSwitch({ thinking_level: "high" });
	});
	act(() => signIn(other));
	await screen.findByText(/uid-other：有配置/);
	await act(async () => {
		answerOld(oldPreferences);
		await switching;
		// 设置页保存完成后用的是当时拿到的 setConfig。
		setConfig({ ...old, preferences: oldPreferences });
	});
	expect(screen.getByTestId("thinking").textContent).toBe("medium");
});
