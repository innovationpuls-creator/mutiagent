import { expect, it } from "vitest";
import { courseMarkOf } from "./courseMark";

it("图标不随课名里的单字变化，同一门课色调固定", () => {
	const ids = ["year_1_course_1", "year_1_course_2", "year_1_course_3"];
	expect(new Set(ids.map((id) => courseMarkOf(id).icon)).size).toBe(1);
	expect(courseMarkOf("树立信念").icon).toBe(courseMarkOf("图书馆学").icon);
	expect(courseMarkOf(ids[0])).toEqual(courseMarkOf(ids[0]));
	expect(new Set(ids.map((id) => courseMarkOf(id).tone)).size).toBe(3);
});
