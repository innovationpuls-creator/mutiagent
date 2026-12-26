/**
 * 从产品代码生成 OneTree 设计系统（claude.ai 上的 “OneTree 设计系统”）。
 *
 *   node design-system/build.mjs                         # 生成到 design-system/dist/project
 *   node design-system/build.mjs --index 当前索引.json --note "改了什么"   # 同时生成索引
 *
 * 发布步骤见 SYNC.md。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { assetDocs, assetIndex } from "./build/assets.mjs";
import { buildCss, buildPreview, buildScript } from "./build/bundle.mjs";
import { buildFonts } from "./build/fonts.mjs";
import { differencesDoc, improve } from "./build/improve.mjs";
import {
	buildTokens,
	productVars,
	tokenNames,
	tokensCss,
	typeCss,
} from "./build/tokens.mjs";
import { prepareWork, work } from "./build/work.mjs";

const TITLE = "OneTree 设计系统";
const NAMESPACE = "OneTree";
const LIBRARIES = [
	{ name: "react", version: "18" },
	{ name: "react-dom", version: "18" },
];
const here = path.dirname(fileURLToPath(import.meta.url));
const at = (...p) => path.join(here, ...p);
/** 产品源码加上 product.patch 之后的副本。 */
const product = (...p) => path.join(work, "src", ...p);
const source = (...p) => path.join(work, "design-system", ...p);
const modules = (...p) => fs.realpathSync(at("..", "node_modules", ...p));
const out = at("dist", "project");

function write(file, text) {
	const target = path.join(out, file);
	fs.mkdirSync(path.dirname(target), { recursive: true });
	fs.writeFileSync(target, text);
}

/** 动效参数直接从产品模块里取，不手抄。 */
async function loadMotion() {
	const file = at("dist", ".cache", "motion.mjs");
	await build({
		stdin: {
			contents: `export * from "../src/styles/motion-tokens";
export { compositorTransition } from "../src/lib/motion/pose";
export { MORPH_EASING, morphDuration, closeDuration } from "../src/lib/motion/containerMorph";
export { SHAKE_TRANSITION, VERBS } from "../src/lib/motion/verbs";
export { COUNT_UP_MS } from "../src/lib/motion/useCountUp";`,
			resolveDir: source(),
			loader: "ts",
		},
		bundle: true,
		platform: "node",
		format: "esm",
		outfile: file,
		define: { "import.meta.env": '{"DEV":false}' },
		banner: {
			js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);',
		},
		logLevel: "warning",
	});
	return import(`${pathToFileURL(file).href}?t=${fs.statSync(file).mtimeMs}`);
}

function componentDirs() {
	return fs
		.readdirSync(at("components"), { withFileTypes: true })
		.filter((d) => d.isDirectory())
		.map((d) => d.name);
}

async function writeComponents(names) {
	for (const name of names) {
		const dir = at("components", name);
		const raw = path.join(dir, "preview.html");
		write(
			`components/${name}/preview.html`,
			fs.existsSync(raw)
				? fs.readFileSync(raw, "utf8")
				: await buildPreview(dir),
		);
		const readme = path.join(dir, "README.md");
		if (fs.existsSync(readme))
			write(`components/${name}/README.md`, fs.readFileSync(readme, "utf8"));
		else if (name !== "Cover") throw new Error(`${name} 缺少 README.md`);
	}
}

