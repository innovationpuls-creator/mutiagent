import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AdminAccountApi } from "../../api/admin";
import { AuthProvider } from "../../contexts/AuthContext";
import type { AuthUser } from "../../types/auth";
import { AdminAccountsPage } from "./AdminAccountsPage";

const adminAccount: AuthUser = {
	uid: "admin-1",
	username: "admin",
	identifier: "13297540721",
	role: "admin",
	school: "南山大学",
	major: "软件工程",
	class_name: "一班",
	provider: "password",
	is_active: true,
	created_at: "2026-06-02T00:00:00Z",
	last_login_at: null,
};

const managedAccount: AuthUser = {
	uid: "member-1",
	username: "王管理员",
	identifier: "member@example.com",
	role: "admin",
	school: "南山大学",
	major: "软件工程",
	class_name: "一班",
	provider: "password",
	is_active: true,
	created_at: "2026-06-02T00:00:00Z",
	last_login_at: null,
};

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

function stubStoredAuth() {
	vi.stubGlobal("localStorage", {
		getItem: vi.fn((key: string) => {
			if (key !== "mutiagent-auth") return null;
			return JSON.stringify({
				token: "token-1",
				user: adminAccount,
			});
		}),
		setItem: vi.fn(),
		removeItem: vi.fn(),
	});
}

function renderAdminPage(adminApi: AdminAccountApi) {
	return render(
		<MemoryRouter
			initialEntries={["/admin/accounts"]}
			future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
		>
			<AuthProvider>
				<AdminAccountsPage adminApi={adminApi} />
			</AuthProvider>
		</MemoryRouter>,
	);
}

