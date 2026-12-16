import { useSyncExternalStore } from "react";
import { motionBudget, type TurnMilestone } from "./budget";

/**
 * 页面层的状态（设计稿 §7.4）：`wait`（表面打开时页面略缩）与待执行的 `turn`。
 *
 * 翻页在跳转前申请，由下一次换页的页面层取走；有效期内只用一次，
 * 预算不允许的里程碑直接降级为普通进入。
 */
export const TURN_TTL_MS = 1500;

let waitHolders = 0;
let pendingTurn: { milestone: TurnMilestone; at: number } | null = null;
const listeners = new Set<() => void>();

function emit() {
	for (const listener of listeners) listener();
}

/** 跳转前调用：本次换页以翻页进入。返回是否被预算允许。 */
export function requestTurn(
	milestone: string,
	now: number = performance.now(),
): boolean {
	if (!motionBudget.allowTurn(milestone)) {
		pendingTurn = null;
		return false;
	}
	pendingTurn = { milestone, at: now };
	return true;
}

/** 只看不取：有登记的翻页时，换页交给翻页，不再走视图过渡。 */
export function hasPendingTurn(now: number = performance.now()): boolean {
	return pendingTurn !== null && now - pendingTurn.at <= TURN_TTL_MS;
}

/** 页面层换页时调用：有效期内返回里程碑并清除。 */
export function takeTurn(
	now: number = performance.now(),
): TurnMilestone | null {
	const hit = pendingTurn;
	pendingTurn = null;
	if (!hit || now - hit.at > TURN_TTL_MS) return null;
	return hit.milestone;
}

/** 表面打开时持有，关闭时释放；任一持有者存在时页面处于 wait。 */
export function holdStageWait(): () => void {
	waitHolders += 1;
	emit();
	let released = false;
	return () => {
		if (released) return;
		released = true;
		waitHolders -= 1;
		emit();
	};
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

export function useStageWaiting(): boolean {
	return useSyncExternalStore(
		subscribe,
		() => waitHolders > 0,
		() => false,
	);
}

export function resetStageForTest() {
	waitHolders = 0;
	pendingTurn = null;
	emit();
}
