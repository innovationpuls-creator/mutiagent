import { useEffect, useState } from "react";
import { fetchProfileDashboard } from "../../api/profile";

/** 打开一段新对话时，学生已经有什么：决定开场白和建议怎么写。 */
export interface ReturningContext {
	hasProfile: boolean;
	/** 当前在学的课程名；还没有学习路径时为 null。 */
	currentCourse: string | null;
}

/**
 * 只在对话为空时读一次画像概览。读失败就当新同学处理——开场白写错一句，
 * 比让对话框一直转圈或报错更好恢复。
 */
export function useReturningContext(
	token: string | null,
	enabled: boolean,
): ReturningContext | null {
	const [context, setContext] = useState<ReturningContext | null>(null);
	useEffect(() => {
		if (!enabled || !token || context) return;
		let cancelled = false;
		fetchProfileDashboard(token)
			.then((data) => {
				if (cancelled) return;
				setContext({
					hasProfile: Boolean(data.hasCompleteProfile),
					currentCourse:
						data.todayLearning.currentLearningCourse?.course_or_chapter_theme ??
						null,
				});
			})
			.catch(() => {
				if (!cancelled) setContext({ hasProfile: false, currentCourse: null });
			});
		return () => {
			cancelled = true;
		};
	}, [enabled, token, context]);
	return context;
}

export function chatTitle(
	context: ReturningContext | null,
	isLearningPathStage: boolean,
): string {
	if (isLearningPathStage) return "学习路径对话";
	return context?.hasProfile ? "调整画像与路径" : "基础画像对话";
}

const NEW_STUDENT_SUGGESTIONS = [
	"我是大一软件工程，想打好编程基础",
	"我数学比较弱，想先补高数",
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
	onPick,
}: {
	context: ReturningContext | null;
	onPick: (text: string) => void;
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
