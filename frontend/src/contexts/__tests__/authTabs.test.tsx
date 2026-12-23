import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AUTH_INVALID_EVENT } from "../../api/http";
import { captureAuthGeneration } from "../../lib/authGeneration";
import { seedAuth } from "../../test/modelConfigHarness";
import { AuthProvider, useAuth } from "../AuthContext";

const KEY = "mutiagent-auth";
let signOut = () => {};

function Probe() {
	const { user, token, logout } = useAuth();
	signOut = logout;
	return <p>{user ? `${user.uid} ${token}` : "未登录"}</p>;
}

/** 另一个标签页登录：只改共用的存储，本标签页不知道。 */
function signInElsewhere(uid: string, token: string) {
	const stored = JSON.parse(localStorage.getItem(KEY) ?? "{}");
	localStorage.setItem(
		KEY,
		JSON.stringify({ token, user: { ...stored.user, uid } }),
	);
}
const storedToken = () =>
	JSON.parse(localStorage.getItem(KEY) ?? "null")?.token ?? null;
const expire = () =>
	act(() => {
		window.dispatchEvent(
			new CustomEvent(AUTH_INVALID_EVENT, { detail: captureAuthGeneration() }),
		);
	});

let mine = "";
beforeEach(() => {
	seedAuth("student");
	mine = storedToken();
	render(
		<AuthProvider>
			<Probe />
		</AuthProvider>,
	);
	expect(screen.getByText(`uid-student ${mine}`)).toBeTruthy();
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

it("存储里还是本标签页的登录：失效时退出并删掉", () => {
	expire();
	expect(screen.getByText("未登录")).toBeTruthy();
	expect(storedToken()).toBeNull();
});

it("同一账号在别的标签页重新登录过：接着用新的登录；新的也失效才退出", () => {
	signInElsewhere("uid-student", "token-new");
	expire();
	expect(screen.getByText("uid-student token-new")).toBeTruthy();
	expect(storedToken()).toBe("token-new");
	expire();
	expect(screen.getByText("未登录")).toBeTruthy();
	expect(storedToken()).toBeNull();
});

it("别的标签页换了账号：本标签页退出，不接手也不删对方的登录", () => {
	signInElsewhere("uid-other", "token-other");
	expire();
	expect(screen.getByText("未登录")).toBeTruthy();
	expect(storedToken()).toBe("token-other");
});

it("主动登出不删别的账号的登录", () => {
	signInElsewhere("uid-other", "token-other");
	act(() => signOut());
	expect(screen.getByText("未登录")).toBeTruthy();
	expect(storedToken()).toBe("token-other");
});

it("主动登出会删掉同一账号较新的登录，刷新后不会又登录回来", () => {
	signInElsewhere("uid-student", "token-new");
	act(() => signOut());
	expect(storedToken()).toBeNull();
});
