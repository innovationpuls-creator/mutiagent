import { useEffect, useState } from "react";
import { fetchCanopyOverview } from "../../api/branch";
import { fetchForestQuizSession } from "../../api/forest";
import { fetchLeafCourse } from "../../api/leaf";
import { fetchProfileDashboard } from "../../api/profile";
import {
	fetchPendingDraft,
	fetchStudentGrade,
	type PendingDraft,
	type StudentGrade,
} from "../../api/studentState";
import { readReadingPosition } from "../../lib/readingPosition";
import type { CanopyOverview } from "../../types/canopy";
import type { ProfileDashboardData } from "../../types/profile";
import {
	buildSproutStage,
	type SproutCourse,
	type SproutStage,
	toSproutCourse,
} from "./sproutStageModel";

type QuizSize = { questions: number; points: number } | null;

export type SproutData =
	| { status: "loading" }
	| { status: "error"; message: string }
	| {
			status: "ready";
			dashboard: ProfileDashboardData;
			course: SproutCourse | null;
			stage: SproutStage;
			/** 成森概览：只给底边旁注用，失败或还没回来时为 null，不拖首屏。 */
			canopy: CanopyOverview | null;
	  };

interface Loaded {
	/** 取这份数据用的登录凭证：换了账号就不再拿旧数据顶着。 */
	token: string;
	dashboard: ProfileDashboardData;
	course: SproutCourse | null;
	quizSize: QuizSize;
	draft: PendingDraft | null;
	grade: StudentGrade | null;
}

/** 叶茂数据拿不到（没大纲、接口失败）时按 null 处理，舞台退回课程入口。 */
async function loadCourse(
	token: string,
	courseId: string | null,
): Promise<SproutCourse | null> {
	if (!courseId) return null;
	try {
		return toSproutCourse(await fetchLeafCourse(token, courseId));
	} catch {
		return null;
	}
}

/** 题量只是导语里的一句：最多等这么久，过了就不写题量，不拖住首屏。 */
const QUIZ_SIZE_WAIT_MS = 1200;

function within<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
	return Promise.race([
		promise,
		new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
	]);
}

/** 只在要去做测验时取一次题量；题目还没生成或取不到就不写题量。 */
async function loadQuizSize(
	token: string,
	courseId: string,
	course: SproutCourse | null,
): Promise<QuizSize> {
	const next = course?.progress?.next;
	if (next?.kind !== "quiz") return null;
	try {
		const { quiz } = await fetchForestQuizSession(
			token,
			courseId,
			next.chapter.chapterId,
		);
		if (quiz?.status !== "ready" || quiz.questions.length === 0) return null;
		return {
			questions: quiz.questions.length,
			points: quiz.questions.reduce((sum, q) => sum + q.points, 0),
		};
	} catch {
		return null;
	}
}

/** 没有在学的课时，读未完成的草案和下一学年；读不到就不给对应入口。 */
async function loadPlanning(
	token: string,
	dashboard: ProfileDashboardData,
): Promise<Pick<Loaded, "draft" | "grade">> {
	const current = dashboard.todayLearning.currentLearningCourse;
	const yearDone = current?.progress_state === "completed";
	if (dashboard.hasCompleteProfile !== true || (current && !yearDone))
		return { draft: null, grade: null };
	const [draft, grade] = await Promise.all([
		fetchPendingDraft(token).catch(() => null),
		yearDone ? fetchStudentGrade(token).catch(() => null) : null,
	]);
	return { draft, grade };
}

async function loadSprout(token: string): Promise<Loaded> {
	const dashboard = await fetchProfileDashboard(token);
	const courseId =
		dashboard.todayLearning.currentLearningCourse?.course_node_id ?? null;
	const [course, planning] = await Promise.all([
		loadCourse(token, courseId),
		loadPlanning(token, dashboard),
	]);
	const quizSize = courseId
		? await within(
				loadQuizSize(token, courseId, course),
				QUIZ_SIZE_WAIT_MS,
				null,
			)
		: null;
	return { token, dashboard, course, quizSize, ...planning };
}

function useCanopy(token: string | null, reload: number) {
	const [canopy, setCanopy] = useState<{
		token: string;
		overview: CanopyOverview | null;
	} | null>(null);
	useEffect(() => {
		void reload;
		if (!token) return;
		let alive = true;
		fetchCanopyOverview(token)
			.then((overview) => alive && setCanopy({ token, overview }))
			.catch(() => alive && setCanopy({ token, overview: null }));
		return () => {
			alive = false;
		};
	}, [token, reload]);
	// 换了账号不拿上一个账号的概览顶着。
	return canopy?.token === token ? canopy.overview : null;
}

function litOf(canopy: CanopyOverview | null) {
	if (!canopy || canopy.courses.length === 0) return null;
	const done = canopy.courses.filter((c) => c.status === "completed").length;
	return { done, total: canopy.courses.length };
}

/**
 * 萌芽一次取齐首屏要的数据：画像概览 → 当前课程的叶茂进度 →（要做测验时）题量。
 * 全部回来之前首屏是静态占位，避免大句先写“开始学”再跳成“做测验”。
 * 成森概览另取，只影响底边旁注。
 */
export function useSproutData(
	token: string | null,
	uid: string | undefined,
	reload: number,
	needsSetup: boolean,
): SproutData {
	const [loaded, setLoaded] = useState<Loaded | null>(null);
	const [error, setError] = useState<string | null>(null);
	const canopy = useCanopy(token, reload);
	useEffect(() => {
		void reload;
		if (!token) {
			setError("请先登录后查看学习概览。");
			return;
		}
		let alive = true;
		// 重试时先回到加载态；对话里更新画像后的重新取数保留当前舞台，回来再换。
		setError(null);
		loadSprout(token)
			.then((next) => {
				if (!alive) return;
				setLoaded(next);
				setError(null);
			})
			.catch((err: unknown) => {
				if (alive) setError(err instanceof Error ? err.message : "加载失败");
			});
		return () => {
			alive = false;
		};
	}, [token, reload]);
	if (error) return { status: "error", message: error };
	if (!loaded || loaded.token !== token) return { status: "loading" };
	const courseId =
		loaded.dashboard.todayLearning.currentLearningCourse?.course_node_id;
	const stage = buildSproutStage({
		...loaded,
		rememberedSectionId: courseId ? readReadingPosition(uid, courseId) : null,
		lit: litOf(canopy),
		needsSetup,
	});
	return { status: "ready", ...loaded, stage, canopy };
}
