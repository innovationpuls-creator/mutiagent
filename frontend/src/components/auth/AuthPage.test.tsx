import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../../contexts/AuthContext";
import type { AuthResponse } from "../../types/auth";
import { AuthPage } from "./AuthPage";

const mockUser = {
	uid: "00000000-0000-0000-0000-000000000001",
	username: "林小鹿",
	identifier: "lin@example.com",
	role: "student" as const,
	school: "南山大学",
	major: "软件工程",
	class_name: "一班",
	provider: "password",
	is_active: true,
	created_at: "2026-01-01T00:00:00.000000",
	last_login_at: null,
};

function makeAuthResponse(authType: AuthResponse["authType"]): AuthResponse {
	return {
		access_token: `mock-token-${authType}`,
		token_type: "bearer",
		authType,
		user: mockUser,
	};
}

describe("AuthPage", () => {
	afterEach(() => {
		cleanup();
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it("登录页只放真实可用的登录方式：账号密码登录和注册，没有假的第三方登录", () => {
		render(
			<MemoryRouter
				future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
			>
				<AuthProvider>
					<AuthPage
						authApi={{
							login: vi.fn(),
							register: vi.fn(),
						}}
					/>
				</AuthProvider>
			</MemoryRouter>,
		);

		expect(screen.getByRole("tab", { name: "登录" })).toBeTruthy();
		expect(screen.getByRole("tab", { name: "注册" })).toBeTruthy();
		expect(screen.getByRole("tab", { name: "学生" })).toBeTruthy();
		expect(screen.getByRole("tab", { name: "管理员" })).toBeTruthy();
		expect(screen.queryByRole("tab", { name: "教师" })).toBeNull();
		expect(screen.queryByRole("button", { name: /QQ 登录/ })).toBeNull();
		expect(screen.queryByRole("button", { name: /学习通登录/ })).toBeNull();
		expect(
			screen.getByText("画像智能体从对话里整理你的目标和基础"),
		).toBeTruthy();
		expect(screen.getByText("多智能体协同学习系统")).toBeTruthy();
	});

	it("routes admin login to the program management page", async () => {
		vi.stubGlobal("localStorage", {
			getItem: vi.fn(),
			setItem: vi.fn(),
			removeItem: vi.fn(),
		});
		vi.stubGlobal("sessionStorage", {
			setItem: vi.fn(),
		});
		const login = vi.fn().mockResolvedValue({
			...makeAuthResponse("password"),
			user: { ...mockUser, role: "admin" as const },
		});

		render(
			<MemoryRouter
				future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
			>
				<AuthProvider>
					<Routes>
						<Route
							path="*"
							element={
								<>
									<AuthPage
										authApi={{
											login,
											register: vi.fn(),
										}}
									/>
									<LocationText />
								</>
							}
						/>
					</Routes>
				</AuthProvider>
			</MemoryRouter>,
		);

		fireEvent.click(screen.getByRole("tab", { name: "管理员" }));
		fireEvent.change(screen.getByLabelText("账号"), {
			target: { value: "lin@example.com" },
		});
		fireEvent.change(screen.getByLabelText("密码"), {
			target: { value: "learn-agent-123" },
		});
		fireEvent.click(screen.getByRole("button", { name: "进入系统" }));

		expect(login).toHaveBeenCalledWith({
			account: "lin@example.com",
			password: "learn-agent-123",
		});

		expect(await screen.findByText("思绪已对齐")).toBeTruthy();

		await waitFor(
			() => {
				expect(screen.getByTestId("location-path").textContent).toBe(
					"/admin/programs",
				);
			},
			{ timeout: 2200 },
		);
	});

	it("submits login and shows in-page success state", async () => {
		const login = vi.fn().mockResolvedValue(makeAuthResponse("password"));

		render(
			<MemoryRouter
				future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
			>
				<AuthProvider>
					<AuthPage
						authApi={{
							login,
							register: vi.fn(),
						}}
					/>
				</AuthProvider>
			</MemoryRouter>,
		);

		fireEvent.change(screen.getByLabelText("账号"), {
			target: { value: "lin@example.com" },
		});
		fireEvent.change(screen.getByLabelText("密码"), {
			target: { value: "learn-agent-123" },
		});
		fireEvent.click(screen.getByRole("button", { name: "进入系统" }));

		await waitFor(() => {
			expect(login).toHaveBeenCalledWith({
				account: "lin@example.com",
				password: "learn-agent-123",
			});
		});
		expect(await screen.findByText("思绪已对齐")).toBeTruthy();
	});
});

function LocationText() {
	const location = useLocation();
	return <span data-testid="location-path">{location.pathname}</span>;
}
