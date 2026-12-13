// 统计构建产物的 gzip 体积（验收 PF-9）。用法：node scripts/bundle-size.mjs [--write]
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const dist = "dist";
const html = readFileSync(join(dist, "index.html"), "utf8");
const entry = [
	...html.matchAll(/(?:src|href)="\/?(assets\/[^"]+\.(?:js|css))"/g),
].map((m) => m[1]);
const all = readdirSync(join(dist, "assets")).filter(
	(f) => f.endsWith(".js") || f.endsWith(".css"),
);
const gz = (file) => gzipSync(readFileSync(join(dist, file))).length;
const firstScreen = entry.reduce((sum, f) => sum + gz(f), 0);
const total = all.reduce((sum, f) => sum + gz(join("assets", f)), 0);
const result = {
	firstScreenGzipBytes: firstScreen,
	totalGzipBytes: total,
	entry,
};
console.log(JSON.stringify(result, null, 2));
if (process.argv.includes("--write")) {
	writeFileSync(
		"e2e/motion/bundle-baseline.json",
		`${JSON.stringify({ measuredAt: new Date().toISOString(), ...result }, null, "\t")}\n`,
	);
}
