import {
	type MutableRefObject,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { ApiRequestError } from "../../api/http";
import { fetchSessionRecoveryData } from "../../api/orchestration";
import { captureAuthGeneration } from "../../lib/authGeneration";
import { hasCompleteBasicProfileSessionMessage } from "../../lib/profileContract";
import type { ChatMessage } from "../../types/chat";
import {
	forgetSession,
	rememberedSession,
	rememberSession,
} from "../currentSession";
import { runningTurn } from "../runningTurns";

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

/** 要恢复的会话：以地址为准；地址里没有时，接着这个账号在本标签页里的那段对话。 */
function sessionToRecover(userUid: string | null): string | null {
	return (
		new URLSearchParams(window.location.search).get(SESSION_PARAM) ||
		rememberedSession(userUid)
	);
}

/** 要恢复的会话读回来没有。没读完之前不能发消息，否则会发进一段新会话。 */
export type RecoveryStatus = "idle" | "loading" | "waiting" | "error";

function recoveryStatusOf(
	target: string | null,
	recovered: string | null,
	{ failed, waiting }: { failed: string | null; waiting: string | null },
): RecoveryStatus {
	if (!target || target === recovered) return "idle";
	if (target === waiting) return "waiting";
	return target === failed ? "error" : "loading";
}

/** 会话不存在或不属于这个账号：重试也读不回来。 */
function isGone(error: unknown): boolean {
	return (
		error instanceof ApiRequestError &&
		error.status >= 400 &&
		error.status < 500
	);
}

export function useChatSession(
	storeSessionId: string | null,
	token: string | null,
	userUid: string | null,
	onSessionRecovered: (messages: ChatMessage[], sessionId: string) => void,
	recoveryMetaRef?: MutableRefObject<SessionRecoveryMeta | null>,
) {
	const recoveredSessionIdRef = useRef<string | null>(null);
	const generation = captureAuthGeneration();
	const [failedSession, setFailedSession] = useState<string | null>(null);
	/** 离开页面前发起的那一轮还没结束，正在等它。 */
	const [waitingSession, setWaitingSession] = useState<string | null>(null);
	const recoveryStatus = recoveryStatusOf(
		storeSessionId ? null : sessionToRecover(userUid),
		recoveredSessionIdRef.current,
		{ failed: failedSession, waiting: waitingSession },
	);
	// 调用方传的是行内函数，每次渲染都是新的：放进 ref 里取最新的，不让它进恢复 effect 的依赖。
	// 否则恢复请求还在路上时任何一次重渲染都会取消它、再发一遍。
	const onRecoveredRef = useRef(onSessionRecovered);
	onRecoveredRef.current = onSessionRecovered;
	// 正在恢复的会话：同一个会话的恢复只发一次请求，重渲染不会取消它重来；
	// 换成别的会话（或开始了新会话）时它变掉，旧请求回来的结果就作废。
	const pendingSessionIdRef = useRef<{
		id: string;
		generation: AbortSignal;
	} | null>(null);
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

	/** 离开当前会话，之后从空白对话开始：地址和本标签页的记录一起清掉。 */
	const leaveSession = useCallback(() => {
		forgetSession();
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
		const sessionId = sessionToRecover(userUid);
		if (!sessionId) {
			recoveredSessionIdRef.current = null;
			pendingSessionIdRef.current = null;
			return;
		}
		const recoveredSessionId = sessionId;
		if (recoveredSessionIdRef.current === recoveredSessionId) return;
		if (failedSession === recoveredSessionId) return;
		if (
			pendingSessionIdRef.current?.id === recoveredSessionId &&
			pendingSessionIdRef.current.generation === generation
		)
			return;
		const request = { id: recoveredSessionId, generation };
		pendingSessionIdRef.current = request;
		const stale = () =>
			generation.aborted || pendingSessionIdRef.current !== request;
		const finish = () => {
			pendingSessionIdRef.current = null;
		};

		async function recoverSession() {
			let cachedMessages: ChatMessage[] | null = null;
			let cachedHasCompleteProfile: boolean | null = null;
			let cachedHasInFlightAssistant = false;
			let gone = false;
			const unfinished = runningTurn(recoveredSessionId);
			if (unfinished) {
				setWaitingSession(recoveredSessionId);
				await unfinished;
				setWaitingSession(null);
				if (stale()) return;
			}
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
			} catch (error) {
				// Fall through to local cache fallback or stale URL cleanup below.
				gone = isGone(error);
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
			// 只是没读到（断网、服务出错）时留着这段会话，可以重试。
			if (gone) leaveSession();
			setFailedSession(recoveredSessionId);
		}

		void recoverSession();
	});

	useEffect(() => {
		if (!storeSessionId) return;
		recoveredSessionIdRef.current = storeSessionId;
		writeSessionToUrl(storeSessionId);
		if (userUid) rememberSession(userUid, storeSessionId);
	}, [storeSessionId, userUid, writeSessionToUrl]);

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

	const retryRecovery = useCallback(() => setFailedSession(null), []);
	/** 打开指定会话：不管它以前读到过还是读失败过，都重新读一次。 */
	const requestSession = useCallback(
		(sessionId: string) => {
			recoveredSessionIdRef.current = null;
			setFailedSession(null);
			writeSessionToUrl(sessionId);
		},
		[writeSessionToUrl],
	);
	/** 不等这段对话了，从空白对话开始。 */
	const abandonRecovery = useCallback(() => {
		leaveSession();
		setFailedSession(null);
	}, [leaveSession]);
	/** 主动开新对话：离开当前这段（或正在读回来的那段），返回它的 id，方便再回去。 */
	const startNewSession = useCallback((): string | null => {
		const left = storeSessionId ?? sessionToRecover(userUid);
		abandonRecovery();
		return left;
	}, [abandonRecovery, storeSessionId, userUid]);

	return {
		recoveryStatus,
		retryRecovery,
		abandonRecovery,
		startNewSession,
		requestSession,
		leaveSession,
		persistSession,
		clearPersistedSession,
	};
}
