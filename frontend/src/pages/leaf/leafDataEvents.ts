/**
 * 叶茂数据变了（例如在聊天里生成了课程大纲），叶茂页据此静默刷新。
 * 只是“数据已失效”的信号，不承载生成进度；进度由 lib/ai-action 运行时负责。
 */
export const LEAF_DATA_CHANGED_EVENT = "onetree:leaf-data-changed";

export function notifyLeafDataChanged(courseId: string) {
	window.dispatchEvent(
		new CustomEvent(LEAF_DATA_CHANGED_EVENT, { detail: { courseId } }),
	);
}

export function onLeafDataChanged(
	courseId: string,
	handler: () => void,
): () => void {
	const listener = (event: Event) => {
		const detail =
			event instanceof CustomEvent
				? (event.detail as { courseId?: unknown })
				: null;
		if (detail?.courseId === courseId) handler();
	};
	window.addEventListener(LEAF_DATA_CHANGED_EVENT, listener);
	return () => window.removeEventListener(LEAF_DATA_CHANGED_EVENT, listener);
}
