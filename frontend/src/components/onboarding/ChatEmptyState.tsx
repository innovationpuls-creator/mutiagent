import { Undo2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { fetchProfileDashboard } from "../../api/profile";
import type { PendingDraft } from "../../api/studentState";
import { Button } from "../ui/Button";

/** 打开一段新对话时，学生已经有什么：决定开场白和建议怎么写。 */
export interface ReturningContext {
	hasProfile: boolean;
	/** 当前在学的课程名；还没有学习路径时为 null。 */
	currentCourse: string | null;
}

/**
 * 每次打开对话框读一次画像概览，开新对话时再读一次（上一段可能刚建好画像）。
 * 读失败时沿用已读到的，一次都没读到就当新同学处理——开场白写错一句，
 * 比让对话框一直转圈或报错更好恢复。
 */
export function useReturningContext(
	token: string | null,
	enabled: boolean,
): { context: ReturningContext | null; refresh: () => void } {
	const [context, setContext] = useState<ReturningContext | null>(null);
	const [version, setVersion] = useState(0);
	const loadedVersion = useRef<number | null>(null);
	useEffect(() => {
		if (!enabled || !token || loadedVersion.current === version) return;
		let cancelled = false;
		fetchProfileDashboard(token)
			.then((data) => {
				if (cancelled) return;
				loadedVersion.current = version;
				setContext({
					hasProfile: Boolean(data.hasCompleteProfile),
					currentCourse:
						data.todayLearning.currentLearningCourse?.course_or_chapter_theme ??
						null,
				});
			})
			.catch(() => {
				if (cancelled) return;
				loadedVersion.current = version;
				setContext(
					(current) => current ?? { hasProfile: false, currentCourse: null },
				);
			});
		return () => {
			cancelled = true;
		};
	}, [enabled, token, version]);
	const refresh = useCallback(() => setVersion((value) => value + 1), []);
	return { context, refresh };
}

export function chatTitle(
	context: ReturningContext | null,
	isLearningPathStage: boolean,
): string {
	if (isLearningPathStage) return "学习路径对话";
	return context?.hasProfile ? "调整画像与路径" : "基础画像对话";
}

const NEW_STUDENT_SUGGESTIONS = [
	"我是大一护理专业，想先打好基础医学",
	"我大二学历史，论文写作比较弱",
	"我学机械，大三，想把课程设计做好",
];

function returningSuggestions(context: ReturningContext): string[] {
	const suggestions = [
		"这周时间比较少，节奏放慢一点",
		"我的目标变了，帮我更新画像",
	];
	if (context.currentCourse)
		suggestions.push(`${context.currentCourse}有点难，想多些例题`);
	return suggestions;
}

/**
 * 空对话的开场：新同学说明要先建画像；已经建好画像的同学直接说能调整什么，
 * 不再把"告诉我你的年级、专业"再问一遍。建议只填进输入框，由学生自己决定发不发。
 */
export function ChatEmptyState({
	context,
	draft,
	previousSessionId,
	onPick,
	onResumeDraft,
	onReturn,
}: {
	context: ReturningContext | null;
	/** 之前没确认完的课程草案；有就先给出继续的入口。 */
	draft: PendingDraft | null;
	/** 刚离开的那段对话；没有主动开过新对话时为 null。 */
	previousSessionId: string | null;
	onPick: (text: string) => void;
	onResumeDraft: (draft: PendingDraft) => void;
	onReturn: (sessionId: string) => void;
}) {
	const returning = Boolean(context?.hasProfile);
	const suggestions =
		context && returning
			? returningSuggestions(context)
			: NEW_STUDENT_SUGGESTIONS;
	return (
		<div className="chat-empty-state">
			<p>
				{returning
					? `你的画像已经建好${context?.currentCourse ? `，正在学《${context.currentCourse}》` : ""}。想改目标、节奏或学习路径，直接告诉我，我会更新画像；需要时再重新排课程。`
					: "欢迎！告诉我你的年级、专业、学习目标或当前卡点，我会先整理基础画像，再生成可迭代的学习路径。"}
			</p>
			{draft && (
				<div className="chat-draft-resume">
					<p>
						{draft.gradeName}
						的课程草案还没确认，共 {draft.courseTitles.length} 门课。
					</p>
					<Button
						variant="secondary"
						size="sm"
						onClick={() => onResumeDraft(draft)}
					>
						继续确认课程草案
					</Button>
				</div>
			)}
			{previousSessionId && previousSessionId !== draft?.sessionId && (
				<div className="chat-draft-resume">
					<Button
						variant="secondary"
						size="sm"
						icon={<Undo2 aria-hidden="true" />}
						onClick={() => onReturn(previousSessionId)}
					>
						回到刚才的对话
					</Button>
				</div>
			)}
			{context && (
				<ul className="chat-suggestions" aria-label="可以这样说">
					{suggestions.map((text) => (
						<li key={text}>
							<button type="button" onClick={() => onPick(text)}>
								{text}
							</button>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
