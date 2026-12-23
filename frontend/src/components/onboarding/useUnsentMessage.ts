import { useEffect } from "react";
import {
	clearUnsentMessage,
	currentReturnPath,
	holdUnsentContent,
	readUnsentMessage,
	saveUnsentMessage,
} from "../../lib/unsentMessage";
import type { ComposerDraft } from "./useSessionTurn";

/**
 * 还没配置模型时，输入框里的内容随时存一份：去配置页会卸载对话框，回来要能接着发。
 * 存着的那份始终跟着输入框走：改了就更新，清空或发出去了就删掉。
 */
export function useUnsentMessage(
	uid: string | null,
	blocked: boolean,
	draft: ComposerDraft,
	sessionId: string | null,
) {
	useEffect(() => {
		if (!uid) return;
		if (!draft.text.trim() && !draft.image) {
			clearUnsentMessage(uid);
			return;
		}
		if (!blocked && !readUnsentMessage(uid)) return;
		saveUnsentMessage(uid, {
			...draft,
			returnTo: currentReturnPath(sessionId),
		});
	}, [uid, blocked, draft, sessionId]);
}

/** 有没发出的内容时登记，不论对话框是否展开：页面自动刷新前会查。 */
export function useHoldUnsentContent(hasContent: boolean) {
	useEffect(() => (hasContent ? holdUnsentContent() : undefined), [hasContent]);
}
