import { afterEach, describe, expect, it, vi } from "vitest";
import {
	readingPositionKey,
	readReadingPosition,
	writeReadingPosition,
} from "./readingPosition";

afterEach(() => vi.unstubAllGlobals());

function stubStorage(store: Record<string, string> = {}) {
	vi.stubGlobal("localStorage", {
		getItem: (key: string) => store[key] ?? null,
		setItem: (key: string, value: string) => {
			store[key] = value;
		},
	});
	return store;
}

describe("readingPosition", () => {
	it("键名与叶茂原来的写法一致，换了用户或课程互不影响", () => {
		expect(readingPositionKey("u1", "c1")).toBe("onetree:reading:u1:c1");
		const store = stubStorage();
		writeReadingPosition("u1", "c1", "1.3");
		expect(store["onetree:reading:u1:c1"]).toBe("1.3");
		expect(readReadingPosition("u1", "c1")).toBe("1.3");
		expect(readReadingPosition("u2", "c1")).toBeNull();
	});

	it("存储不可用时读到 null、写入不报错", () => {
		vi.stubGlobal("localStorage", {
			getItem: () => {
				throw new Error("denied");
			},
			setItem: () => {
				throw new Error("denied");
			},
		});
		expect(readReadingPosition("u1", "c1")).toBeNull();
		expect(() => writeReadingPosition("u1", "c1", "1.1")).not.toThrow();
	});
});
