import { useCallback, useSyncExternalStore } from "react";
import { type ActionStore, actionStore } from "./store";
import type { ActionState, Unit } from "./types";

/** 订阅一个动作的完整状态；动作不存在时返回 undefined。 */
export function useActionState(
	key: string,
	store: ActionStore = actionStore,
): ActionState | undefined {
	const subscribe = useCallback(
		(listener: () => void) => store.subscribe(key, listener),
		[key, store],
	);
	return useSyncExternalStore(subscribe, () => store.getState(key));
}

/**
 * 只订阅一个单元：其他单元变化时返回同一引用，组件不重渲染（RT-3、RT-8）。
 */
export function useActionUnit(
	key: string,
	unitId: string,
	store: ActionStore = actionStore,
): Unit | undefined {
	const subscribe = useCallback(
		(listener: () => void) => store.subscribe(key, listener),
		[key, store],
	);
	return useSyncExternalStore(
		subscribe,
		() => store.getState(key)?.units[unitId],
	);
}
