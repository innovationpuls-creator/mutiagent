import { useCallback } from "react";

type MermaidInstance = typeof import("mermaid").default;

let loading: Promise<MermaidInstance> | null = null;

/**
 * mermaid 很大：只在真的要画图时才加载并初始化，全站只做一次。
 * 以前每个开了 enableMermaid 的 Markdown 一挂载就加载，没有图的正文也付出模块求值的长任务。
 */
function loadMermaid(): Promise<MermaidInstance> {
	loading ??= import("mermaid")
		.then((module) => {
			const m = module.default ?? (module as unknown as MermaidInstance);
			m.initialize({
				startOnLoad: false,
				theme: "default",
				securityLevel: "strict",
				htmlLabels: false,
			});
			return m;
		})
		.catch((error: unknown) => {
			// 失败不记住：下一张图会重新加载。
			loading = null;
			throw error;
		});
	return loading;
}

export function useMermaid(enabled = true) {
	const renderDiagram = useCallback(
		async (code: string): Promise<string> => {
			if (!enabled) return code;
			const source = `<pre class="mermaid-error">${code}</pre>`;
			let mermaid: MermaidInstance;
			try {
				mermaid = await loadMermaid();
			} catch (error) {
				console.warn("Mermaid loading failed", error);
				// 有的浏览器会记住取失败的文件，要刷新整页才会再取（见 lib/pageRecovery）。
				return `<p>流程图没有加载成功，下面是图的源码。连上网络后刷新页面可以看到图。</p>${source}`;
			}
			try {
				const id = `mermaid-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
				const { svg } = await mermaid.render(id, code);
				return svg;
			} catch (error) {
				console.warn("Mermaid rendering failed", error);
				return source;
			}
		},
		[enabled],
	);
	return { renderDiagram };
}
