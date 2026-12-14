import { useEffect, useRef, useState } from "react";
import { type GrowthReport, streamGrowthReport } from "../../api/growthReport";
import {
	actionStore,
	CANOPY_REPORT_ANCHOR,
	type CanopyReportStep,
	canopyReportAdapter,
	canopyReportKey,
	createFrameChannel,
	type FrameChannel,
	isActive,
	useActionState,
} from "../../lib/ai-action";

const FALLBACK = "成长报告生成失败，请重试。";

/**
 * 成长报告接入 AI 动作运行时（docs/ui-design/12 §5.2）：请求与报告正文由这里持有，
 * 每一帧推进帧通道，运行时据此推进“收集 → 分析 → 撰写”三个单元，在场层的视线落到报告卡上。
 */
export function useGrowthReport(token: string | null, uid: string | null) {
	const key = canopyReportKey(uid ?? "anonymous");
	const action = useActionState(key);
	const [report, setReport] = useState<GrowthReport | null>(null);
	const [error, setError] = useState<string | null>(null);
	const request = useRef<AbortController | null>(null);
	const channel = useRef<FrameChannel | null>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: Reports are scoped to the authentication token.
	useEffect(() => {
		setReport(null);
		setError(null);
		return () => {
			request.current?.abort();
			request.current = null;
			channel.current?.end();
			channel.current = null;
		};
	}, [token]);

	async function generate() {
		if (!token || request.current) return;
		const controller = new AbortController();
		request.current = controller;
		const frames = createFrameChannel();
		channel.current = frames;
		actionStore.start(
			key,
			canopyReportAdapter,
			{ channel: frames },
			CANOPY_REPORT_ANCHOR,
		);
		setError(null);
		try {
			const result = await streamGrowthReport(token, controller.signal, (f) =>
				frames.push(f),
			);
			if (!controller.signal.aborted) setReport(result);
		} catch (failure) {
			if (controller.signal.aborted) return;
			const message = failure instanceof Error ? failure.message : FALLBACK;
			// 网关的 report_error 已经推过；断线、格式错误等在这里补一个失败帧。
			frames.push({ event: "report_error", data: { message } });
			setError(message);
		} finally {
			frames.end();
			if (request.current === controller) request.current = null;
		}
	}

	const busy = action ? isActive(action.phase) : false;
	return { report, error, busy, action, generate };
}

export type { CanopyReportStep };
