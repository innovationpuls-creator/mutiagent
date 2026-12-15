import { type MutableRefObject, useCallback, useEffect, useRef } from "react";
import { fetchSessionRecoveryData } from "../../api/orchestration";
import { hasCompleteBasicProfileSessionMessage } from "../../lib/profileContract";
import type { ChatMessage } from "../../types/chat";

const SESSION_PARAM = "session_id";

export interface SessionRecoveryMeta {
	hasCompleteProfile: boolean;
}

function hasInFlightAssistantSnapshot(messages: ChatMessage[]): boolean {
	return messages.some((message) => {
		if (message.role !== "assistant") return false;
		if (message.status === "pending" || message.status === "streaming")
			return true;
		if (message.activeStepId) return true;
		return (message.runTrace ?? []).some((step) => step.status === "running");
	});
}

function inferRecoveredHasCompleteProfile(
	messages: ChatMessage[],
): boolean | null {
	for (let index = messages.length - 1; index >= 0; index -= 1) {
		const message = messages[index];
		if (message.role !== "assistant" || !message.sessionMessage) continue;
		if (message.sessionMessage.type === "collecting") return false;
		if (message.sessionMessage.type === "basic_profile") {
			return hasCompleteBasicProfileSessionMessage(message.sessionMessage);
		}
	}
	return null;
}

