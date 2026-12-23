import { Link } from "react-router-dom";
import type { useQuizDraft } from "../../lib/quizDraft/useQuizDraft";
import { formatClock } from "./forestResult";

type Draft = ReturnType<typeof useQuizDraft>;

/** 底栏左侧一行：已保存到本机 · 14:31；保存中、失败、冲突时是对应的原话。 */
export function ForestSaveStatus({ draft }: { draft: Draft }) {
	const saved = draft.message === "已保存到本机";
	const time =
		saved && draft.savedAt
			? formatClock(new Date(draft.savedAt).toISOString())
			: "";
	const warn = draft.dirty || draft.conflict;
	return (
		<p
			className="stage-note forest-save-status"
			data-tone={!draft.message ? undefined : warn ? "warn" : "ok"}
			aria-live="polite"
		>
			{draft.message}
			{time && ` · ${time}`}
		</p>
	);
}

interface ForestDraftActionsProps {
	draft: Draft;
	isSubmitting: boolean;
	submissionInvalid: boolean;
	onReloadFailed(): void;
	onConfirm(): void;
	onRetrySubmit(): void;
}

/**
 * 草稿与待确认提交的操作（作答面最下面一行）：保存失败可重试；另一窗口改过时选读取或保留；
 * 提交结果没确认时可以重新查询、用原答案重试或返回章节列表。没有要做的事时整行不出现。
 */
export function ForestDraftActions({
	draft,
	isSubmitting,
	submissionInvalid,
	onReloadFailed,
	onConfirm,
	onRetrySubmit,
}: ForestDraftActionsProps) {
	const retrySave = draft.dirty || draft.conflict;
	const pending = Boolean(draft.pending) && !isSubmitting && !submissionInvalid;
	if (!retrySave && !pending && !draft.notice) return null;
	return (
		<div className="forest-draft-actions">
			{draft.notice && (
				<p className="stage-note" role="status">
					{draft.notice}
				</p>
			)}
			{retrySave && (
				<button
					type="button"
					className="forest-text-button"
					onClick={() => void draft.save().catch(() => {})}
				>
					重试保存
				</button>
			)}
			{draft.conflict && (
				<>
					<button
						type="button"
						className="forest-text-button"
						onClick={() => void draft.reload().catch(onReloadFailed)}
					>
						读取已保存草稿
					</button>
					<button
						type="button"
						className="forest-text-button"
						onClick={() => void draft.save(true).catch(() => {})}
					>
						保留当前输入
					</button>
				</>
			)}
			{pending && (
				<>
					<button
						type="button"
						className="forest-text-button"
						onClick={onConfirm}
					>
						重新查询提交结果
					</button>
					<button
						type="button"
						className="forest-text-button"
						onClick={onRetrySubmit}
					>
						使用原答案重试
					</button>
					<Link className="forest-text-button" to="/forest">
						返回章节列表
					</Link>
				</>
			)}
		</div>
	);
}
