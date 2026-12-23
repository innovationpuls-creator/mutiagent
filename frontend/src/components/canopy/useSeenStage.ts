import { useEffect, useState } from "react";

const KEY_PREFIX = "onetree.canopy.seen-stage:";

function read(key: string): number | undefined {
	try {
		const value = Number(window.localStorage.getItem(key));
		return Number.isFinite(value) && value > 0 ? value : undefined;
	} catch {
		return undefined;
	}
}

/**
 * 上次在成森页看到的成长阶段（按用户存在本机）。
 * 返回进入页面时读到的旧值；`stage` 就绪后写入新值，所以新叶只长一次。
 * 第一次来没有记录：返回 undefined，树直接显示，不补播。
 */
export function useSeenStage(
	uid: string | undefined,
	stage: number | null,
): number | undefined {
	const key = uid ? `${KEY_PREFIX}${uid}` : null;
	const [seen] = useState(() => (key ? read(key) : undefined));
	useEffect(() => {
		if (!key || stage === null) return;
		try {
			window.localStorage.setItem(key, String(stage));
		} catch {
			// 存不了就下次再长一遍，不影响使用。
		}
	}, [key, stage]);
	return seen;
}
