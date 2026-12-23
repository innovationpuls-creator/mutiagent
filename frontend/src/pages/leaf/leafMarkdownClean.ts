import { fencedLines } from "./leafMarkdownScan";

const TOP_HEADING = /^#\s+/;
const SUB_HEADING = /^#{2,6}\s+(.+)$/;
const STEP_LINE =
	/^(?:#{1,6}\s*)?(步骤讲解)?(第[一二三四五六七八九十\d]+步)\s*[：:]\s*(?:#{1,6}\s*)?(.*)$/;
const BOLD_ONLY_LINE = /^\s*\*\*([^*]+)\*\*\s*[:：]?\s*$/;

/** 去掉第一个一级标题：首屏已经有小节标题。 */
function dropTopHeading(lines: string[]): string[] {
	const fenced = fencedLines(lines);
	const at = lines.findIndex(
		(line, index) => !fenced[index] && TOP_HEADING.test(line),
	);
	return at < 0 ? lines : lines.filter((_, index) => index !== at);
}

/** 去掉和上一个小标题重复的标题行或文字行。 */
function dropRepeatedHeadings(lines: string[]): string[] {
	const fenced = fencedLines(lines);
	let lastHeading = "";
	return lines.filter((raw, index) => {
		const line = raw.trim();
		if (fenced[index] || !line) return true;
		const heading = line
			.match(SUB_HEADING)?.[1]
			.trim()
			.replace(/[:：*_\s]+$/, "");
		if (heading === undefined)
			return line.replace(/^[*_\s#]+|[*_\s：:#]+$/g, "").trim() !== lastHeading;
		if (heading === lastHeading) return false;
		lastHeading = heading;
		return true;
	});
}

/** 步骤行去掉标题符号；整行只有粗体（“**2. 对数的定义**”）是小标题，排成三级标题。 */
function normalizeLine(line: string): string {
	const step = line.trim().match(STEP_LINE);
	if (step) return `${step[2]}：${step[3]}`;
	const bold = line.match(BOLD_ONLY_LINE);
	return bold ? `### ${bold[1].trim()}` : line;
}

/** 渲染前整理一块讲解正文；代码块里的内容一律不动。 */
export function cleanLeafMarkdown(markdown: string): string {
	const body = dropTopHeading(markdown.trim().split("\n")).join("\n").trim();
	const lines = dropRepeatedHeadings(body.split("\n"));
	const fenced = fencedLines(lines);
	return lines
		.map((line, index) => (fenced[index] ? line : normalizeLine(line)))
		.join("\n")
		.trim();
}
