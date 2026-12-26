/** 组件包：bundle.js（自执行脚本，React 用页面上的那一份）、bundle.css、每个组件的预览页。 */
import fs from "node:fs";
import path from "node:path";
import { build } from "esbuild";
import { topLevel } from "./css.mjs";
import { buildField } from "./field.mjs";

const REACT = `const R = window.React; module.exports = R;`;
const DOM = `module.exports = window.ReactDOM;`;
const JSX = `const R = window.React;
const jsx = (type, props, key) => R.createElement(type, key === undefined ? props : { ...props, key });
// 固定的几个子元素要逐个传，否则开发版 React 会误报缺 key。
const jsxs = (type, { children, ...rest }, key) => R.createElement(type, key === undefined ? rest : { ...rest, key }, ...children);
module.exports = { jsx, jsxs, jsxDEV: jsx, Fragment: R.Fragment };`;
/** AiEyes 只借笑脸图形，它自己的外壳用不到，不为它打包整个 styled-components。 */
const STYLED = `const tag = () => () => null; module.exports = new Proxy(tag, { get: (_, k) => (k === "__esModule" ? false : tag) });`;

const virtual = (modules) => ({
	name: "virtual",
	setup(b) {
		const names = Object.keys(modules).map((n) => n.replace(/[/-]/g, "\\$&"));
		b.onResolve({ filter: new RegExp(`^(${names.join("|")})$`) }, (args) => ({
			path: args.path,
			namespace: "virtual",
		}));
		b.onLoad({ filter: /.*/, namespace: "virtual" }, (args) => ({
			contents: modules[args.path],
			loader: "js",
		}));
	},
});

const SHARED = {
	react: REACT,
	"react-dom": DOM,
	"react/jsx-runtime": JSX,
	"react/jsx-dev-runtime": JSX,
};

const OPTIONS = {
	bundle: true,
	write: false,
	format: "iife",
	target: ["es2022"],
	charset: "utf8",
	jsx: "automatic",
	define: {
		"import.meta.env": '{"DEV":false}',
		"process.env.NODE_ENV": '"production"',
	},
	logLevel: "warning",
};

/** 内联进网页也安全：不出现会提前结束脚本的片段。 */
const inlineSafe = (js) =>
	js.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "\\x3C!--");

export async function buildScript({ entry, namespace, components }) {
	const result = await build({
		...OPTIONS,
		entryPoints: [entry],
		globalName: `window.${namespace}`,
		minify: true,
		metafile: true,
		legalComments: "eof",
		loader: { ".css": "empty", ".svg": "dataurl", ".webp": "empty" },
		plugins: [virtual({ ...SHARED, "styled-components": STYLED })],
	});
	const header = `/* @ds-bundle: ${JSON.stringify({ format: 4, namespace, components: components.map((name) => ({ name })) })} */\n`;
	const inputs = Object.keys(result.metafile.inputs);
	return {
		js: header + inlineSafe(result.outputFiles[0].text),
		css: inputs.filter((f) => f.endsWith(".css")),
		packages: [
			...new Set(
				inputs
					.map((f) => /node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(f)?.[1])
					.filter(Boolean),
			),
		].sort(),
	};
}

/** 预览页：样式 + 一个根元素 + 一段脚本。脚本不压缩，读得懂怎么用。 */
export async function buildPreview(dir) {
	const source = path.join(dir, "preview.tsx");
	const card = /^\/\/ @card (.+)$/m.exec(fs.readFileSync(source, "utf8"))?.[1];
	if (!card) throw new Error(`${source} 缺少 // @card 说明`);
	const result = await build({
		...OPTIONS,
		stdin: {
			contents: `import { createRoot } from "react-dom"; import Preview from "./preview.tsx";
createRoot(document.getElementById("root")).render(<Preview />);`,
			resolveDir: dir,
			loader: "tsx",
		},
		plugins: [
			virtual({ ...SHARED, onetree: "module.exports = window.OneTree;" }),
		],
	});
	const cssFile = path.join(dir, "preview.css");
	const css = [path.join(dir, "..", "shared.css"), cssFile]
		.filter((file) => fs.existsSync(file))
		.map((file) => fs.readFileSync(file, "utf8").trim())
		.join("\n");
	return `<!-- @dsCard ${card} -->
<style>
${css.trim()}
</style>
<div id="root"></div>
<script>
${inlineSafe(result.outputFiles[0].text).trim()}
</script>
`;
}

