import { useEffect, useState } from "react";
import { actionStore } from "../../lib/ai-action";

/**
 * 读屏播报（VS-8）：每节完成播报一次；暂停、失败、完成各播报一次。
 * 直接听运行时信号，而不是从渲染结果反推，避免重复播报。
 */
export function useLeafAnnouncer(
	key: string | null,
	titleOf: (sectionId: string) => string,
): string {
	const [message, setMessage] = useState("");
	useEffect(() => {
		if (!key) return undefined;
		return actionStore.observe((signal) => {
			if (signal.key !== key) return;
			if (signal.type === "unit") {
				if (signal.unit.step === "compose" && signal.unit.state === "ready")
					setMessage(`${titleOf(signal.unit.group)} 已生成`);
				return;
			}
			const notice = actionStore.getState(key)?.notice;
			const phrases: Partial<Record<string, string>> = {
				paused: "已暂停生成，已完成的部分都保存好了",
				failed: `生成没有完成：${notice?.message ?? "请稍后重试"}`,
				partial: "本章大部分已生成，有小节没有完成，可以重试",
				succeeded: "本章内容已全部生成",
			};
			const phrase = phrases[signal.phase];
			if (phrase) setMessage(phrase);
		});
	}, [key, titleOf]);
	return message;
}
