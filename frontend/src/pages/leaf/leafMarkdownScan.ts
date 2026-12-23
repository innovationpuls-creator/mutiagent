/**
 * 叶茂首屏要从一节的 Markdown 里取两样东西：“核心概念”下的第一个自然段、第一个展示公式。
 * 这里按行把 Markdown 切成块（标题、自然段、公式、其他），边界大体按 CommonMark：
 * 标题、列表、围栏、$$ 行、表格、引用、HTML 注释都能打断自然段；围栏和公式里的内容不参与。
 * 只做首屏需要的这点识别，不是完整的 Markdown 解析器。
 */

interface LineRange {
	start: number;
	end: number;
}

type ScanBlock =
	| (LineRange & { kind: "heading"; level: number; text: string })
	| (LineRange & { kind: "paragraph"; text: string })
	| (LineRange & { kind: "formula"; tex: string })
	| (LineRange & { kind: "label" })
	| (LineRange & { kind: "other" });

const HEADING = /^(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/;
const FENCE = /^(`{3,}|~{3,})(.*)$/;
const BULLET = /^[-*+](?:[ \t]|$)/;
const ORDERED_ONE = /^1[.)](?:[ \t]|$)/;
const ORDERED_ANY = /^\d{1,9}[.)](?:[ \t]|$)/;
const BOLD_LINE = /^(?:\*\*(?:(?!\*\*).)+\*\*|__(?:(?!__).)+__)[:：]?$/;
const OTHER_START = /^(?:\||>|<\/?[a-zA-Z]|!\[)/;
const CORE_TITLE = "核心概念";
const LEADS_IN = /[:：]$/;

function splitLines(markdown: string): string[] {
	// 保留换行符，删除段落后其余内容可以原样拼回去。
	return markdown.split(/(?<=\n)/);
}

function fenceOf(line: string): { char: string; size: number } | null {
	const match = FENCE.exec(line);
	if (!match) return null;
	const [, marks, info] = match;
	// 反引号围栏的 info string 里不能再有反引号（CommonMark）。
	if (marks[0] === "`" && info.includes("`")) return null;
	return { char: marks[0], size: marks.length };
}

/** 每一行是不是代码围栏或围栏里的内容；没有闭合的围栏一直算到最后。 */
export function fencedLines(lines: readonly string[]): boolean[] {
	let open: { char: string; size: number } | null = null;
	return lines.map((line) => {
		const fence = fenceOf(line.trim());
		if (!open) {
			open = fence;
			return fence !== null;
		}
		if (fence && fence.char === open.char && fence.size >= open.size)
			open = null;
		return true;
	});
}

/** 能打断自然段的行：自然段读到这里就结束。 */
function interrupts(line: string): boolean {
	return (
		HEADING.test(line) ||
		fenceOf(line) !== null ||
		line.startsWith("$$") ||
		line.startsWith("<!--") ||
		BULLET.test(line) ||
		ORDERED_ONE.test(line) ||
		line.startsWith("|") ||
		line.startsWith(">")
	);
}

function scanFence(lines: string[], start: number): ScanBlock {
	const open = fenceOf(lines[start].trim());
	let end = start + 1;
	while (end < lines.length) {
		const close = fenceOf(lines[end].trim());
		end++;
		if (close && open && close.char === open.char && close.size >= open.size)
			break;
	}
	return { kind: "other", start, end };
}

function scanFormula(lines: string[], start: number): ScanBlock {
	const first = lines[start].trim().slice(2);
	const sameLine = first.indexOf("$$");
	if (sameLine >= 0)
		return {
			kind: "formula",
			start,
			end: start + 1,
			tex: first.slice(0, sameLine).trim(),
		};
	for (let index = start + 1; index < lines.length; index++) {
		const closeAt = lines[index].indexOf("$$");
		if (closeAt < 0) continue;
		const body = [
			first,
			...lines.slice(start + 1, index),
			lines[index].slice(0, closeAt),
		];
		return {
			kind: "formula",
			start,
			end: index + 1,
			tex: body.join("").trim(),
		};
	}
	// 没有闭合：只把这一行当成普通行跳过，不吞后面的内容。
	return { kind: "other", start, end: start + 1 };
}

function scanComment(lines: string[], start: number): ScanBlock {
	for (let index = start; index < lines.length; index++) {
		const from = index === start ? lines[index].indexOf("<!--") + 4 : 0;
		if (lines[index].indexOf("-->", from) >= 0)
			return { kind: "other", start, end: index + 1 };
	}
	return { kind: "other", start, end: start + 1 };
}

/** 列表、表格、引用、HTML、图片：读到空行或能打断它的块为止（列表里的懒续行也算它的）。 */
function scanOther(lines: string[], start: number): ScanBlock {
	let end = start + 1;
	while (end < lines.length) {
		const line = lines[end].trim();
		if (!line || HEADING.test(line) || fenceOf(line) || line.startsWith("$$"))
			break;
		end++;
	}
	return { kind: "other", start, end };
}

function joinParagraph(lines: string[]): string {
	let result = "";
	for (const line of lines) {
		const text = line.trim();
		const gap = /[a-z0-9]$/i.test(result) && /^[a-z0-9]/i.test(text) ? " " : "";
		result += gap + text;
	}
	return result;
}

function scanParagraph(lines: string[], start: number): ScanBlock {
	let end = start + 1;
	while (end < lines.length) {
		const line = lines[end].trim();
		if (!line || interrupts(line)) break;
		end++;
	}
	return {
		kind: "paragraph",
		start,
		end,
		text: joinParagraph(lines.slice(start, end)),
	};
}

function scanBlockAt(lines: string[], start: number): ScanBlock {
	const line = lines[start].trim();
	const heading = HEADING.exec(line);
	if (heading)
		return {
			kind: "heading",
			start,
			end: start + 1,
			level: heading[1].length,
			text: (heading[2] ?? "").replace(/[ \t]+#+$/, "").trim(),
		};
	if (fenceOf(line)) return scanFence(lines, start);
	if (line.startsWith("$$")) return scanFormula(lines, start);
	if (line.startsWith("<!--")) return scanComment(lines, start);
	// 整行只有粗体（“**1. 指数运算法则**”）当作小标题，只跳过这一行。
	if (BOLD_LINE.test(line)) return { kind: "label", start, end: start + 1 };
	if (BULLET.test(line) || ORDERED_ANY.test(line) || OTHER_START.test(line))
		return scanOther(lines, start);
	return scanParagraph(lines, start);
}

function scanBlocks(lines: string[]): ScanBlock[] {
	const blocks: ScanBlock[] = [];
	for (let start = 0; start < lines.length; ) {
		if (!lines[start].trim()) {
			start++;
			continue;
		}
		const block = scanBlockAt(lines, start);
		blocks.push(block);
		start = block.end;
	}
	return blocks;
}

/** “## 核心概念”或“### 核心概念”到下一个同级或更高级标题之间的块；没有时为 null。 */
function coreRange(blocks: ScanBlock[]): LineRange | null {
	const at = blocks.findIndex(
		(block) =>
			block.kind === "heading" &&
			(block.level === 2 || block.level === 3) &&
			block.text.replace(/[:：]+$/, "").trim() === CORE_TITLE,
	);
	if (at < 0) return null;
	const head = blocks[at] as Extract<ScanBlock, { kind: "heading" }>;
	const stop = blocks
		.slice(at + 1)
		.find((block) => block.kind === "heading" && block.level <= head.level);
	return { start: head.end, end: stop?.start ?? Number.POSITIVE_INFINITY };
}

function inRange(block: LineRange, range: LineRange | null): boolean {
	return (
		range !== null && block.start >= range.start && block.start < range.end
	);
}

type ParagraphBlock = Extract<ScanBlock, { kind: "paragraph" }>;

/** 首屏用的那一段：核心概念里的第一个自然段，否则全文第一个自然段。 */
function pickParagraph(
	blocks: ScanBlock[],
	matches: (block: ParagraphBlock) => boolean = () => true,
): ParagraphBlock | null {
	const core = coreRange(blocks);
	// 以冒号结尾的段是在引出下面的列表或表格，单独放到首屏读不通，跳过。
	const paragraphs = blocks.filter(
		(block): block is ParagraphBlock =>
			block.kind === "paragraph" &&
			!LEADS_IN.test(block.text) &&
			matches(block),
	);
	return (
		paragraphs.find((block) => inRange(block, core)) ?? paragraphs[0] ?? null
	);
}

export function extractFirstParagraph(markdown: string): string | null {
	return pickParagraph(scanBlocks(splitLines(markdown)))?.text ?? null;
}

export function extractDisplayFormula(markdown: string): string | null {
	const formula = scanBlocks(splitLines(markdown)).find(
		(block) => block.kind === "formula" && block.tex.length > 0,
	);
	return formula?.kind === "formula" ? formula.tex : null;
}

/**
 * 这一段从正文里拿掉后，正文还读得通吗：它得紧跟在真正的标题（或文首）后面，
 * 自己也不以粗体小标题开头。否则拿掉会留下没有内容的小标题，或让“1. 2. 3.”缺一项，
 * 这时宁可首屏和正文各出现一次。
 */
function canRemove(blocks: ScanBlock[], match: ParagraphBlock): boolean {
	const before = blocks[blocks.indexOf(match) - 1];
	const afterHeading = !before || before.kind === "heading";
	return afterHeading && !/^(?:\*\*|__)/.test(match.text);
}

/**
 * 删掉和首屏那一段相同的段落（首屏已经显示，正文里跳过它）：优先删核心概念里的，
 * 这一块里没有核心概念标题时删第一个相同的段；删掉后不留多余空行。
 * 找不到，或删掉后正文读不通（见 canRemove）时原样返回。
 */
export function removeParagraph(markdown: string, paragraph: string): string {
	const lines = splitLines(markdown);
	const blocks = scanBlocks(lines);
	const match = pickParagraph(blocks, (block) => block.text === paragraph);
	if (!match || !canRemove(blocks, match)) return markdown;
	let { start, end } = match;
	while (start > 0 && !lines[start - 1].trim()) start--;
	while (end < lines.length && !lines[end].trim()) end++;
	const before = lines.slice(0, start).join("");
	const after = lines.slice(end).join("");
	const gap = before && after ? (before.endsWith("\r\n") ? "\r\n" : "\n") : "";
	return before + gap + after;
}
