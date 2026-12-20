import { useCallback, useMemo } from "react";

/**
 * 每门课上次读到哪一节：只存在这台设备的 localStorage 里（没有服务端记录），
 * 换设备、清缓存、隐私模式下读不到。叶茂打开课程时回到这一节，萌芽、成森也可以读它，
 * 但不能把它说成“已读”——它只表示“上次停在这里”。
 */
export function readingPositionKey(
	userUid: string | undefined,
	courseNodeId: string | undefined,
): string {
	return `onetree:reading:${userUid}:${courseNodeId}`;
}

/** 上次读到的小节 id；读不到（没有记录或存储不可用）时为 null。 */
export function readReadingPosition(
	userUid: string | undefined,
	courseNodeId: string | undefined,
): string | null {
	try {
		return localStorage.getItem(readingPositionKey(userUid, courseNodeId));
	} catch {
		return null;
	}
}

export function writeReadingPosition(
	userUid: string | undefined,
	courseNodeId: string | undefined,
	sectionId: string,
): void {
	try {
		localStorage.setItem(readingPositionKey(userUid, courseNodeId), sectionId);
	} catch {
		/* 存储不可用时照常阅读，只是下次不会回到这一节。 */
	}
}

/** 叶茂用：打开时读一次上次的位置，切换小节时记下。 */
export function useRememberedSection(
	userUid: string | undefined,
	courseNodeId: string | undefined,
) {
	const remembered = useMemo(
		() => readReadingPosition(userUid, courseNodeId),
		[userUid, courseNodeId],
	);
	const remember = useCallback(
		(sectionId: string) =>
			writeReadingPosition(userUid, courseNodeId, sectionId),
		[userUid, courseNodeId],
	);
	return { remembered, remember };
}
