import { useEffect } from "react";
import { currentReturnPath, saveUnsentMessage } from "../../lib/unsentMessage";
import type { ComposerDraft } from "./useSessionTurn";

/**
 * 还没配置模型时，输入框里的内容随时存一份：去配置页会卸载对话框，回来要能接着发。
 */
export function useUnsentMessage(
	uid: string | null,
	blocked: boolean,
	draft: ComposerDraft,
	sessionId: string | null,
) {
	useEffect(() => {
		if (!uid || !blocked || (!draft.text.trim() && !draft.image)) return;
		saveUnsentMessage(uid, {
			...draft,
			returnTo: currentReturnPath(sessionId),
		});
	}, [uid, blocked, draft, sessionId]);
}
