import { useCallback, useEffect, useState } from "react";
import { fetchPendingDraft, type PendingDraft } from "../../api/studentState";

/**
 * 这个学生最近一份没确认完的课程草案，和当前是哪个会话无关。
 * 读取失败时当作没有：少一个入口，不影响继续对话。
 */
export function usePendingDraft(token: string | null, enabled: boolean) {
	const [draft, setDraft] = useState<PendingDraft | null>(null);
	const [version, setVersion] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: version 变化表示要重读一次
	useEffect(() => {
		if (!token || !enabled) return;
		let cancelled = false;
		fetchPendingDraft(token)
			.then((next) => {
				if (!cancelled) setDraft(next);
			})
			.catch(() => {
				if (!cancelled) setDraft(null);
			});
		return () => {
			cancelled = true;
		};
	}, [token, enabled, version]);
	const refresh = useCallback(() => setVersion((value) => value + 1), []);
	return { draft, refresh };
}
