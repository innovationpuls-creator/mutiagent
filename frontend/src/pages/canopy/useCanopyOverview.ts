import { useEffect, useState } from "react";
import { fetchCanopyOverview } from "../../api/branch";
import type { CanopyOverview } from "../../types/canopy";

const EMPTY: CanopyOverview = {
	courses: [],
	milestones: [],
	growthStage: 1,
	completedCount: 0,
	activeRate: 0,
	avgScore: 0,
	focusedHours: 0,
	qualityScores: {},
};

/** 成森总览：登录就绪后加载；未登录给出提示；失败时清空课程与里程。 */
export function useCanopyOverview(token: string | null, isAuthReady: boolean) {
	const [overview, setOverview] = useState<CanopyOverview>(EMPTY);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);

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
				if (!cancelled)
					setOverview({ ...data, qualityScores: data.qualityScores ?? {} });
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
	}, [isAuthReady, token]);

	return { overview, loading, error };
}
