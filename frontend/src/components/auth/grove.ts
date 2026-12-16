/** 登录页树林的时间轴（docs/ui-design/14）：五个阶段各自结束的时刻（毫秒）。 */
export const STAGE_ENDS = [1300, 3300, 5100, 6600, 7800] as const;
export const GROW_MS = STAGE_ENDS[STAGE_ENDS.length - 1];

/** 某一时刻正在进行的阶段（0–4）；长成之后停在最后一个。 */
export function stageAt(ms: number): number {
	const index = STAGE_ENDS.findIndex((end) => ms < end);
	return index === -1 ? STAGE_ENDS.length - 1 : index;
}
