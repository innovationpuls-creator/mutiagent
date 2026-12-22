import type { MascotMode } from "../brand/Mascot";

export type SproutStageKind =
	| "no-profile"
	| "no-course"
	| "draft"
	| "year-done"
	| "locked"
	| "outline"
	| "start"
	| "continue"
	| "generating"
	| "generate-error"
	| "quiz"
	| "review"
	| "retry"
	| "course-done";

export type SproutTone = "warm" | "cool" | "gold";
export type SproutAction =
	| { kind: "link"; label: string; to: string }
	| { kind: "open-ai"; label: string }
	/** 打开对话并请 AI 先出课程草案。 */
	| { kind: "start-path"; label: string; message: string }
	| { kind: "resume-draft"; label: string; sessionId: string }
	/** 先把年级改成下一学年，再开始规划那一年的课。 */
	| { kind: "next-year"; label: string; grade: string }
	| { kind: "outline"; label: string };
export type SproutNodeMark = "done" | "now" | "todo" | "miss";

export interface SproutPathNode {
	key: "上一步" | "现在" | "下一步";
	title: string;
	note: string;
	mark: SproutNodeMark;
}

export interface SproutStage {
	kind: SproutStageKind;
	tone: SproutTone;
	mood: MascotMode;
	eyebrow: { lead: string; course: string | null; tail: string | null };
	say: string;
	lead: string;
	primary: SproutAction;
	secondary: SproutAction | null;
	path: [SproutPathNode, SproutPathNode, SproutPathNode] | null;
	courseId: string | null;
}

export type StageContent = Omit<SproutStage, "courseId" | "tone" | "mood">;

export function link(label: string, to: string): SproutAction {
	return { kind: "link", label, to };
}

export function prev(
	title: string,
	note: string,
	mark: "done" | "miss" = "done",
): SproutPathNode {
	return { key: "上一步", title, note, mark };
}

export function now(title: string, note: string): SproutPathNode {
	return { key: "现在", title, note, mark: "now" };
}

export function later(title: string, note: string): SproutPathNode {
	return { key: "下一步", title, note, mark: "todo" };
}
