import { frameJson, readSseFrames, type SseFrame } from "../lib/sse";
import {
	API_BASE_URL,
	authenticatedFetch,
	notifyAuthInvalidFromError,
	readApiError,
} from "./http";

// The report stream is served by the TS AI gateway (not part of the Python OpenAPI),
// so the event payload contract is declared here. It mirrors what the backend's
// `/internal/canopy/{uid}/report-validate` accepts and returns.
export interface ReportEvidence {
	id: string;
	kind: "path" | "quiz" | "chapter" | "weakness" | "textbook";
	title: string;
	detail: string;
	course_id?: string | null;
}
export interface ReportInsight {
	title: string;
	body: string;
	/** Verbatim ids from this report's evidence catalogue. */
	evidence_ids: string[];
}
export interface ReportAction {
	title: string;
	body: string;
	evidence_ids: string[];
	check: string;
	course_id?: string | null;
}
export interface GrowthReport {
	overview: string;
	strengths: ReportInsight[];
	improvements: ReportInsight[];
	actions: ReportAction[];
	generated_at: string;
	stats: { passed_chapters: number; tested_chapters: number; attempts: number };
	evidence: ReportEvidence[];
	coverage: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === "object";
}

function isInsight(value: unknown): boolean {
	return (
		isRecord(value) &&
		typeof value.title === "string" &&
		typeof value.body === "string" &&
		Array.isArray(value.evidence_ids) &&
		value.evidence_ids.every((id) => typeof id === "string")
	);
}

function parseReport(value: unknown): GrowthReport {
	if (
		!isRecord(value) ||
		typeof value.overview !== "string" ||
		typeof value.generated_at !== "string" ||
		!Number.isFinite(Date.parse(value.generated_at)) ||
		typeof value.coverage !== "string" ||
		!isRecord(value.stats) ||
		![
			value.stats.passed_chapters,
			value.stats.tested_chapters,
			value.stats.attempts,
		].every((n) => typeof n === "number" && Number.isInteger(n) && n >= 0) ||
		!Array.isArray(value.strengths) ||
		!value.strengths.every(isInsight) ||
		!Array.isArray(value.improvements) ||
		!value.improvements.every(isInsight) ||
		!Array.isArray(value.actions) ||
		!value.actions.every(
			(a) =>
				isInsight(a) &&
				isRecord(a) &&
				typeof a.check === "string" &&
				(a.course_id == null || typeof a.course_id === "string"),
		) ||
		!Array.isArray(value.evidence) ||
		!value.evidence.every(
			(e) =>
				isRecord(e) &&
				typeof e.id === "string" &&
				typeof e.title === "string" &&
				typeof e.detail === "string" &&
				["path", "quiz", "chapter", "weakness", "textbook"].includes(
					String(e.kind),
				) &&
				(e.course_id == null || typeof e.course_id === "string"),
		)
	) {
		throw new Error("成长报告数据格式不正确，请重新生成。");
	}
	return value as unknown as GrowthReport;
}

/** 报告流里的一帧（交给 AI 动作运行时归约成“收集 → 分析 → 撰写”三个单元）。 */
export interface ReportFrame {
	event: string;
	data: Record<string, unknown>;
}

function handleEvent(
	frame: SseFrame,
	onFrame: (frame: ReportFrame) => void,
): GrowthReport | null {
	const value = frameJson(frame);
	const data = isRecord(value) ? value : {};
	if (frame.event === "report_completed") {
		const report = parseReport(value);
		onFrame({ event: frame.event, data: {} });
		return report;
	}
	onFrame({ event: frame.event, data });
	if (frame.event === "report_error")
		throw new Error(
			typeof data.message === "string" ? data.message : "成长报告生成失败。",
		);
	return null;
}

export async function streamGrowthReport(
	token: string,
	signal: AbortSignal,
	onFrame: (frame: ReportFrame) => void,
): Promise<GrowthReport> {
	const response = await authenticatedFetch(
		`${API_BASE_URL}/api/branch/canopy/report/stream`,
		{
			method: "POST",
			headers: { Authorization: `Bearer ${token}` },
			signal,
		},
	);
	if (!response.ok) {
		const error = await readApiError(response);
		notifyAuthInvalidFromError(response, error);
		throw new Error(
			typeof error?.detail === "string"
				? error.detail
				: "成长报告生成失败，请重试。",
		);
	}
	if (!response.body) throw new Error("报告连接不可用，请重试。");
	for await (const frame of readSseFrames(response.body, { signal })) {
		const report = handleEvent(frame, onFrame);
		if (report) return report;
	}
	throw new Error("报告连接已中断，请重新生成。");
}
