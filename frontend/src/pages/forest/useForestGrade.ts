import { useCallback, useRef, useState } from "react";
import {
	actionStore,
	createFrameChannel,
	FOREST_SUBMIT_ANCHOR,
	type FrameChannel,
	forestGradeAdapter,
	forestGradeKey,
	forestGradeUnitId,
	useActionState,
} from "../../lib/ai-action";
import type { ForestSubmitStreamEvent } from "../../types/forest";

/** 每一步在滑块轨道上显示的文字（与后端 status.message 一致）。 */
const STEP_TEXT = {
	grade: "正在批改你的答案…",
	analyze: "正在分析学习进度…",
} as const;

export interface ForestGradeRun {
	/** 把提交流的事件交给运行时。 */
	push(event: ForestSubmitStreamEvent): void;
	/** 请求失败（含 HTTP 错误、断线）：给运行时一个中文失败原因。 */
	fail(message: string): void;
	end(): void;
}

/**
 * 测验提交接入 AI 动作运行时（docs/ui-design/12 §11.1）：
 * 请求仍由页面发（草稿、待确认提交、按编号查询都不变），页面把事件推进帧通道，
 * 运行时据此推进“批改 → 分析”两个单元，在场层的视线落到提交控件上。
 */
export function useForestGrade(quizId: string | null) {
	const key = forestGradeKey(quizId ?? "none");
	const state = useActionState(key);
	const [failureKey, setFailureKey] = useState(0);
	const channelRef = useRef<FrameChannel | null>(null);

	const begin = useCallback((): ForestGradeRun => {
		channelRef.current?.end();
		const channel = createFrameChannel();
		channelRef.current = channel;
		actionStore.start(
			key,
			forestGradeAdapter,
			{ channel },
			FOREST_SUBMIT_ANCHOR,
		);
		return {
			push(event) {
				if (event.event === "status")
					channel.push({ event: "status", data: { phase: event.phase ?? "" } });
				else if (event.event === "done")
					channel.push({ event: "done", data: {} });
				else if (event.event === "error")
					channel.push({
						event: "error",
						data: { message: event.message ?? "" },
					});
			},
			fail(message) {
				channel.push({ event: "error", data: { message } });
				setFailureKey((n) => n + 1);
			},
			end: () => channel.end(),
		};
	}, [key]);

	const growing = state
		? (Object.keys(STEP_TEXT) as (keyof typeof STEP_TEXT)[]).find(
				(step) => state.units[forestGradeUnitId(step)]?.state === "growing",
			)
		: undefined;
	return {
		begin,
		failureKey,
		stepText: growing ? STEP_TEXT[growing] : null,
	};
}
