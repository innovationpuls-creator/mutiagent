import { AnimatePresence } from "framer-motion";
import { FileText, Play } from "lucide-react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { MarkdownRenderer } from "../../components/markdown";
import { Button } from "../../components/ui/Button";
import { FeedbackState } from "../../components/ui/FeedbackState";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { VIDEO_SKIPPED_REASON } from "../../lib/ai-action";
import { Grow } from "../../lib/motion";
import type {
	LeafAnimationBlock,
	LeafComposedSection,
	LeafContentBlock,
	LeafSection,
	LeafSectionResourceError,
	LeafVideoBlock,
} from "../../types/leaf";
import {
	ANIMATION_SIZE_MESSAGE,
	composeAnimationDocument,
} from "./animationStage";
import { LeafGrowingSection } from "./LeafGrowingSection";
import { getLeafSectionLabel } from "./leafContentParser";
import { removeParagraph } from "./leafOpenerModel";

interface LeafContentProps {
	section: LeafSection;
	composedSection: LeafComposedSection | null;
	sectionResourceError: LeafSectionResourceError | null;
	/** 首屏已经显示的第一段：正文里跳过它，不重复。 */
	skipParagraph?: string | null;
	/** 小节没有内容时的说明（能不能生成、先生成哪一章）。 */
	emptyNote?: string | null;
	/** 小节没有内容且本章能生成：给“生成本章内容”按钮。要传稳定的函数，便于 memo。 */
	onGenerate?: (() => void) | null;
	/** 正在原位生成：动作键（有旧内容时进度面板显示在其上方）。只传原始值，便于 memo。 */
	growingActionKey?: string | null;
	growingPaused?: boolean;
}

function escapeSvgText(value: string) {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&apos;");
}

