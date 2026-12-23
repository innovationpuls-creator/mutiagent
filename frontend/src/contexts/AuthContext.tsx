import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useRef,
	useState,
} from "react";
import { AUTH_INVALID_EVENT } from "../api/http";
import { actionStore } from "../lib/ai-action";
import {
	advanceAuthGeneration,
	captureAuthGeneration,
} from "../lib/authGeneration";
import { presenceStore } from "../lib/presence";
import type { AuthResponse, AuthUser } from "../types/auth";

/** 登出或换账号即停（RT-10）：中止所有进行中的 AI 动作，AI 角色回到平静。 */
function endSession() {
	actionStore.clear();
	presenceStore.reset();
}

interface AuthState {
	user: AuthUser | null;
	token: string | null;
	isAuthReady: boolean;
	login(authResponse: AuthResponse): void;
	logout(): void;
}

const AuthContext = createContext<AuthState | null>(null);

const STORAGE_KEY = "mutiagent-auth";

function normalizeUser(user: AuthUser): AuthUser {
	const normalized = {
		...user,
		school: typeof user.school === "string" ? user.school : "",
		major: typeof user.major === "string" ? user.major : "",
		class_name: typeof user.class_name === "string" ? user.class_name : "",
	};
	const role = normalized.role === "admin" ? "admin" : "student";
	return { ...normalized, role };
}

interface StoredAuth {
	user: AuthUser;
	token: string;
}

function loadAuth(): StoredAuth | null {
	try {
		const stored = localStorage.getItem(STORAGE_KEY);
		if (stored) {
			const parsed = JSON.parse(stored) as StoredAuth;
			if (parsed.user?.uid && parsed.token) {
				return { user: normalizeUser(parsed.user), token: parsed.token };
			}
		}
	} catch {
		/* corrupted data — treat as logged out */
	}
	return null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
	const [user, setUser] = useState<AuthUser | null>(null);
	const [token, setToken] = useState<string | null>(null);
	const [isAuthReady, setIsAuthReady] = useState(false);

	/** 本标签页正在用的登录；存储由所有标签页共用，可能已经是另一份。 */
	const own = useRef<StoredAuth | null>(null);

	/** 用户和凭证一起换，界面和请求始终属于同一个人。 */
	const adopt = useCallback((next: StoredAuth | null) => {
		own.current = next;
		advanceAuthGeneration(next?.token ?? null);
		setUser(next?.user ?? null);
		setToken(next?.token ?? null);
	}, []);

	useEffect(() => {
		const stored = loadAuth();
		if (stored) adopt(stored);
		setIsAuthReady(true);
	}, [adopt]);

	useEffect(() => {
		if (typeof window === "undefined") {
			return undefined;
		}

		const handleAuthInvalid = (event: Event) => {
			// 上一次登录的请求迟到失败，与现在的登录无关。
			if (
				(event as CustomEvent<AbortSignal>).detail !== captureAuthGeneration()
			)
				return;
			const stored = loadAuth();
			const replaced = stored && stored.token !== own.current?.token;
			// 别的标签页重新登录过，不能删它的。同一个人就接着用；换了人则只退出本标签页。
			if (!replaced) localStorage.removeItem(STORAGE_KEY);
			const samePerson = stored?.user.uid === own.current?.user.uid;
			adopt(replaced && samePerson ? stored : null);
			endSession();
		};

		window.addEventListener(AUTH_INVALID_EVENT, handleAuthInvalid);
		return () =>
			window.removeEventListener(AUTH_INVALID_EVENT, handleAuthInvalid);
	}, [adopt]);

	const login = useCallback(
		(authResponse: AuthResponse) => {
			const next = {
				user: normalizeUser(authResponse.user),
				token: authResponse.access_token,
			};
			// 没有登出就换账号时，上一个人的运行状态也要清掉。
			adopt(next);
			endSession();
			localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
		},
		[adopt],
	);

	const logout = useCallback(() => {
		const stored = loadAuth();
		// 主动登出连同这个人在别的标签页的登录一起删；别人的登录不动。
		if (!stored || stored.user.uid === own.current?.user.uid)
			localStorage.removeItem(STORAGE_KEY);
		adopt(null);
		endSession();
	}, [adopt]);

	return (
		<AuthContext.Provider value={{ user, token, isAuthReady, login, logout }}>
			{children}
		</AuthContext.Provider>
	);
}

export function useAuth(): AuthState {
	const context = useContext(AuthContext);
	if (!context) {
		throw new Error("useAuth must be used within an AuthProvider");
	}
	return context;
}
