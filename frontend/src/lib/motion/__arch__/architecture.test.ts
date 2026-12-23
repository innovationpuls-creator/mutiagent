import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import allowlist from "./allowlist.json";

/**
 * 架构测试（验收 AR-1～AR-3）。
 * AR-1 的允许名单只能减少：迁移一个文件后，从 allowlist.json 删掉它的条目。
 */
const SRC = resolve(process.cwd(), "src");
const FRAMEWORK_DIRS = [
	"lib/sse",
	"lib/motion",
	"lib/ai-action",
	"lib/presence",
];
// 名单条目总数的上限：只能改小（M1 36 个文件 → M4 33 个 → M6 清零）。
const ALLOWLIST_FILE_CAP = 0;

const RAW_MOTION: Record<string, RegExp> = {
	duration: /\bduration:\s*\d/g,
	useReducedMotion: /\buseReducedMotion\(/g,
	scrollIntoView: /\.scrollIntoView\(/g,
};

function listFiles(dir: string, pattern: RegExp): string[] {
	const files: string[] = [];
	for (const name of readdirSync(dir)) {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) files.push(...listFiles(path, pattern));
		else if (pattern.test(name) && !/\.test\.|__tests__|__arch__/.test(path))
			files.push(path);
	}
	return files;
}

const rel = (path: string) => relative(SRC, path).split("\\").join("/");
const sources = listFiles(SRC, /\.(ts|tsx)$/);
const inFramework = (file: string) =>
	FRAMEWORK_DIRS.some((d) => rel(file).startsWith(`${d}/`));

describe("AR-1 raw motion only inside the framework", () => {
	const allowed = allowlist as Record<string, Record<string, number>>;

	it("no file exceeds its allowlist entry", () => {
		const violations: string[] = [];
		for (const file of sources) {
			const r = rel(file);
			if (r.startsWith("lib/motion/") || r === "styles/motion-tokens.ts")
				continue;
			const text = readFileSync(file, "utf8");
			for (const [kind, pattern] of Object.entries(RAW_MOTION)) {
				const count = (text.match(pattern) ?? []).length;
				const limit = allowed[r]?.[kind] ?? 0;
				if (count > limit) violations.push(`${r}: ${kind} ${count} > ${limit}`);
			}
		}
		expect(violations).toEqual([]);
	});

	it("no allowlist entry is looser than the file needs (migrations must shrink it)", () => {
		const stale: string[] = [];
		for (const [r, kinds] of Object.entries(allowed)) {
			let text = "";
			try {
				text = readFileSync(join(SRC, r), "utf8");
			} catch {
				stale.push(`${r}: file removed`);
				continue;
			}
			for (const [kind, limit] of Object.entries(kinds)) {
				const count = (text.match(RAW_MOTION[kind] ?? /$^/g) ?? []).length;
				if (count < limit) stale.push(`${r}: ${kind} ${count} < ${limit}`);
			}
		}
		expect(stale).toEqual([]);
	});

	it("the allowlist only shrinks", () => {
		expect(Object.keys(allowed).length).toBeLessThanOrEqual(ALLOWLIST_FILE_CAP);
	});
});

function importsOf(file: string): string[] {
	const text = readFileSync(file, "utf8");
	return [...text.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => {
		const spec = m[1];
		return spec.startsWith(".") ? rel(resolve(file, "..", spec)) : spec;
	});
}

describe("AR-2 dependency direction", () => {
	const rules: Array<[string, (target: string, file: string) => boolean]> = [
		["lib/motion", (t) => /^(lib\/(ai-action|presence)|pages)\b/.test(t)],
		[
			"lib/sse",
			(t) =>
				/^(lib\/(ai-action|presence|motion)|pages|components|contexts|api)\b/.test(
					t,
				),
		],
		["lib/presence", (t) => /^(pages|components)\b/.test(t)],
		[
			"lib/ai-action",
			(t, file) =>
				/^(pages|components)\b/.test(t) ||
				(t === "react" && !/\/use[A-Z]|\.tsx$/.test(file)),
		],
	];
	it("framework layers never import upwards", () => {
		const violations: string[] = [];
		for (const file of sources) {
			const r = rel(file);
			for (const [layer, forbidden] of rules) {
				if (!r.startsWith(`${layer}/`)) continue;
				for (const target of importsOf(file)) {
					if (forbidden(target, r)) violations.push(`${r} → ${target}`);
				}
			}
		}
		expect(violations).toEqual([]);
	});
});

const MAX_FILE_LINES = 800;
const MAX_FUNCTION_LINES = 50;
const MAX_NESTING = 4;
const NESTING_KINDS = new Set([
	ts.SyntaxKind.IfStatement,
	ts.SyntaxKind.ForStatement,
	ts.SyntaxKind.ForOfStatement,
	ts.SyntaxKind.ForInStatement,
	ts.SyntaxKind.WhileStatement,
	ts.SyntaxKind.DoStatement,
	ts.SyntaxKind.SwitchStatement,
	ts.SyntaxKind.TryStatement,
]);

function isFunctionLike(node: ts.Node): node is ts.FunctionLikeDeclaration {
	return (
		ts.isFunctionDeclaration(node) ||
		ts.isFunctionExpression(node) ||
		ts.isArrowFunction(node) ||
		ts.isMethodDeclaration(node)
	);
}

function checkFile(file: string): string[] {
	const text = readFileSync(file, "utf8");
	const problems: string[] = [];
	const lines = text.split("\n").length;
	if (lines > MAX_FILE_LINES) problems.push(`${rel(file)}: ${lines} 行`);
	const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
	const lineOf = (pos: number) => sf.getLineAndCharacterOfPosition(pos).line;
	const visit = (node: ts.Node, depth: number) => {
		if (isFunctionLike(node) && node.body) {
			const span =
				lineOf(node.body.getEnd()) - lineOf(node.body.getStart()) + 1;
			if (span > MAX_FUNCTION_LINES) {
				problems.push(
					`${rel(file)}:${lineOf(node.getStart()) + 1} 函数 ${span} 行`,
				);
			}
			ts.forEachChild(node, (child) => visit(child, 0));
			return;
		}
		const next = NESTING_KINDS.has(node.kind) ? depth + 1 : depth;
		if (next > MAX_NESTING) {
			problems.push(
				`${rel(file)}:${lineOf(node.getStart()) + 1} 嵌套 ${next} 层`,
			);
			return;
		}
		ts.forEachChild(node, (child) => visit(child, next));
	};
	visit(sf, 0);
	return problems;
}

describe("AR-3 size limits for framework code", () => {
	it("files ≤ 800 lines, functions ≤ 50 lines, nesting ≤ 4", () => {
		expect(sources.filter(inFramework).flatMap(checkFile)).toEqual([]);
	});
});

/**
 * AR-4：日常操作的动效只走框架（docs/ui-design/12 §7.4、§7.6）。
 * 来处默认是被按下的控件，不靠页面标注；展开收起、箭头、换页都只有一套。
 */
const BYPASSES: Array<[string, RegExp]> = [
	[
		"自己起视图过渡，换页交给 viewTravel",
		/startViewTransition|\bviewTransition\b/,
	],
	["手工标注来处，来处默认是被按下的控件", /data-nav-from|navFrom\b/],
	[
		"展开收起换图标，用 FoldArrow 转一个箭头",
		/\?\s*\(?\s*<Chevron(?:Up|Down|Right)\b[^>]*\/>\s*\)?\s*:\s*\(?\s*<Chevron/,
	],
	["自己开合 <details>，用 toggleDetails", /\.open\s*=\s*(?:true|false|!)/],
	["页面直接用 React.lazy，换页不知道要不要等，用 lazyPage", /\blazy\(/],
];

describe("AR-4 日常操作的动效不绕过框架", () => {
	it("页面和组件里没有另起一套换页、来处、展开收起", () => {
		const violations: string[] = [];
		for (const file of sources) {
			const r = rel(file);
			if (r.startsWith("lib/motion/") || r === "lib/lazyPage.tsx") continue;
			const text = readFileSync(file, "utf8");
			for (const [why, pattern] of BYPASSES)
				if (pattern.test(text)) violations.push(`${r}: ${why}`);
		}
		expect(violations).toEqual([]);
	});

	it("样式里不给别的元素起视图过渡名：照片画在最上层，会盖住活着的新页面和导航", () => {
		const named = listFiles(SRC, /\.(css|tsx?)$/)
			.map(rel)
			.filter((r) => !r.startsWith("lib/motion/"))
			.filter((r) =>
				/view-transition-name|viewTransitionName/.test(
					readFileSync(join(SRC, r), "utf8"),
				),
			);
		expect(named).toEqual([]);
	});

	it("识别得出绕过的写法", () => {
		const swap =
			"{open ? (\n<ChevronUp size={16} />\n) : (\n<ChevronDown size={16} />\n)}";
		expect(BYPASSES[2][1].test(swap)).toBe(true);
		expect(BYPASSES[2][1].test("<ChevronRight /> <ChevronDown />")).toBe(false);
	});
});
