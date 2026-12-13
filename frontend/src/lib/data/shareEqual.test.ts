import { describe, expect, it } from "vitest";
import { shareEqual } from "./shareEqual";

describe("shareEqual", () => {
	it("完全相等时返回旧引用", () => {
		const prev = { a: [1, { b: 2 }], c: null };
		expect(shareEqual(prev, { a: [1, { b: 2 }], c: null })).toBe(prev);
	});

	it("只有变化的分支是新引用", () => {
		const prev = {
			one: { title: "x" },
			two: { title: "y" },
			list: [{ id: 1 }],
		};
		const next = shareEqual(prev, {
			one: { title: "x" },
			two: { title: "z" },
			list: [{ id: 1 }],
		});
		expect(next).not.toBe(prev);
		expect(next.one).toBe(prev.one);
		expect(next.list).toBe(prev.list);
		expect(next.two).toEqual({ title: "z" });
	});

	it("键增减、数组长度变化、类型变化都视为变化", () => {
		const prev: Record<string, unknown> = { a: 1, list: [1, 2] };
		expect(shareEqual(prev, { a: 1 })).not.toBe(prev);
		expect(shareEqual(prev, { a: 1, list: [1, 2], b: undefined })).not.toBe(
			prev,
		);
		const shorter = shareEqual(prev, { a: 1, list: [1] });
		expect(shorter.list).toEqual([1]);
		expect(shareEqual<unknown>({ a: 1 }, [1])).toEqual([1]);
	});
});
