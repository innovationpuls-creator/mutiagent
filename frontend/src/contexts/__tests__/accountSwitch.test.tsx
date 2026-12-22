import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { actionStore } from "../../lib/ai-action";
import { makeConfig, seedAuth } from "../../test/modelConfigHarness";
import type { AuthResponse } from "../../types/auth";
import { AuthProvider, useAuth } from "../AuthContext";
import { ModelConfigProvider, useModelConfig } from "../ModelConfigContext";

let signIn: (response: AuthResponse) => void = () => {};

function Probe() {
	const { user, login } = useAuth();
	const { config } = useModelConfig();
	signIn = login;
	return (
		<p>
			{user?.uid ?? "未登录"}：{config ? "有配置" : "无配置"}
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
	await screen.findByText("uid-student：有配置");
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
		expect(screen.getByText("uid-other：无配置")).toBeTruthy(),
	);
});
