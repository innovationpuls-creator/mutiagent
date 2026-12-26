/**
 * 把产品用的那一份霞鹜文楷切成按需下载的小片：常用字在前，浏览器只取页面上出现的那几片。
 * 需要 hb-subset（brew install harfbuzz）。结果缓存在 .cache/fonts，字体没变就不重切。
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { codepoints, sfntToWoff2, woffToSfnt } from "./woff.mjs";

const exec = promisify(execFile);
const HAN = /\p{Script=Han}/u;
const PER_COMMON = 220;
const PER_REST = 420;
const PER_RARE = 1600;

/**
 * 仓库文案里出现过的汉字，出现越多越靠前。顺序存在 orderFile 里并提交：
 * 分片跟着它走，改几个字的文案不会让 44 片全部重切、重传。要重排就删掉这个文件。
 */
function rankedFromRepo(roots, orderFile) {
	if (fs.existsSync(orderFile))
		return [...fs.readFileSync(orderFile, "utf8").trim()].map((c) =>
			c.codePointAt(0),
		);
	const count = new Map();
	const visit = (dir) => {
		for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
			const file = path.join(dir, entry.name);
			if (entry.isDirectory()) visit(file);
			else if (/\.(tsx?|md|html)$/.test(entry.name))
				for (const char of fs.readFileSync(file, "utf8"))
					if (HAN.test(char)) count.set(char, (count.get(char) ?? 0) + 1);
		}
	};
	for (const root of roots) visit(root);
	const ranked = [...count]
		.sort((a, b) => b[1] - a[1] || a[0].codePointAt(0) - b[0].codePointAt(0))
		.map(([char]) => char);
	fs.writeFileSync(orderFile, `${ranked.join("")}\n`);
	return ranked.map((char) => char.codePointAt(0));
}

/** GB2312 某几区的汉字：一级常用字 0xB0–0xD7，二级 0xD8–0xF7。 */
function gb2312(from, to) {
	const decoder = new TextDecoder("gbk");
	const out = [];
	for (let hi = from; hi <= to; hi += 1)
		for (let lo = 0xa1; lo <= 0xfe; lo += 1) {
			const char = decoder.decode(new Uint8Array([hi, lo]));
			if (HAN.test(char)) out.push(char.codePointAt(0));
		}
	return out;
}

const chunk = (list, size) =>
	Array.from({ length: Math.ceil(list.length / size) }, (_, i) =>
		list.slice(i * size, (i + 1) * size),
	);

function toRanges(points) {
	const sorted = [...points].sort((a, b) => a - b);
	const ranges = [];
	for (const p of sorted) {
		const last = ranges.at(-1);
		if (last && p === last[1] + 1) last[1] = p;
		else ranges.push([p, p]);
	}
	return ranges;
}
const hex = (n) => n.toString(16).toUpperCase();
const cssRange = (points) =>
	toRanges(points)
		.map(([a, b]) => (a === b ? `U+${hex(a)}` : `U+${hex(a)}-${hex(b)}`))
		.join(", ");

function plan(available, ranked) {
	const left = new Set(available);
	const take = (list) => list.filter((c) => left.delete(c));
	const symbols = take(
		[...available].filter(
			(c) =>
				c < 0x2000 ||
				(c >= 0x2000 && c < 0x2e80) ||
				(c >= 0x3000 && c < 0x3130) ||
				(c >= 0xff00 && c <= 0xffef),
		),
	);
	const latin = symbols.filter(
		(c) =>
			c < 0x180 ||
			(c >= 0x2010 && c <= 0x2193) ||
			(c >= 0x3000 && c <= 0x3020) ||
			c >= 0xff00,
	);
	const isLatin = new Set(latin);
	return [
		latin,
		...chunk(take(ranked), PER_COMMON),
		...chunk(take(gb2312(0xb0, 0xd7)), PER_COMMON),
		...chunk(take(gb2312(0xd8, 0xf7)), PER_REST),
		symbols.filter((c) => !isLatin.has(c)),
		...chunk(
			[...left].sort((a, b) => a - b),
			PER_RARE,
		),
	].filter((c) => c.length > 0);
}

/** 切一片并封成 woff2，写进缓存。 */
async function cut(full, points, cached) {
	const part = `${cached}.ttf`;
	await exec("hb-subset", [
		full,
		`--unicodes=${toRanges(points)
			.map(([a, b]) => `${hex(a)}-${hex(b)}`)
			.join(",")}`,
		"-o",
		part,
	]);
	fs.writeFileSync(cached, await sfntToWoff2(fs.readFileSync(part)));
	fs.rmSync(part);
}

/** 同时最多跑 `limit` 个。 */
async function pool(jobs, limit) {
	const queue = [...jobs];
	const worker = async () => {
		for (let job = queue.shift(); job; job = queue.shift()) await job();
	};
	await Promise.all(Array.from({ length: limit }, worker));
}

export async function buildFonts({
	woff,
	caveat,
	textRoots,
	orderFile,
	cache,
	out,
}) {
	const source = fs.readFileSync(woff);
	const sfnt = woffToSfnt(source);
	const chunks = plan(codepoints(sfnt), rankedFromRepo(textRoots, orderFile));
	fs.mkdirSync(cache, { recursive: true });
	fs.mkdirSync(out, { recursive: true });
	const sourceHash = createHash("sha256").update(source).digest("hex");
	const parts = chunks.map((points, i) => {
		const range = cssRange(points);
		const key = createHash("sha256")
			.update(`${sourceHash}:${range}:v1`)
			.digest("hex")
			.slice(0, 16);
		return {
			points,
			range,
			cached: path.join(cache, `${key}.woff2`),
			file: `lxgw-wenkai-${String(i + 1).padStart(2, "0")}.woff2`,
		};
	});
	const todo = parts.filter((p) => !fs.existsSync(p.cached));
	if (todo.length) {
		const full = path.join(cache, "full.ttf");
		fs.writeFileSync(full, sfnt);
		await pool(
			todo.map((p) => () => cut(full, p.points, p.cached)),
			Math.max(2, Math.floor(os.availableParallelism() / 2)),
		);
		fs.rmSync(full);
	}
	for (const p of parts) fs.copyFileSync(p.cached, path.join(out, p.file));
	fs.copyFileSync(caveat, path.join(out, "caveat-600.woff2"));
	return [
		...parts.map((p) => ({
			family: "LXGW WenKai",
			file: `fonts/${p.file}`,
			weight: "400 500",
			style: "normal",
			unicodeRange: p.range,
		})),
		{
			family: "Caveat",
			file: "fonts/caveat-600.woff2",
			weight: "600",
			style: "normal",
		},
	];
}
