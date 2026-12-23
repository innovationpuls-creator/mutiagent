/**
 * 因为还没配置模型而没能发出的消息。存在本标签页里，配置好模型回来后放回输入框。
 * 按账号区分：换了账号就读不到上一个人的内容。
 */
const STORAGE_KEY = "mutiagent-unsent-message";

export interface UnsentMessage {
	text: string;
	image: string | null;
	/** 配置完成后回到哪里（站内路径，带会话 id）。 */
	returnTo: string;
}

function write(uid: string, message: UnsentMessage): boolean {
	try {
		window.sessionStorage.setItem(
			STORAGE_KEY,
			JSON.stringify({ uid, ...message }),
		);
		return true;
	} catch {
		return false;
	}
}

export function saveUnsentMessage(uid: string, message: UnsentMessage): void {
	// 图片可能超出存储上限：放不下时至少留住文字。
	if (!write(uid, message) && message.image) {
		write(uid, { ...message, image: null });
	}
}

export function readUnsentMessage(uid: string | null): UnsentMessage | null {
	if (!uid) return null;
	try {
		const raw = window.sessionStorage.getItem(STORAGE_KEY);
		if (!raw) return null;
		const value = JSON.parse(raw) as Record<string, unknown>;
		if (value.uid !== uid || typeof value.text !== "string") return null;
		return {
			text: value.text,
			image: typeof value.image === "string" ? value.image : null,
			returnTo: safeReturnPath(value.returnTo) ?? "/",
		};
	} catch {
		return null;
	}
}

/** 只删这个账号自己的；别的账号存下的内容不动。 */
export function clearUnsentMessage(uid: string): void {
	if (!readUnsentMessage(uid)) return;
	try {
		window.sessionStorage.removeItem(STORAGE_KEY);
	} catch {
		// 存储不可用时本来就没有保存。
	}
}

/** 只接受站内路径，避免“返回”按钮被链接带去别的网站。 */
export function safeReturnPath(value: unknown): string | null {
	if (typeof value !== "string" || !value.startsWith("/")) return null;
	const base = "http://return.invalid";
	try {
		const url = new URL(value, base);
		return url.origin === base ? url.pathname + url.search + url.hash : null;
	} catch {
		return null;
	}
}

/** 当前页面的站内地址；给了会话 id 就带上，返回时对话能接着恢复。 */
export function currentReturnPath(sessionId?: string | null): string {
	const url = new URL(window.location.href);
	if (sessionId) url.searchParams.set("session_id", sessionId);
	return url.pathname + url.search;
}

/** 对话框里还有没发出的文字、图片或手写内容；收起后页面上看不到，所以单独登记。 */
const unsentHolders = new Set<symbol>();

/** 登记有未发内容，返回取消登记。 */
export function holdUnsentContent(): () => void {
	const holder = Symbol("unsent");
	unsentHolders.add(holder);
	return () => {
		unsentHolders.delete(holder);
	};
}

export function hasUnsentContent(): boolean {
	return unsentHolders.size > 0;
}
