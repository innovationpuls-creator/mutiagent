import type { SproutPathNode } from "./sproutStageModel";

/**
 * 舞台大句下面的三节点短路径：上一步 / 现在 / 下一步。
 * 节点数固定为 3，几何不跟课程的章节数、小节数走；“现在”在宽屏只留眉题（大句已经说了）。
 */
export function SproutPath({
	nodes,
}: {
	nodes: readonly [SproutPathNode, SproutPathNode, SproutPathNode];
}) {
	return (
		<ol className="sprout-path" aria-label="学习路径：上一步、现在、下一步">
			{nodes.map((node) => (
				<li
					key={node.key}
					className="sprout-step"
					data-mark={node.mark}
					aria-current={node.mark === "now" ? "step" : undefined}
				>
					<span className="sprout-node" aria-hidden="true" />
					<span className="sprout-step-key">{node.key}</span>
					<span className="sprout-step-title">{node.title}</span>
					<span className="sprout-step-note">{node.note}</span>
				</li>
			))}
		</ol>
	);
}
