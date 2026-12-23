import { describe, expect, it } from "vitest";
import { safeReturnPath } from "./unsentMessage";

describe("safeReturnPath", () => {
	it("保留站内路径和会话参数", () => {
		expect(safeReturnPath("/sprout?session_id=s-1")).toBe(
			"/sprout?session_id=s-1",
		);
	});

	it.each([
		"//evil.example/a",
		"/\\evil.example",
		"https://evil.example",
		"javascript:alert(1)",
		"sprout",
		null,
	])("不接受站外地址：%s", (value) => {
		expect(safeReturnPath(value)).toBeNull();
	});
});