/** 用到却没定义的变量：拼错名字时浏览器不报错，只会悄悄失效。 */
function checkVars(files) {
	const all = files.map((f) => fs.readFileSync(path.join(out, f), "utf8"));
	const defined = new Set(
		all.flatMap((css) =>
			[...css.matchAll(/--([\w-]+)["']?\s*:/g)].map((m) => m[1]),
		),
	);
	// 有后备值的（var(--x, 0)）允许不定义。
	const missing = new Set(
		all
			.flatMap((css) =>
				[...css.matchAll(/var\(--([\w-]+)\s*\)/g)].map((m) => m[1]),
			)
			.filter((name) => !defined.has(name)),
	);
	if (missing.size)
		throw new Error(`没有定义的变量：${[...missing].join("、")}`);
}

function licenses(packages) {
	const text = packages.map((name) => {
		const dir = modules(name);
		const { version, license } = JSON.parse(
			fs.readFileSync(path.join(dir, "package.json"), "utf8"),
		);
		const file = fs.readdirSync(dir).find((f) => /^licen[cs]e/i.test(f));
		const body = file ? fs.readFileSync(path.join(dir, file), "utf8") : "";
		return `${name} ${version} (${license})\n\n${body.trim()}`;
	});
	return `${text.join(`\n\n${"-".repeat(72)}\n\n`)}\n`;
}

function writeIndex() {
	const arg = (name) => {
		const i = process.argv.indexOf(name);
		return i > 0 ? process.argv[i + 1] : undefined;
	};
	const current = arg("--index");
	if (!current) return;
	const index = JSON.parse(fs.readFileSync(current, "utf8"));
	write(
		"design-system.json",
		`${JSON.stringify(
			{
				...index,
				...assetIndex(index),
				title: TITLE,
				namespace: NAMESPACE,
				libraries: LIBRARIES,
				lastChange: {
					by: "Claude",
					at: new Date().toISOString(),
					via: "Claude Code",
					note: arg("--note") ?? "按当前代码重新生成",
				},
			},
			null,
			1,
		)}\n`,
	);
}

async function main() {
	fs.rmSync(out, { recursive: true, force: true });
	fs.mkdirSync(at("dist", ".cache"), { recursive: true });
	prepareWork();
	const styles = product("styles");
	const read = (name) => fs.readFileSync(path.join(styles, name), "utf8");
	const vars = productVars([read("tokens.css"), read("brand-surfaces.css")]);
	const changes = improve(vars);
	const fonts = await buildFonts({
		woff: modules(
			"@fontsource/lxgw-wenkai/files/lxgw-wenkai-latin-500-normal.woff",
		),
		caveat: modules("@fontsource/caveat/files/caveat-latin-600-normal.woff2"),
		textRoots: [at("..", "src"), at("..", "..", "docs", "ui-design")],
		orderFile: at("font-order.txt"),
		cache: at("dist", ".cache", "fonts"),
		out: path.join(out, "fonts"),
	});
	const tokens = buildTokens(vars, await loadMotion(), fonts);
	write("tokens.json", `${JSON.stringify(tokens, null, 1)}\n`);
	write("tokens.css", tokensCss(TITLE, tokens));

	const names = componentDirs();
	const script = await buildScript({
		entry: source("src", "index.ts"),
		namespace: NAMESPACE,
		components: JSON.parse(
			fs.readFileSync(at("components", "order.json"), "utf8"),
		).exports,
	});
	write("components/bundle.js", script.js);
	write(
		"components/bundle.css",
		buildCss({
			styles,
			vars,
			src: at("src"),
			slide: product("components", "ui", "slide-to-submit.css"),
			primitives: product("lib", "motion", "primitives.css"),
			known: tokenNames(tokens),
			used: script.css,
			type: typeCss(tokens),
		}),
	);
	await writeComponents(names);
	for (const file of fs.readdirSync(at("docs")))
		write(file, fs.readFileSync(at("docs", file), "utf8"));
	for (const [file, text] of assetDocs()) write(file, text);
	write(
		"components/index.d.ts",
		fs
			.readFileSync(at("src", "types", "index.d.ts"), "utf8")
			.replace(/^\/\/ biome-ignore.*\n/gm, ""),
	);
	// 只给维护的人看，不放进线上的系统。
	fs.writeFileSync(
		at("DIFFERENCES.md"),
		differencesDoc(
			changes,
			fs.readFileSync(at("src", "improve.css"), "utf8"),
			JSON.parse(fs.readFileSync(at("build", "additions.json"), "utf8")),
		),
	);
	write(
		"licenses/fonts.txt",
		["lxgw-wenkai", "caveat"]
			.map((f) =>
				fs.readFileSync(modules("@fontsource", f, "LICENSE"), "utf8").trim(),
			)
			.join(`\n\n${"-".repeat(72)}\n\n`),
	);
	write("licenses/packages.txt", licenses(script.packages));
	checkVars([
		"tokens.css",
		"components/bundle.css",
		...names.map((n) => `components/${n}/preview.html`),
	]);
	writeIndex();
	report(tokens, fonts);
}

function report(tokens, fonts) {
	const size = (f) =>
		`${(fs.statSync(path.join(out, f)).size / 1024).toFixed(0)} KB`;
	console.log(
		[
			`令牌 ${tokenNames(tokens).size} 个，字体 ${fonts.length} 片`,
			`bundle.js ${size("components/bundle.js")}，bundle.css ${size("components/bundle.css")}，tokens.json ${size("tokens.json")}`,
			`输出 ${path.relative(process.cwd(), out)}`,
		].join("\n"),
	);
}

await main();
