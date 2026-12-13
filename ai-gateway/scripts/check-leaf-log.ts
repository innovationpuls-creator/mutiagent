/**
 * 用法：npx tsx scripts/check-leaf-log.ts <走查日志.jsonl>...
 * 日志由网关在 LEAF_SSE_LOG_DIR 下写出（仅开发环境）。暂停或刷新中断的那一段没有终止帧，
 * 用 --allow-open 跳过“终止帧”检查。
 */
import { readdirSync, readFileSync } from "node:fs";
import { checkAgainstFixtures, type Frame } from "../src/leaf/contractCheck.js";

const DIR = new URL("../../contracts/sse/", import.meta.url);
const read = (path: string | URL): Frame[] =>
	readFileSync(path, "utf8")
		.split("\n")
		.filter((line) => line.trim())
		.map((line) => JSON.parse(line) as Frame);

const args = process.argv.slice(2);
const allowOpen = args.includes("--allow-open");
const files = args.filter((a) => !a.startsWith("--"));
const fixtures = readdirSync(DIR)
	.filter((f) => f.startsWith("leaf-chapter-") && f.endsWith(".jsonl"))
	.flatMap((f) => read(new URL(f, DIR)));

let failed = false;
for (const file of files) {
	const problems = checkAgainstFixtures(read(file), fixtures).filter((p) => !(allowOpen && p.startsWith("终止帧")));
	console.log(problems.length ? `✗ ${file}\n  ${problems.join("\n  ")}` : `✓ ${file}`);
	failed ||= problems.length > 0;
}
process.exit(failed ? 1 : 0);
