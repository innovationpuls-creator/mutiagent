import type { FrameChannel } from "../channel";
import type { ActionAdapter, ActionFrame, ActionState } from "../types";
import { createStepFlow } from "./stepFlow";

/** 成长报告的三步，顺序即界面上的顺序（docs/ui-design/12 §5.2）。 */
export const CANOPY_REPORT_STEPS = ["collect", "analyze", "write"] as const;
export type CanopyReportStep = (typeof CANOPY_REPORT_STEPS)[number];

export const CANOPY_REPORT_ANCHOR = "canopy-report";
const FALLBACK_ERROR = "成长报告暂时未能生成，请稍后重试。";

/** 网关 report_stage.stage → 步骤 */
const STAGE_STEP: Record<string, CanopyReportStep> = {
	collecting: "collect",
	analyzing: "analyze",
	writing: "write",
};

const flow = createStepFlow("report", CANOPY_REPORT_STEPS);

export interface CanopyReportParams {
	channel: FrameChannel;
}

export function canopyReportKey(uid: string): string {
	return `canopy.report:${uid}`;
}

export function canopyReportUnitId(step: CanopyReportStep): string {
	return flow.unitId(step);
}

/** 纯函数：未知或残缺的帧原样返回（同一引用）。 */
export function reduceCanopyReport(
	state: ActionState,
	frame: ActionFrame,
): ActionState {
	if (frame.event === "report_stage") {
		const step = STAGE_STEP[String(frame.data.stage)];
		return step ? flow.advanceTo(state, step) : state;
	}
	if (frame.event === "report_completed") return flow.finish(state);
	if (frame.event === "report_error") {
		const message =
			typeof frame.data.message === "string" && frame.data.message.trim()
				? frame.data.message
				: FALLBACK_ERROR;
		return flow.fail(state, message);
	}
	return state;
}

export const canopyReportAdapter: ActionAdapter<CanopyReportParams> = {
	kind: "canopy.report",
	// 页面持有请求（报告正文只在完成帧里，由页面解析）；帧经通道交给运行时。
	start: (params, signal) => params.channel.frames(signal),
	reduce: reduceCanopyReport,
	// 报告不落库，中断后只能重新生成。
	canResume: () => false,
	anchorOf: () => CANOPY_REPORT_ANCHOR,
};
