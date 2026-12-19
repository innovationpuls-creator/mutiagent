import {
	BookOpen,
	ClipboardCheck,
	LockOpen,
	type LucideIcon,
	Route,
	Sprout,
	Trophy,
} from "lucide-react";

/** “今天这几步”每一步的单色线条图标（替换以前的立体表情图标）。 */
export type StepIcon = "read" | "quiz" | "unlock" | "finish" | "start" | "next";

export const STEP_ICONS: Record<StepIcon, LucideIcon> = {
	read: BookOpen,
	quiz: ClipboardCheck,
	unlock: LockOpen,
	finish: Trophy,
	start: Sprout,
	next: Route,
};
