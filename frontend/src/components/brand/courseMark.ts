import { BookOpen, type LucideIcon } from "lucide-react";

/**
 * 课程的标识：一本书的线条图标 + 一个封面色调（文档 15）。
 * 以前按课名里的单个字挑图标，会把“树立信念”配成树、“图书馆学”配成网络图；
 * 课名说不准类别，所以图标统一，色调只由课程 id 决定，同一门课处处相同，用来区分而不表示学科。
 */
/** mist：没解锁的课程，灰掉的封面。 */
export type CoverTone = "sky" | "plum" | "sage" | "coral" | "sand" | "mist";

export interface CourseMark {
	icon: LucideIcon;
	tone: CoverTone;
}

const TONES = ["coral", "sky", "sage", "plum", "sand"] as const;

export function courseMarkOf(courseId: string): CourseMark {
	let hash = 0;
	for (const char of courseId) {
		hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
	}
	return { icon: BookOpen, tone: TONES[hash % TONES.length] ?? "coral" };
}
