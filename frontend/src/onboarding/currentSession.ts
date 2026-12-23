/**
 * 本标签页正在进行的那段对话。对话框在成林、模型配置等页面会卸载，导航链接也不带
 * session_id；回来时靠它接着原来的对话。按账号区分，换账号或登出时清掉。
 */
const STORAGE_KEY = "mutiagent-current-session";

export function rememberSession(uid: string, sessionId: string): void {
	try {
		window.sessionStorage.setItem(
			STORAGE_KEY,
			JSON.stringify({ uid, sessionId }),
		);
	} catch {
		// 存储不可用时只能靠地址里的 session_id 恢复。
	}
}

export function rememberedSession(uid: string | null): string | null {
	if (!uid) return null;
	try {
		const raw = window.sessionStorage.getItem(STORAGE_KEY);
		if (!raw) return null;
		const value = JSON.parse(raw) as Record<string, unknown>;
		return value.uid === uid && typeof value.sessionId === "string"
			? value.sessionId
			: null;
	} catch {
		return null;
	}
}

export function forgetSession(): void {
	try {
		window.sessionStorage.removeItem(STORAGE_KEY);
	} catch {
		// 存储不可用时本来就没有保存。
	}
}
