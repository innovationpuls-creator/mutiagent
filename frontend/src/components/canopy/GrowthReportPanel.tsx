import { ArrowUpRight, ChartSpline, Leaf, RotateCcw } from "lucide-react";
import { useNavigate } from "react-router-dom";
import type {
	GrowthReport,
	ReportAction,
	ReportEvidence,
	ReportInsight,
} from "../../api/growthReport";
import {
	type ActionState,
	CANOPY_REPORT_ANCHOR,
	CANOPY_REPORT_STEPS,
	type CanopyReportStep,
	canopyReportUnitId,
	type UnitState,
} from "../../lib/ai-action";
import { Grow } from "../../lib/motion";
import { anchorProps } from "../../lib/presence";
import { CoverArt } from "../brand/CoverArt";
import { Button } from "../ui/Button";
import "./growth-report.css";

/** 每一步的名字与进行中的说法（报告卡里原地显示）。 */
const STEPS: Record<CanopyReportStep, { name: string; doing: string }> = {
	collect: { name: "整理学习记录", doing: "正在整理学习记录" },
	analyze: { name: "分析测验表现", doing: "正在分析测验表现" },
	write: { name: "撰写报告", doing: "正在撰写报告" },
};

const STATE_TEXT: Record<UnitState, string> = {
	seed: "等待",
	growing: "进行中",
	ready: "完成",
	failed: "未完成",
	skipped: "跳过",
};

function EvidenceDetails({
	ids,
	evidence,
}: {
	ids: string[];
	evidence: ReportEvidence[];
}) {
	const sources = evidence.filter((item) => ids.includes(item.id));
	return (
		<details className="growth-report-evidence">
			<summary>查看依据 · {sources.length}</summary>
			{sources.map((item) => (
				<div key={item.id}>
					<strong>{item.title}</strong>
					<p>{item.detail}</p>
				</div>
			))}
		</details>
	);
}

function InsightColumn({
	title,
	items,
	evidence,
	empty,
}: {
	title: string;
	items: ReportInsight[];
	evidence: ReportEvidence[];
	empty: string;
}) {
	return (
		<section className="growth-report-column">
			<h3>{title}</h3>
			{items.length ? (
				items.map((item) => (
					<article key={`${item.title}-${item.evidence_ids.join()}`}>
						<h4>{item.title}</h4>
						<p>{item.body}</p>
						<EvidenceDetails ids={item.evidence_ids} evidence={evidence} />
					</article>
				))
			) : (
				<p className="growth-report-muted">{empty}</p>
			)}
		</section>
	);
}

function ActionItem({
	action,
	index,
	evidence,
}: {
	action: ReportAction;
	index: number;
	evidence: ReportEvidence[];
}) {
	const navigate = useNavigate();
	return (
		<article className="growth-report-action">
			<span className="growth-report-number" aria-hidden="true">
				{String(index + 1).padStart(2, "0")}
			</span>
			<div>
				<h4>{action.title}</h4>
				<p>{action.body}</p>
				<p className="growth-report-check">
					<span>完成标准</span>
					{action.check}
				</p>
				<EvidenceDetails ids={action.evidence_ids} evidence={evidence} />
				{action.course_id && (
					<Button
						variant="ghost"
						size="sm"
						icon={<ArrowUpRight size={16} aria-hidden="true" />}
						onClick={() =>
							navigate(`/leaf/${encodeURIComponent(action.course_id ?? "")}`)
						}
					>
						前往对应课程
					</Button>
				)}
			</div>
		</article>
	);
}

function ReportStats({ report }: { report: GrowthReport }) {
	return (
		<dl className="growth-report-stats">
			<div>
				<dt>已通关章节</dt>
				<dd>
					{report.stats.passed_chapters}
					<span>章</span>
				</dd>
			</div>
			<div>
				<dt>参与测验章节</dt>
				<dd>
					{report.stats.tested_chapters}
					<span>章</span>
				</dd>
			</div>
			<div>
				<dt>累计作答</dt>
				<dd>
					{report.stats.attempts}
					<span>次</span>
				</dd>
			</div>
		</dl>
	);
}

function ReportBody({ report }: { report: GrowthReport }) {
	return (
		<>
			<p className="growth-report-overview">{report.overview}</p>
			<ReportStats report={report} />
			<div className="growth-report-insights">
				<InsightColumn
					title="已表现出的优势"
					items={report.strengths}
					evidence={report.evidence}
					empty={
						report.stats.attempts
							? "现有记录还不足以归纳稳定优势，继续通过练习积累证据。"
							: "尚无测验记录，学习表现待验证。"
					}
				/>
				<InsightColumn
					title="值得巩固的内容"
					items={report.improvements}
					evidence={report.evidence}
					empty="当前记录没有足够依据指出具体薄弱点。"
				/>
			</div>
			<section className="growth-report-actions">
				<h3>下一步，继续生长</h3>
				{report.actions.length ? (
					report.actions.map((action, index) => (
						<ActionItem
							key={`${action.title}-${action.evidence_ids.join()}`}
							action={action}
							index={index}
							evidence={report.evidence}
						/>
					))
				) : (
					<p className="growth-report-muted">
						先完善学习画像与路径，再开始课程学习。
					</p>
				)}
			</section>
			<details className="growth-report-coverage">
				<summary>数据范围与统计口径</summary>
				<p>{report.coverage}</p>
				<p>
					通关章节依据章节通关记录；参与测验章节按课程与章节去重；累计作答包含重复尝试。
				</p>
			</details>
		</>
	);
}

