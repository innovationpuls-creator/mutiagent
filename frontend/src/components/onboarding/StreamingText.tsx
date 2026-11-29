import { useMemo } from "react";
import type { MessageStatus } from "../../types/chat";
import { MarkdownRenderer } from "../markdown";
import { SkeletonBlock } from "./SkeletonBlock";

interface StreamingBlock {
	id: string;
	type: "paragraph" | "table" | "heading" | "divider" | "code" | "list";
	content: string;
	complete: boolean;
}

interface StreamingTextProps {
	content: string;
	status: MessageStatus;
}

function detectBlockType(block: string): StreamingBlock["type"] {
	const trimmed = block.trim();
	if (
		/^\|.*\|/.test(trimmed) &&
		/^\|[-| :]+\|/.test(trimmed.split("\n")[1] || "")
	) {
		return "table";
	}
	if (/^```/.test(trimmed)) return "code";
	if (/^#{1,4}\s/.test(trimmed)) return "heading";
	if (/^(---|\*\*\*|___)$/.test(trimmed)) return "divider";
	if (/^[\s]*[-*+]\s/.test(trimmed) || /^[\s]*\d+[.)]\s/.test(trimmed))
		return "list";
	return "paragraph";
}

function stableBlockId(content: string, index: number): string {
	let hash = 0;
	for (let i = 0; i < Math.min(content.length, 80); i++) {
		hash = ((hash << 5) - hash + content.charCodeAt(i)) | 0;
	}
	return `block-${index}-${hash}`;
}

// 按空行切块，但代码围栏内的空行不算分隔，否则带空行的代码会被拆成碎片
export function splitMarkdownBlocks(content: string): string[] {
	const blocks: string[] = [];
	let current: string[] = [];
	let fence: string | null = null;
	const flush = () => {
		if (current.length > 0) blocks.push(current.join("\n"));
		current = [];
	};
	for (const line of content.split("\n")) {
		const marker = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
		if (marker) {
			if (fence === null) fence = marker[0];
			else if (marker[0] === fence) fence = null;
		}
		if (fence === null && line.trim() === "" && !marker) flush();
		else current.push(line);
	}
	flush();
	return blocks;
}

export function StreamingText({ content, status }: StreamingTextProps) {
	const isStreaming = status === "streaming" || status === "pending";

	const blocks = useMemo(() => {
		const rawBlocks = splitMarkdownBlocks(content);
		return rawBlocks
			.filter((b) => b.trim().length > 0)
			.map((blockContent, i) => ({
				id: stableBlockId(blockContent, i),
				type: detectBlockType(blockContent),
				content: blockContent,
				complete: !isStreaming || i < rawBlocks.length - 1,
			}));
	}, [content, isStreaming]);

	if (status === "pending" && !content) return null;

	if (status === "error" && content) {
		return (
			<MarkdownRenderer content={content} variant="compact" enableMath={true} />
		);
	}

	if (blocks.length === 0) {
		return isStreaming ? <SkeletonBlock type="paragraph" /> : null;
	}

	return (
		<div>
			{blocks.map((block) => {
				if (!block.complete) {
					return <SkeletonBlock key={block.id} type={block.type} />;
				}

				const isLastBlock = block.id === blocks[blocks.length - 1]?.id;
				const showCursor = isStreaming && isLastBlock && block.complete;

				return (
					<div key={block.id} data-block-type={block.type}>
						<MarkdownRenderer
							content={block.content}
							variant="compact"
							enableMath={true}
							className={showCursor ? "streaming-cursor" : ""}
						/>
					</div>
				);
			})}
		</div>
	);
}
