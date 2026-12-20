import { useEffect, useState } from "react";
import { fetchLeafCourse } from "../../api/leaf";
import { fetchProfileDashboard } from "../../api/profile";
import {
	type CourseProgress,
	summarizeCourseProgress,
} from "../../components/home/courseProgress";
import { readReadingPosition } from "../../lib/readingPosition";
import type { CanopyOverview } from "../../types/canopy";
import type { LeafChapterProgress } from "../../types/leaf";
import { chooseFocusCourse, isCourseDone } from "./canopyFocus";

/** 成森首屏聚焦的那门课：章节进度、叶茂原始记录、本机阅读位置，以及学完态的下一门。 */
export interface FocusCourseData {
	courseId: string | null;
	courseTitle: string;
	progress: CourseProgress | null;
	records: LeafChapterProgress[];
	rememberedSectionId: string | null;
	nextCourse: { id: string; title: string } | null;
	progressFailed: boolean;
}

export type FocusCourseState =
	| { status: "loading" }
	| { status: "ready"; data: FocusCourseData };

type KeyedState = { key: string; state: FocusCourseState };

interface LoadedCourse {
	progress: CourseProgress | null;
	records: LeafChapterProgress[];
	title: string;
	failed: boolean;
}

async function loadCourse(token: string, id: string): Promise<LoadedCourse> {
	try {
		const course = await fetchLeafCourse(token, id);
		return {
			progress: summarizeCourseProgress(course),
			records: course.chapter_progress ?? [],
			title: course.course.course_or_chapter_theme ?? "",
			failed: false,
		};
	} catch {
		return { progress: null, records: [], title: "", failed: true };
	}
}

/** 萌芽的“当前课”；接口失败时退回成森总览里第一门在学的课。 */
async function currentCourse(
	token: string,
	overview: CanopyOverview,
): Promise<{ id: string; title: string } | null> {
	try {
		const dashboard = await fetchProfileDashboard(token);
		const current = dashboard.todayLearning.currentLearningCourse;
		if (current?.course_node_id)
			return {
				id: current.course_node_id,
				title: current.course_or_chapter_theme,
			};
	} catch {
		/* 退回总览 */
	}
	const fallback = overview.courses.find(
		(course) => course.status === "in_progress",
	);
	return fallback ? { id: fallback.id, title: fallback.title } : null;
}

function titleOf(overview: CanopyOverview, id: string, fallback: string) {
	return overview.courses.find((course) => course.id === id)?.title || fallback;
}

/** 最近通过章所在的课：全部通过才返回它的学完态，下一门就是当前课。 */
async function doneFocus(
	token: string,
	uid: string | undefined,
	overview: CanopyOverview,
	next: { id: string; title: string },
): Promise<FocusCourseData | null> {
	const focusId = overview.focusCourseId;
	if (!focusId) return null;
	const focus = await loadCourse(token, focusId);
	if (!isCourseDone(focus.progress)) return null;
	return {
		...toData(focusId, titleOf(overview, focusId, focus.title), focus),
		rememberedSectionId: readReadingPosition(uid, focusId),
		nextCourse: { id: next.id, title: titleOf(overview, next.id, next.title) },
	};
}

/**
 * 当前课还没有任何进度、而最近一次通过的章属于另一门课时，先看那门课是不是刚全部学完
 * （最后一章过线后后端立刻把当前课推进到下一门）：是就显示它的学完态，下一门就是当前课。
 */
async function resolveFocus(
	token: string,
	uid: string | undefined,
	overview: CanopyOverview,
	override: string | null,
): Promise<FocusCourseData> {
	if (overview.courses.length === 0) return emptyFocus();
	const valid =
		override && overview.courses.some((course) => course.id === override)
			? override
			: null;
	const picked = valid
		? { id: valid, title: titleOf(overview, valid, "") }
		: await currentCourse(token, overview);
	if (!picked) return emptyFocus();
	const loaded = await loadCourse(token, picked.id);
	const remembered = readReadingPosition(uid, picked.id);
	const choice =
		valid || loaded.failed
			? "current"
			: chooseFocusCourse({
					currentId: picked.id,
					currentProgress: loaded.progress,
					currentHasMemory: remembered !== null,
					focusCourseId: overview.focusCourseId,
				});
	const done =
		choice === "check-focus"
			? await doneFocus(token, uid, overview, picked)
			: null;
	if (done) return done;
	return {
		...toData(
			picked.id,
			picked.title || titleOf(overview, picked.id, loaded.title),
			loaded,
		),
		rememberedSectionId: remembered,
	};
}

function toData(
	courseId: string,
	courseTitle: string,
	loaded: LoadedCourse,
): FocusCourseData {
	return {
		courseId,
		courseTitle,
		progress: loaded.progress,
		records: loaded.records,
		rememberedSectionId: null,
		nextCourse: null,
		progressFailed: loaded.failed,
	};
}

function emptyFocus(): FocusCourseData {
	return {
		courseId: null,
		courseTitle: "",
		progress: null,
		records: [],
		rememberedSectionId: null,
		nextCourse: null,
		progressFailed: false,
	};
}

/** 总览就绪后再定聚焦课程（需要 focus_course_id 和课程名）。 */
export function useCanopyFocus(
	token: string | null,
	uid: string | undefined,
	overview: CanopyOverview,
	overviewReady: boolean,
	override: string | null,
): FocusCourseState {
	// 结果带上请求的课程和总览：切换课程或重试后，旧结果不会先渲染出来
	const key = `${override ?? ""}|${token ?? ""}|${uid ?? ""}`;
	const [result, setResult] = useState<
		KeyedState & { overview?: CanopyOverview }
	>({ key: "", state: { status: "loading" } });
	useEffect(() => {
		if (!overviewReady || !token) return;
		let cancelled = false;
		resolveFocus(token, uid, overview, override).then((data) => {
			if (!cancelled)
				setResult({ key, overview, state: { status: "ready", data } });
		});
		return () => {
			cancelled = true;
		};
	}, [key, token, uid, overview, overviewReady, override]);
	return result.key === key && result.overview === overview
		? result.state
		: { status: "loading" };
}
