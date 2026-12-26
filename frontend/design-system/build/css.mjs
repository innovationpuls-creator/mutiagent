/** 只够读本仓库令牌文件的 CSS 小工具：去注释、取 :root 变量、取某个选择器起的片段。 */
export const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");

/** 从 `open` 处的左花括号找到配对的右花括号。 */
function closing(css, open) {
	let depth = 0;
	for (let i = open; i < css.length; i += 1) {
		if (css[i] === "{") depth += 1;
		if (css[i] === "}") {
			depth -= 1;
			if (depth === 0) return i;
		}
	}
	throw new Error("花括号不配对");
}

/** 顶层语句：`{ prelude, body, text }`；没有花括号的（@tailwind）body 为 null。 */
export function topLevel(source) {
	const css = stripComments(source);
	const out = [];
	let at = 0;
	while (at < css.length) {
		const open = css.indexOf("{", at);
		const semi = css.indexOf(";", at);
		if (open < 0 && semi < 0) break;
		if (semi >= 0 && (open < 0 || semi < open)) {
			out.push({ prelude: css.slice(at, semi).trim(), body: null, text: "" });
			at = semi + 1;
			continue;
		}
		const end = closing(css, open);
		out.push({
			prelude: css.slice(at, open).trim(),
			body: css.slice(open + 1, end),
			text: css.slice(at, end + 1).trim(),
		});
		at = end + 1;
	}
	return out;
}

/** 声明块里的自定义属性，值里的空白折成一个空格。 */
export function customProps(body) {
	const vars = new Map();
	for (const m of body.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g))
		vars.set(
			m[1],
			m[2]
				.replace(/\s+/g, " ")
				.replace(/\(\s+/g, "(")
				.replace(/\s+\)/g, ")")
				.trim(),
		);
	return vars;
}