const GLOBAL_DROP = [
	/^@tailwind/,
	/^@font-face$/,
	/^html\[data-overlay-open/,
	/^#root$/,
	/^\.handwriting-/,
	/^\.(app-route-loading|page-error|widget-error)/,
];

const without = (css, drop) =>
	topLevel(css)
		.filter(({ prelude }) => !drop.some((re) => re.test(prelude)))
		.map(({ text }) => text)
		.join("\n");
const only = (css, keep) =>
	topLevel(css)
		.filter(({ prelude, body }) =>
			prelude.startsWith("@media") ? keep.test(body) : keep.test(prelude),
		)
		.map(({ text }) => text)
		.join("\n");

/** 没进 tokens.json 的变量（别名、clamp、随宽度变的字号）放在这里，不重复定义。 */
function restVars(vars, known) {
	const lines = [...vars]
		.filter(([name]) => !known.has(name))
		.map(([name, value]) => `\t--${name}: ${value};`);
	return `:root {\n\tcolor-scheme: light;\n${lines.join("\n")}\n}`;
}

export function buildCss({
	styles,
	vars,
	src,
	slide,
	primitives,
	known,
	used,
	type,
}) {
	const read = (name) => fs.readFileSync(path.join(styles, name), "utf8");
	const tokens = read("tokens.css");
	const brand = read("brand-surfaces.css");
	const root = [/^:root$/];
	const generation = only(read("leaf-generation.css"), /\.leaf-grow/);
	const parts = [
		["基础样式", fs.readFileSync(path.join(src, "preflight.css"), "utf8")],
		["其余变量", restVars(vars, known)],
		[
			"随宽度变化的变量与小字",
			without(tokens, [...root, /^body$/, /^\.whisper-dot/]),
		],
		["字号类名", type],
		["基础与控件", without(read("global.css"), GLOBAL_DROP)],
		["品牌面", without(brand, root)],
		["学生端舞台", read("stage.css")],
		["动效原语", fs.readFileSync(primitives, "utf8")],
		["滑动提交", fs.readFileSync(slide, "utf8")],
		["进度环", read("progress-ring.css")],
		["统计数字", read("stat-figures.css")],
		["原位生长", generation],
		["AI 角色", read("mascot.css")],
		["课程封面", read("cover-art.css")],
		["版式", fs.readFileSync(path.join(src, "layout.css"), "utf8")],
		["招牌背景的图和站点位置", buildField(path.join(src, "..", "art"))],
		["招牌背景", fs.readFileSync(path.join(src, "field.css"), "utf8")],
		["CSS 动词", fs.readFileSync(path.join(src, "verbs.css"), "utf8")],
		["改进", fs.readFileSync(path.join(src, "improve.css"), "utf8")],
	];
	const covered = [
		"tokens.css",
		"global.css",
		"brand-surfaces.css",
		"stage.css",
		"primitives.css",
		"slide-to-submit.css",
		"progress-ring.css",
		"stat-figures.css",
		"mascot.css",
		"cover-art.css",
		// 只服务于产品的路由换页，独立页面没有路由。
		"viewTravel.css",
	];
	const missing = used.filter((f) => !covered.includes(path.basename(f)));
	if (missing.length)
		throw new Error(`组件用到的样式没有打包：${missing.join("、")}`);
	return parts
		.map(([title, css]) => `/* ${title} */\n${css.trim()}\n`)
		.join("\n");
}