export function useChatSession(
	storeSessionId: string | null,
	token: string | null,
	userUid: string | null,
	onSessionRecovered: (messages: ChatMessage[], sessionId: string) => void,
	recoveryMetaRef?: MutableRefObject<SessionRecoveryMeta | null>,
) {
	const recoveredSessionIdRef = useRef<string | null>(null);
	// 调用方传的是行内函数，每次渲染都是新的：放进 ref 里取最新的，不让它进恢复 effect 的依赖。
	// 否则恢复请求还在路上时任何一次重渲染都会取消它、再发一遍。
	const onRecoveredRef = useRef(onSessionRecovered);
	onRecoveredRef.current = onSessionRecovered;
	// 正在恢复的会话：同一个会话的恢复只发一次请求，重渲染不会取消它重来；
	// 换成别的会话（或开始了新会话）时它变掉，旧请求回来的结果就作废。
	const pendingSessionIdRef = useRef<string | null>(null);
	useEffect(
		() => () => {
			pendingSessionIdRef.current = null;
		},
		[],
	);

	const writeSessionToUrl = useCallback((sessionId: string) => {
		const url = new URL(window.location.href);
		url.searchParams.set(SESSION_PARAM, sessionId);
		window.history.replaceState({}, "", url.toString());
	}, []);

	const clearSessionFromUrl = useCallback(() => {
		const url = new URL(window.location.href);
		url.searchParams.delete(SESSION_PARAM);
		window.history.replaceState({}, "", url.toString());
	}, []);

	// 不写依赖：地址栏里的 session_id 可能被链接改掉而没有任何 prop 变化，每次渲染都对一遍
	// （只是字符串比较）；真正的请求由 pendingSessionIdRef 去重。
	useEffect(() => {
		if (storeSessionId) {
			pendingSessionIdRef.current = null;
			return;
		}
		const params = new URLSearchParams(window.location.search);
		const sessionId = params.get(SESSION_PARAM);
		if (!sessionId) {
			recoveredSessionIdRef.current = null;
			pendingSessionIdRef.current = null;
			return;
		}
		const recoveredSessionId = sessionId;
		if (recoveredSessionIdRef.current === recoveredSessionId) return;
		if (pendingSessionIdRef.current === recoveredSessionId) return;
		pendingSessionIdRef.current = recoveredSessionId;
		const stale = () => pendingSessionIdRef.current !== recoveredSessionId;
		const finish = () => {
			pendingSessionIdRef.current = null;
		};

		async function recoverSession() {
			let cachedMessages: ChatMessage[] | null = null;
			let cachedHasCompleteProfile: boolean | null = null;
			let cachedHasInFlightAssistant = false;
			try {
				const raw = localStorage.getItem(`session-${recoveredSessionId}`);
				if (raw) {
					const parsed = JSON.parse(raw) as {
						messages: ChatMessage[];
						userUid?: unknown;
						hasCompleteProfile?: unknown;
					};
					const cachedUserUid =
						typeof parsed.userUid === "string" ? parsed.userUid : null;
					if (
						Array.isArray(parsed.messages) &&
						cachedUserUid !== null &&
						cachedUserUid === userUid
					) {
						cachedMessages = parsed.messages;
						cachedHasInFlightAssistant = hasInFlightAssistantSnapshot(
							parsed.messages,
						);
						const explicitHasCompleteProfile =
							typeof parsed.hasCompleteProfile === "boolean"
								? parsed.hasCompleteProfile
								: null;
						const inferredHasCompleteProfile = inferRecoveredHasCompleteProfile(
							parsed.messages,
						);
						cachedHasCompleteProfile =
							inferredHasCompleteProfile ?? explicitHasCompleteProfile;
						if (
							cachedHasCompleteProfile !== null &&
							!cachedHasInFlightAssistant
						) {
							if (stale()) return;
							recoveredSessionIdRef.current = recoveredSessionId;
							if (recoveryMetaRef) {
								recoveryMetaRef.current = {
									hasCompleteProfile: cachedHasCompleteProfile,
								};
							}
							finish();
							onRecoveredRef.current(parsed.messages, recoveredSessionId);
							return;
						}
					}
				}
			} catch {
				// Fall through to server recovery.
			}

			if (!token) {
				// 还没拿到 token：放开占位，等下一次渲染带着 token 再恢复。
				finish();
				return;
			}

			try {
				const recovered = await fetchSessionRecoveryData(
					token,
					recoveredSessionId,
				);
				if (stale()) return;
				if (recovered.messages.length === 0 && cachedMessages) {
					recoveredSessionIdRef.current = recoveredSessionId;
					if (recoveryMetaRef) {
						recoveryMetaRef.current = {
							hasCompleteProfile: cachedHasCompleteProfile ?? false,
						};
					}
					finish();
					onRecoveredRef.current(cachedMessages, recoveredSessionId);
					return;
				}
				recoveredSessionIdRef.current = recoveredSessionId;
				if (recoveryMetaRef) {
					recoveryMetaRef.current = {
						hasCompleteProfile: recovered.hasCompleteProfile,
					};
				}
				finish();
				onRecoveredRef.current(recovered.messages, recoveredSessionId);
				return;
			} catch {
				// Fall through to local cache fallback or stale URL cleanup below.
			}

			if (cachedMessages) {
				if (stale()) return;
				recoveredSessionIdRef.current = recoveredSessionId;
				if (recoveryMetaRef) {
					recoveryMetaRef.current = {
						hasCompleteProfile: cachedHasCompleteProfile ?? false,
					};
				}
				finish();
				onRecoveredRef.current(cachedMessages, recoveredSessionId);
				return;
			}

			if (stale()) return;
			finish();
			recoveredSessionIdRef.current = null;
			clearSessionFromUrl();
		}

		void recoverSession();
	});

	useEffect(() => {
		if (!storeSessionId) return;
		recoveredSessionIdRef.current = storeSessionId;
		writeSessionToUrl(storeSessionId);
	}, [storeSessionId, writeSessionToUrl]);

	const persistSession = useCallback(
		(
			sessionId: string,
			messages: ChatMessage[],
			hasCompleteProfile: boolean,
		) => {
			if (!userUid) return;
			try {
				localStorage.setItem(
					`session-${sessionId}`,
					JSON.stringify({
						userUid,
						messages,
						hasCompleteProfile,
						savedAt: Date.now(),
					}),
				);
			} catch {
				// localStorage full or unavailable — silently fail
			}
		},
		[userUid],
	);

	const clearPersistedSession = useCallback((sessionId: string) => {
		try {
			localStorage.removeItem(`session-${sessionId}`);
		} catch {
			// localStorage unavailable — silently fail
		}
	}, []);

	return {
		writeSessionToUrl,
		clearSessionFromUrl,
		persistSession,
		clearPersistedSession,
	};
}