interface ReportPanelProps {
	report: GrowthReport | null;
	/** 本次生成的动作状态（运行时提供）；从没生成过时为 undefined。 */
	action: ActionState | undefined;
	busy: boolean;
	error: string | null;
	disabled?: boolean;
	onGenerate: () => void;
}

function triggerLabel(report: GrowthReport | null, busy: boolean) {
	if (busy) return "正在生成成长报告…";
	return report ? "重新生成" : "生成成长报告";
}

function ReportHeader({
	report,
	busy,
	disabled,
	onGenerate,
}: Pick<ReportPanelProps, "report" | "busy" | "disabled" | "onGenerate">) {
	return (
		<header className="growth-report-header" data-has-report={Boolean(report)}>
			<div className="growth-report-intro">
				<span className="growth-report-eyebrow">
					<Leaf size={16} aria-hidden="true" /> 每一步，都在生长
				</span>
				<h2>AI 成长报告</h2>
				<p className="growth-report-muted">
					{report
						? `截至 ${new Date(report.generated_at).toLocaleString("zh-CN", {
								hour12: false,
							})} · 累计学习回顾`
						: "把学习足迹整理成一份清晰的回顾，每条判断都附依据。"}
				</p>
				<Button
					variant={report ? "ghost" : "primary"}
					size="sm"
					className="canopy-report-trigger"
					icon={report ? <RotateCcw size={16} aria-hidden="true" /> : undefined}
					disabled={busy || disabled}
					onClick={onGenerate}
				>
					{triggerLabel(report, busy)}
				</Button>
			</div>
			{/* 封面（和课程卡同一种）：还没有报告时给这张卡一个视觉重心；成长用青绿色调 */}
			<CoverArt className="growth-report-art" tone="sage" seed={0.42}>
				<ChartSpline className="growth-report-art-icon" aria-hidden="true" />
			</CoverArt>
		</header>
	);
}

function currentStepText(action: ActionState): string {
	const current = CANOPY_REPORT_STEPS.find(
		(step) => action.units[canopyReportUnitId(step)]?.state === "growing",
	);
	return current ? STEPS[current].doing : "正在准备生成…";
}

/**
 * 读屏播报：常驻的一个区域，生成中报当前步骤，完成时报“成长报告已生成”。
 * 步骤行在完成时会卸载，播报不能放在它里面，否则读屏只听到“正在撰写报告”就没有下文。
 */
function liveText(
	action: ActionState | undefined,
	busy: boolean,
	error: string | null,
): string {
	if (!action) return "";
	if (busy) return currentStepText(action);
	return !error && action.outcome === "succeeded" ? "成长报告已生成" : "";
}

/** 三步进度：就写在报告卡里，不另起浮层，也不滚动页面（MQ-10）。 */
function ReportSteps({ action }: { action: ActionState }) {
	return (
		<div className="growth-report-progress">
			<p className="growth-report-progress-text" aria-hidden="true">
				{currentStepText(action)}
			</p>
			<ol className="growth-report-steps">
				{CANOPY_REPORT_STEPS.map((step) => {
					const state = action.units[canopyReportUnitId(step)]?.state ?? "seed";
					return (
						<li key={step} data-state={state}>
							<span className="growth-report-step-dot" aria-hidden="true" />
							{STEPS[step].name}
							<span className="sr-only">：{STATE_TEXT[state]}</span>
						</li>
					);
				})}
			</ol>
		</div>
	);
}

/** 失败就地说明（错误写在报告卡里，旧报告保留）。 */
function ReportError({
	error,
	busy,
	onGenerate,
}: Pick<ReportPanelProps, "busy" | "onGenerate"> & { error: string }) {
	return (
		<div className="growth-report-error" role="alert">
			<p>
				<strong>成长报告暂时无法生成</strong>
				{error}
			</p>
			<Button
				variant="secondary"
				size="sm"
				onClick={onGenerate}
				disabled={busy}
			>
				重试
			</Button>
		</div>
	);
}

export function GrowthReportPanel({
	report,
	action,
	busy,
	error,
	disabled,
	onGenerate,
}: ReportPanelProps) {
	return (
		<section
			className="growth-report"
			id="growth-report"
			aria-label="AI 成长报告"
			aria-busy={busy}
			{...anchorProps(CANOPY_REPORT_ANCHOR)}
		>
			<ReportHeader
				report={report}
				busy={busy}
				disabled={disabled}
				onGenerate={onGenerate}
			/>
			<p className="sr-only" role="status">
				{liveText(action, busy, error)}
			</p>
			{busy && action && <ReportSteps action={action} />}
			{error && !busy && (
				<ReportError error={error} busy={busy} onGenerate={onGenerate} />
			)}
			{report && (
				<Grow key={report.generated_at} className="growth-report-body">
					<ReportBody report={report} />
				</Grow>
			)}
		</section>
	);
}
