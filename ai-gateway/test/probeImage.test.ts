import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { PROBE_IMAGE_PNG } from "../src/models/probe.js";

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
	let c = n;
	for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
	return c >>> 0;
});

function crc32(bytes: Buffer): number {
	let c = 0xffffffff;
	for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff]! ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
}

function chunks(png: Buffer) {
	const out: Array<{ type: string; data: Buffer; crcOk: boolean }> = [];
	for (let i = SIGNATURE.length; i < png.length; ) {
		const length = png.readUInt32BE(i);
		const typeAndData = png.subarray(i + 4, i + 8 + length);
		out.push({
			type: typeAndData.subarray(0, 4).toString("ascii"),
			data: typeAndData.subarray(4),
			crcOk: crc32(typeAndData) === png.readUInt32BE(i + 8 + length),
		});
		i += 12 + length;
	}
	return out;
}

describe("vision probe image", () => {
	const png = Buffer.from(PROBE_IMAGE_PNG, "base64");

	it("is a well-formed PNG: every chunk's CRC matches (strict decoders reject anything else)", () => {
		expect(png.subarray(0, 8).equals(SIGNATURE)).toBe(true);
		const list = chunks(png);
		expect(list.map((c) => c.type)).toEqual(["IHDR", "IDAT", "IEND"]);
		expect(list.every((c) => c.crcOk)).toBe(true);
	});

	it("decodes to a solid red 16x16 RGB image", () => {
		const [ihdr, idat] = chunks(png);
		expect(ihdr!.data.readUInt32BE(0)).toBe(16);
		expect(ihdr!.data.readUInt32BE(4)).toBe(16);
		expect(ihdr!.data[9]).toBe(2); // colour type RGB
		const raw = inflateSync(idat!.data);
		const rowBytes = 1 + 16 * 3;
		expect(raw.length).toBe(16 * rowBytes);
		for (let row = 0; row < 16; row++) {
			const line = raw.subarray(row * rowBytes + 1, (row + 1) * rowBytes);
			for (let px = 0; px < 16; px++) expect([...line.subarray(px * 3, px * 3 + 3)]).toEqual([255, 0, 0]);
		}
	});
});