function buildFallbackVideoCoverDataUrl(title: string) {
	const safeTitle = title.trim() || "课程视频";
	const svg = [
		"<svg xmlns='http://www.w3.org/2000/svg' width='640' height='360' viewBox='0 0 640 360'>",
		"<rect width='640' height='360' fill='oklch(22% 0.04 220)'/>",
		"<circle cx='320' cy='150' r='54' fill='oklch(76% 0.12 55)' opacity='0.85'/>",
		"<polygon points='305,122 305,178 352,150' fill='oklch(96% 0.025 75)'/>",
		`<text x='320' y='255' text-anchor='middle' font-size='28' fill='oklch(92% 0.025 75)'>${escapeSvgText(safeTitle)}</text>`,
		"</svg>",
	].join("");
	return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function VideoCard({ block, index }: { block: LeafVideoBlock; index: number }) {
	const firstVideo = block.videos[0] ?? null;
	const videoTitle = firstVideo?.title || block.title;
	const fallbackCoverSrc = buildFallbackVideoCoverDataUrl(videoTitle);
	const normalizedCoverUrl = firstVideo?.cover_url.trim() ?? "";
	const [coverSrc, setCoverSrc] = useState(
		normalizedCoverUrl || fallbackCoverSrc,
	);

	useEffect(() => {
		setCoverSrc(normalizedCoverUrl || fallbackCoverSrc);
	}, [fallbackCoverSrc, normalizedCoverUrl]);

	// 视频靠检索，没有合适的就跳过：与生成面板同一句话、中性语气，不当成失败。
	if (block.status !== "available" || !firstVideo?.url) {
		return (
			<p
				className="leaf-media-missing"
				data-tone="skipped"
				key={`${block.brief_id}-${index}`}
			>
				<span className="leaf-media-kind">视频</span>
				{VIDEO_SKIPPED_REASON}
			</p>
		);
	}

	return (
		<section className="leaf-video" key={`${block.brief_id}-${index}`}>
			<a
				href={firstVideo.url}
				target="_blank"
				rel="noreferrer"
				className="leaf-video-link"
			>
				<img
					src={coverSrc}
					alt={videoTitle}
					className="leaf-video-cover"
					onError={() => {
						if (coverSrc !== fallbackCoverSrc) {
							setCoverSrc(fallbackCoverSrc);
						}
					}}
				/>
				<span className="leaf-video-play" aria-hidden="true">
					<Play fill="currentColor" />
				</span>
				<span className="leaf-video-caption">
					<strong>{videoTitle}</strong>
					<span>
						<Play aria-hidden="true" /> 视频资源
					</span>
				</span>
			</a>
		</section>
	);
}

function renderVideo(block: LeafVideoBlock, index: number) {
	return (
		<VideoCard block={block} index={index} key={`${block.brief_id}-${index}`} />
	);
}

function renderAnimation(block: LeafAnimationBlock, index: number) {
	if (block.status !== "available" || !block.html.trim()) {
		return (
			<section
				className="leaf-media-missing"
				key={`${block.brief_id}-${index}`}
			>
				<span className="leaf-media-kind">动画</span>
				<h3 className="leaf-media-title">{block.title}</h3>
				<StatusBadge variant="pill" tone="error" showDot={false}>
					动画生成失败
				</StatusBadge>
			</section>
		);
	}

	return (
		<section className="leaf-animation" key={`${block.brief_id}-${index}`}>
			<header className="leaf-animation-head">
				<span className="leaf-media-kind">互动画布</span>
				<h3 className="leaf-media-title">{block.title}</h3>
			</header>
			<AnimationFrame title={block.title} html={block.html} />
		</section>
	);
}

const MIN_FRAME_HEIGHT = 200;
const MAX_FRAME_HEIGHT = 1400;

/** The animation runs on the shared stage and tells us how tall it is, so the frame fits it. */
function AnimationFrame({ title, html }: { title: string; html: string }) {
	const frameRef = useRef<HTMLIFrameElement>(null);
	const [height, setHeight] = useState<number | null>(null);
	const document = useMemo(() => composeAnimationDocument(html), [html]);

	useEffect(() => {
		const onMessage = (event: MessageEvent) => {
			if (event.source !== frameRef.current?.contentWindow) return;
			const data = event.data as { type?: unknown; height?: unknown } | null;
			if (
				data?.type !== ANIMATION_SIZE_MESSAGE ||
				typeof data.height !== "number"
			)
				return;
			setHeight(
				Math.min(
					Math.max(Math.ceil(data.height), MIN_FRAME_HEIGHT),
					MAX_FRAME_HEIGHT,
				),
			);
		};
		window.addEventListener("message", onMessage);
		return () => window.removeEventListener("message", onMessage);
	}, []);

	return (
		<div className="leaf-animation-frame">
			<iframe
				ref={frameRef}
				title={title}
				sandbox="allow-scripts"
				srcDoc={document}
				style={height === null ? undefined : { blockSize: `${height}px` }}
			/>
		</div>
	);
}

function sanitizeMarkdown(markdown: string): string {
	if (!markdown) return "";

	// 1. Strip top-level H1 headings (e.g. # Title)
	let cleaned = markdown
		.trim()
		.replace(/^#\s+.*$/m, "")
		.trim();

	// 2. Remove consecutive duplicate subsection headings
	const lines = cleaned.split("\n");
	const resultLines: string[] = [];
	let lastHeading = "";

	for (let i = 0; i < lines.length; i++) {
		const line = lines[i].trim();
		const headingMatch = line.match(/^#{2,6}\s+(.+)$/);
		if (headingMatch) {
			const headingText = headingMatch[1].trim().replace(/[:：*_\s]+$/, "");
			if (headingText === lastHeading) {
				continue;
			}
			lastHeading = headingText;
		} else if (line !== "") {
			const cleanLine = line.replace(/^[*_\s#]+|[*_\s：:#]+$/g, "").trim();
			if (cleanLine === lastHeading) {
				continue;
			}
		}
		resultLines.push(lines[i]);
	}
	cleaned = resultLines.join("\n");

	// 3. Normalize step headings (e.g., remove Markdown heading symbols from steps)
	const stepPattern =
		/^(?:#{1,6}\s*)?(步骤讲解)?(第[一二三四五六七八九十\d]+步)\s*[：:]\s*(?:#{1,6}\s*)?(.*)$/;
	const finalLines = cleaned.split("\n").map((line) => {
		const trimmed = line.trim();
		const match = trimmed.match(stepPattern);
		if (match) {
			const stepLabel = match[2];
			const stepContent = match[3];
			return `${stepLabel}：${stepContent}`;
		}
		return line;
	});

	return boldLinesToHeadings(finalLines).join("\n").trim();
}

const BOLD_ONLY_LINE = /^\s*\*\*([^*]+)\*\*\s*[:：]?\s*$/;

/** 整行只有粗体（“**2. 对数的定义**”）是小标题：排成三级标题，和正文的粗体强调分开。代码块里的不动。 */
function boldLinesToHeadings(lines: string[]): string[] {
	let inFence = false;
	return lines.map((line) => {
		if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
		const match = inFence ? null : line.match(BOLD_ONLY_LINE);
		return match ? `### ${match[1].trim()}` : line;
	});
}

function bodyMarkdown(markdown: string, skip: string | null): string {
	return sanitizeMarkdown(skip ? removeParagraph(markdown, skip) : markdown);
}

function renderContentBlock(
	block: LeafContentBlock,
	index: number,
	skip: string | null,
) {
	if (block.type === "markdown") {
		return (
			<div key={`markdown-${index}`}>
				<MarkdownRenderer
					content={bodyMarkdown(block.markdown, skip)}
					enableMath={true}
					enableSyntaxHighlight={true}
					enableMermaid={true}
				/>
				{block.recommendation_reason && (
					<p className="leaf-recommendation-reason">
						{block.recommendation_reason}
					</p>
				)}
			</div>
		);
	}
	if (block.type === "video") return renderVideo(block, index);
	return renderAnimation(block, index);
}

/**
 * 正文会渲染整节 Markdown、视频和动画：生成中每来一帧，父组件都会重渲染，
 * 这里用 memo 挡住，只有本节数据或生长状态变化时才重渲染（PF-3、PF-6）。
 */
export const LeafContent = memo(function LeafContent({
	section,
	composedSection,
	sectionResourceError,
	skipParagraph = null,
	emptyNote = null,
	onGenerate = null,
	growingActionKey = null,
	growingPaused = false,
}: LeafContentProps) {
	return (
		<div className="leaf-read">
			{/* 重新生成：旧内容还在，进度面板显示在它上方。 */}
			<AnimatePresence initial={false}>
				{growingActionKey && composedSection ? (
					<LeafGrowingSection
						key="growing-over"
						actionKey={growingActionKey}
						sectionId={section.section_id}
						paused={growingPaused}
					/>
				) : null}
			</AnimatePresence>
			{/* 首次生成：面板先退场，内容再在同一位置长出来（mode="wait"）。
			    两者同时在场会让内容先出现在面板下方、面板移除时再整体上跳，
			    整节重新排版和栅格化挤在同一帧里（PF-3）。 */}
			<AnimatePresence initial={false} mode="wait">
				{growingActionKey && !composedSection ? (
					<LeafGrowingSection
						key="growing"
						actionKey={growingActionKey}
						sectionId={section.section_id}
						paused={growingPaused}
					/>
				) : (
					<Grow key="body">
						<SectionBody
							label={getLeafSectionLabel(section.section_id)}
							composedSection={composedSection}
							error={sectionResourceError}
							skip={skipParagraph}
							emptyNote={emptyNote}
							onGenerate={onGenerate}
						/>
					</Grow>
				)}
			</AnimatePresence>
		</div>
	);
});

function SectionBody({
	label,
	composedSection,
	error,
	skip,
	emptyNote,
	onGenerate,
}: {
	label: string;
	composedSection: LeafComposedSection | null;
	error: LeafContentProps["sectionResourceError"];
	skip: string | null;
	emptyNote: string | null;
	onGenerate: (() => void) | null;
}) {
	if (error) {
		return (
			<FeedbackState
				variant="error"
				title="这一节生成失败"
				description={error.message}
				icon={<FileText aria-hidden="true" />}
			/>
		);
	}
	if (composedSection)
		return <ComposedBlocks composedSection={composedSection} skip={skip} />;
	return (
		<div className="leaf-empty">
			<p className="leaf-empty-title">{label} 还没有内容</p>
			{emptyNote ? <p className="stage-note">{emptyNote}</p> : null}
			{onGenerate ? (
				<Button
					variant="primary"
					className="leaf-empty-action"
					onClick={onGenerate}
				>
					生成本章内容
				</Button>
			) : null}
		</div>
	);
}

/** 首屏那一段落在哪个文案块里：只从这一块删一次。 */
function paragraphBlockIndex(
	blocks: LeafContentBlock[],
	skip: string | null,
): number {
	if (!skip) return -1;
	return blocks.findIndex(
		(block) =>
			block.type === "markdown" &&
			removeParagraph(block.markdown, skip) !== block.markdown,
	);
}

/** 打开页面时已有的内容直接显示；看着它生成出来的内容在原位长出来。 */
function ComposedBlocks({
	composedSection,
	skip,
}: {
	composedSection: LeafComposedSection;
	skip: string | null;
}) {
	const [firstSeen] = useState(composedSection.generated_at);
	const skipAt = useMemo(
		() => paragraphBlockIndex(composedSection.blocks, skip),
		[composedSection.blocks, skip],
	);
	const blocks = (
		<div className="leaf-section-blocks">
			{composedSection.blocks.length > 0 ? (
				composedSection.blocks.map((block, index) =>
					renderContentBlock(block, index, index === skipAt ? skip : null),
				)
			) : (
				<MarkdownRenderer
					content={bodyMarkdown(composedSection.markdown, skip)}
					enableMath={true}
					enableSyntaxHighlight={true}
					enableMermaid={true}
				/>
			)}
		</div>
	);
	if (composedSection.generated_at === firstSeen) return blocks;
	return <Grow key={composedSection.generated_at}>{blocks}</Grow>;
}
