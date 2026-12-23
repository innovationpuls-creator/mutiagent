import { useCallback, useEffect, useState } from "react";
import { fetchCanopyOverview } from "../../api/branch";
import type { CanopyOverview } from "../../types/canopy";

const EMPTY: CanopyOverview = {
	courses: [],
	milestones: [],
	growthStage: 1,
	completedCount: 0,
	activeRate: 0,
	avgScore: 0,
	quizAttempts: 0,
	focusCourseId: null,
};

/** 成森总览：登录就绪后加载；未登录给出提示；失败时清空课程与里程，reload 重试。 */
export function useCanopyOverview(token: string | null, isAuthReady: boolean) {
	const [overview, setOverview] = useState<CanopyOverview>(EMPTY);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [attempt, setAttempt] = useState(0);
	const reload = useCallback(() => setAttempt((n) => n + 1), []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: attempt 只用来在重试时重新拉取
	useEffect(() => {
		if (!isAuthReady) return;
		if (!token) {
			setLoading(false);
			setError("登录后可查看成森进度。");
			return;
		}
		let cancelled = false;
		setLoading(true);
		setError(null);
		fetchCanopyOverview(token)
			.then((data) => {
				if (!cancelled) setOverview(data);
			})
			.catch((loadError) => {
				if (cancelled) return;
				setOverview((prev) => ({ ...prev, courses: [], milestones: [] }));
				setError(
					loadError instanceof Error ? loadError.message : "成森数据加载失败",
				);
			})
			.finally(() => {
				if (!cancelled) setLoading(false);
			});
		return () => {
			cancelled = true;
		};
	}, [isAuthReady, token, attempt]);

	return { overview, loading, error, reload };
}
