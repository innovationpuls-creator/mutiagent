import { useLayoutEffect, useRef } from "react";
import { useAiWidget } from "../../contexts/AiWidgetContext";
import { registerPageMascot } from "../../lib/pageMascot";
import { Mascot, type MascotLook, type MascotMode } from "./Mascot";

interface PageAiMascotProps {
	/** stage：舞台位 112px；perch：栖在焦点物顶沿 88px。窄屏都是 64px。 */
	size?: "stage" | "perch";
	look?: MascotLook;
	mode?: MascotMode;
	/** 读屏名：说清点了会怎样。 */
	label?: string;
	className?: string;
}

/**
 * 页面里的 AI 角色，同时是打开 AI 对话的入口（每屏一个角色，文档 16）。
 * 它在视口里时，右下角的全局 AI 小部件把自己的角色藏起来；点它打开的是同一个全局对话，
 * 对话从它的位置长出、收起时缩回它。不做循环动画。
 */
export function PageAiMascot({
	size = "perch",
	look,
	mode = "follow",
	label = "问 AI 助教",
	className,
}: PageAiMascotProps) {
	const ref = useRef<HTMLButtonElement>(null);
	const { setWidgetState } = useAiWidget();
	useLayoutEffect(() => {
		const el = ref.current;
		return el ? registerPageMascot(el) : undefined;
	}, []);
	return (
		<button
			ref={ref}
			type="button"
			className={`page-ai-mascot${className ? ` ${className}` : ""}`}
			aria-label={label}
			data-page-mascot=""
			onClick={() => setWidgetState("EXPANDED")}
		>
			<Mascot size={size} look={look} mode={mode} still />
		</button>
	);
}
