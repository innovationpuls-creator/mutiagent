/**
 * 字体容器：.woff → sfnt，以及 sfnt → .woff2。
 * 子集由 hb-subset 切；它只写 sfnt，所以这里用 Node 自带的 brotli 封成 woff2（不做 glyf 变换）。
 */
import { promisify } from "node:util";
import zlib from "node:zlib";

const brotli = promisify(zlib.brotliCompress);

const pad4 = (n) => (4 - (n % 4)) % 4;

function writeSfnt(flavor, tables) {
	const n = tables.length;
	const log = Math.floor(Math.log2(n));
	const head = Buffer.alloc(12 + 16 * n);
	head.writeUInt32BE(flavor, 0);
	head.writeUInt16BE(n, 4);
	head.writeUInt16BE(16 * 2 ** log, 6);
	head.writeUInt16BE(log, 8);
	head.writeUInt16BE(n * 16 - 16 * 2 ** log, 10);
	const parts = [head];
	let offset = head.length;
	tables.forEach(({ tag, data, checksum }, i) => {
		const at = 12 + 16 * i;
		head.write(tag, at, "latin1");
		head.writeUInt32BE(checksum, at + 4);
		head.writeUInt32BE(offset, at + 8);
		head.writeUInt32BE(data.length, at + 12);
		parts.push(data, Buffer.alloc(pad4(data.length)));
		offset += data.length + pad4(data.length);
	});
	return Buffer.concat(parts);
}

export function woffToSfnt(woff) {
	const tables = Array.from({ length: woff.readUInt16BE(12) }, (_, i) => {
		const at = 44 + 20 * i;
		const offset = woff.readUInt32BE(at + 4);
		const packed = woff.readUInt32BE(at + 8);
		const raw = woff.subarray(offset, offset + packed);
		return {
			tag: woff.toString("latin1", at, at + 4),
			data: packed < woff.readUInt32BE(at + 12) ? zlib.inflateSync(raw) : raw,
			checksum: woff.readUInt32BE(at + 16),
		};
	});
	return writeSfnt(woff.readUInt32BE(4), tables);
}

export function readSfnt(sfnt) {
	return Array.from({ length: sfnt.readUInt16BE(4) }, (_, i) => {
		const at = 12 + 16 * i;
		const offset = sfnt.readUInt32BE(at + 8);
		return {
			tag: sfnt.toString("latin1", at, at + 4),
			data: sfnt.subarray(offset, offset + sfnt.readUInt32BE(at + 12)),
		};
	});
}

function base128(n) {
	const bytes = [n & 0x7f];
	for (let v = n >>> 7; v > 0; v >>>= 7) bytes.unshift((v & 0x7f) | 0x80);
	return Buffer.from(bytes);
}

/** 规范要求 loca 紧跟在 glyf 后面。 */
function ordered(tables) {
	const loca = tables.find((t) => t.tag === "loca");
	return tables
		.filter((t) => t !== loca)
		.flatMap((t) => (t.tag === "glyf" && loca ? [t, loca] : [t]));
}

export async function sfntToWoff2(sfnt) {
	const tables = ordered(readSfnt(sfnt));
	// 63 = 标签写全；glyf / loca 的“不变换”是版本 3，其余表是版本 0。
	const directory = tables.map(({ tag, data }) =>
		Buffer.concat([
			Buffer.from([63 | (tag === "glyf" || tag === "loca" ? 0xc0 : 0)]),
			Buffer.from(tag, "latin1"),
			base128(data.length),
		]),
	);
	const body = await brotli(Buffer.concat(tables.map((t) => t.data)), {
		params: {
			[zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_FONT,
			[zlib.constants.BROTLI_PARAM_QUALITY]: 11,
			[zlib.constants.BROTLI_PARAM_LGWIN]: 22,
		},
	});
	const head = Buffer.alloc(48);
	const dir = Buffer.concat(directory);
	const used = head.length + dir.length + body.length;
	const total = used + pad4(used);
	head.write("wOF2", 0, "latin1");
	head.writeUInt32BE(sfnt.readUInt32BE(0), 4);
	head.writeUInt32BE(total, 8);
	head.writeUInt16BE(tables.length, 12);
	head.writeUInt32BE(
		tables.reduce(
			(sum, t) => sum + t.data.length + pad4(t.data.length),
			12 + 16 * tables.length,
		),
		16,
	);
	head.writeUInt32BE(body.length, 20);
	head.writeUInt16BE(1, 24);
	return Buffer.concat([head, dir, body, Buffer.alloc(pad4(used))]);
}

/** 字体里有哪些字（cmap 格式 12，没有就读格式 4）。 */
export function codepoints(sfnt) {
	const cmap = readSfnt(sfnt).find((t) => t.tag === "cmap").data;
	const found = new Set();
	for (let i = 0; i < cmap.readUInt16BE(2); i += 1) {
		const at = cmap.readUInt32BE(4 + 8 * i + 4);
		const format = cmap.readUInt16BE(at);
		if (format === 12) {
			for (let g = 0; g < cmap.readUInt32BE(at + 12); g += 1) {
				const from = cmap.readUInt32BE(at + 16 + 12 * g);
				const to = cmap.readUInt32BE(at + 20 + 12 * g);
				for (let c = from; c <= to; c += 1) found.add(c);
			}
		} else if (format === 4) {
			const segments = cmap.readUInt16BE(at + 6) / 2;
			for (let s = 0; s < segments; s += 1) {
				const to = cmap.readUInt16BE(at + 14 + 2 * s);
				const from = cmap.readUInt16BE(at + 16 + 2 * segments + 2 * s);
				for (let c = from; c <= to && c < 0xffff; c += 1) found.add(c);
			}
		}
	}
	return found;
}