describe("AdminAccountsPage", () => {
	it("renders menu and manages accounts through the admin API", async () => {
		stubStoredAuth();
		const adminApi: AdminAccountApi = {
			listAccounts: vi.fn().mockResolvedValue([adminAccount]),
			createAccount: vi.fn().mockResolvedValue(managedAccount),
			updateAccount: vi
				.fn()
				.mockResolvedValueOnce({
					...managedAccount,
					username: "王管理员二号",
					identifier: "member-2@example.com",
					role: "student",
					is_active: true,
					school: "南山大学",
					major: "软件工程",
					class_name: "一班",
				})
				.mockResolvedValueOnce({
					...managedAccount,
					username: "王管理员二号",
					identifier: "member-2@example.com",
					role: "student",
					is_active: false,
					school: "南山大学",
					major: "软件工程",
					class_name: "一班",
				}),
			deleteAccount: vi.fn().mockResolvedValue(undefined),
			batchAccounts: vi.fn().mockResolvedValue([adminAccount]),
			importAccounts: vi
				.fn()
				.mockResolvedValue({ created: 0, updated: 0, failed: 0, failures: [] }),
			exportAccounts: vi
				.fn()
				.mockResolvedValue("username,identifier,password,role,is_active\n"),
		};

		renderAdminPage(adminApi);

		await waitFor(() => {
			expect(screen.getByText("admin")).toBeTruthy();
		});

		expect(adminApi.listAccounts).toHaveBeenCalledWith("token-1");

		fireEvent.click(screen.getByRole("button", { name: "新增账号" }));
		fireEvent.change(screen.getByLabelText("用户名"), {
			target: { value: "王管理员" },
		});
		fireEvent.change(screen.getByLabelText("登录标识"), {
			target: { value: "member@example.com" },
		});
		fireEvent.change(screen.getByLabelText("密码"), {
			target: { value: "member-password-123" },
		});
		fireEvent.change(screen.getByLabelText("学校"), {
			target: { value: "南山大学" },
		});
		fireEvent.change(screen.getByLabelText("专业"), {
			target: { value: "软件工程" },
		});
		fireEvent.change(screen.getByLabelText("班级"), {
			target: { value: "一班" },
		});
		const roleSelects = screen.getAllByLabelText("角色");
		fireEvent.change(roleSelects[roleSelects.length - 1], {
			target: { value: "admin" },
		});
		fireEvent.click(screen.getByRole("button", { name: "创建账号" }));

		await waitFor(() => {
			expect(adminApi.createAccount).toHaveBeenCalledWith("token-1", {
				username: "王管理员",
				identifier: "member@example.com",
				password: "member-password-123",
				role: "admin",
				is_active: true,
				school: "南山大学",
				major: "软件工程",
				class_name: "一班",
			});
			expect(screen.getByText("王管理员")).toBeTruthy();
		});

		fireEvent.change(screen.getByLabelText("查询账号"), {
			target: { value: "member@example.com" },
		});

		const list = screen.getByRole("region", { name: "账号列表" });
		expect(within(list).getByText("王管理员")).toBeTruthy();
		expect(within(list).queryByText("admin")).toBeNull();

		fireEvent.change(screen.getByLabelText("查询账号"), {
			target: { value: "" },
		});

		fireEvent.click(screen.getByRole("button", { name: "编辑 王管理员" }));
		fireEvent.change(screen.getByLabelText("用户名"), {
			target: { value: "王管理员二号" },
		});
		fireEvent.change(screen.getByLabelText("登录标识"), {
			target: { value: "member-2@example.com" },
		});
		const editRoleSelects = screen.getAllByLabelText("角色");
		fireEvent.change(editRoleSelects[editRoleSelects.length - 1], {
			target: { value: "student" },
		});
		fireEvent.click(screen.getByRole("button", { name: "保存修改" }));

		await waitFor(() => {
			expect(adminApi.updateAccount).toHaveBeenCalledWith(
				"token-1",
				"member-1",
				{
					username: "王管理员二号",
					identifier: "member-2@example.com",
					role: "student",
					is_active: true,
					school: "南山大学",
					major: "软件工程",
					class_name: "一班",
				},
			);
			expect(screen.getByText("王管理员二号")).toBeTruthy();
		});

		const enabledStatusButton = screen
			.getAllByRole("button", { name: "启用" })
			.find((button) => !button.hasAttribute("disabled"));
		expect(enabledStatusButton).toBeTruthy();
		if (!enabledStatusButton) {
			throw new Error("Expected enabled status toggle button");
		}
		fireEvent.click(enabledStatusButton);

		await waitFor(() => {
			expect(adminApi.updateAccount).toHaveBeenLastCalledWith(
				"token-1",
				"member-1",
				{
					username: "王管理员二号",
					identifier: "member-2@example.com",
					role: "student",
					is_active: false,
					school: "南山大学",
					major: "软件工程",
					class_name: "一班",
				},
			);
		});

		fireEvent.click(screen.getByRole("button", { name: "删除 王管理员二号" }));
		fireEvent.click(screen.getByRole("button", { name: "确认删除" }));

		await waitFor(() => {
			expect(adminApi.deleteAccount).toHaveBeenCalledWith(
				"token-1",
				"member-1",
			);
			expect(screen.queryByText("王管理员二号")).toBeNull();
		});
	});

	it("closes the delete dialog and shows the 409 detail when account deletion is blocked", async () => {
		stubStoredAuth();
		const conflictMessage =
			"账号仍关联人培方案（南山大学 / 软件工程 / 一班），请先在数据管理中删除对应人培方案后再删除账号";
		const adminApi: AdminAccountApi = {
			listAccounts: vi.fn().mockResolvedValue([adminAccount, managedAccount]),
			createAccount: vi.fn(),
			updateAccount: vi.fn(),
			deleteAccount: vi.fn().mockRejectedValue(new Error(conflictMessage)),
			batchAccounts: vi.fn(),
			importAccounts: vi.fn(),
			exportAccounts: vi.fn(),
		};

		renderAdminPage(adminApi);

		await waitFor(() => {
			expect(screen.getByText("王管理员")).toBeTruthy();
		});

		fireEvent.click(screen.getByRole("button", { name: "删除 王管理员" }));
		expect(screen.getByText("确认删除 1 个账号？")).toBeTruthy();

		fireEvent.click(screen.getByRole("button", { name: "确认删除" }));

		await waitFor(() => {
			expect(screen.queryByText("确认删除 1 个账号？")).toBeNull();
			expect(screen.getByText(conflictMessage)).toBeTruthy();
		});
		expect(screen.getByText("王管理员")).toBeTruthy();
	});
});
