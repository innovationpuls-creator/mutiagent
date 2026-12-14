import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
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

/**
 * 某个动作成功时调用一次（取代 window 自定义事件桥：数据该刷新时由运行时告诉页面）。
 * 只认“进入 succeeded”这一次转换；页面挂载前就已成功的动作不会补调。
 */
export function useActionSucceeded(
	keys: readonly string[],
	onSucceeded: (key: string) => void,
	store: ActionStore = actionStore,
): void {
	const handler = useRef(onSucceeded);
	handler.current = onSucceeded;
	const joined = keys.join("\n");
	useEffect(() => {
		const watched = new Set(joined.split("\n"));
		return store.observe((signal) => {
			if (
				signal.type === "phase" &&
				signal.phase === "succeeded" &&
				watched.has(signal.key)
			)
				handler.current(signal.key);
		});
	}, [joined, store]);
}
