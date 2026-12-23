import { useCallback } from "react";

type MermaidInstance = typeof import("mermaid").default;

let loading: Promise<MermaidInstance> | null = null;

/**
 * mermaid 很大：只在真的要画图时才加载并初始化，全站只做一次。
 * 以前每个开了 enableMermaid 的 Markdown 一挂载就加载，没有图的正文也付出模块求值的长任务。
 */
function loadMermaid(): Promise<MermaidInstance> {
	loading ??= import("mermaid").then((module) => {
		const m = module.default ?? (module as unknown as MermaidInstance);
		m.initialize({
			startOnLoad: false,
			theme: "default",
			securityLevel: "strict",
			htmlLabels: false,
		});
		return m;
	});
	return loading;
}

export function useMermaid(enabled = true) {
	const renderDiagram = useCallback(
		async (code: string): Promise<string> => {
			if (!enabled) return code;
			try {
				const mermaid = await loadMermaid();
				const id = `mermaid-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
				const { svg } = await mermaid.render(id, code);
				return svg;
			} catch (error) {
				console.warn("Mermaid rendering failed", error);
				return `<pre class="mermaid-error">${code}</pre>`;
			}
		},
		[enabled],
	);
	return { renderDiagram };
}
