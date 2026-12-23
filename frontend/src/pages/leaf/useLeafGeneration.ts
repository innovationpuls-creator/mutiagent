import { useCallback, useEffect, useMemo } from "react";
import {
	type ActionState,
	actionStore,
	isActive,
	type LeafStep,
	leafChapterAdapter,
	leafChapterFromSnapshot,
	leafChapterKey,
	useActionState,
} from "../../lib/ai-action";
import type { LeafCourseResponse } from "../../types/leaf";

/** 叶茂页发起生成的按钮锚点：AI 按下时看向它。 */
export const LEAF_GENERATE_ANCHOR = "leaf-generate";

const STEP_LABEL: Record<LeafStep, string> = {
	markdown: "写讲解",
	video: "找视频",
	animation: "做动画",
	compose: "排版",
};

export function leafStepLabel(step: string): string {
	return STEP_LABEL[step as LeafStep] ?? step;
}

/** 与后端 `_target_sections_for_scope(..., "chapter_sections")` 同口径：章的直接子节，按 order_index。 */
export function chapterLeafSectionIds(
	response: LeafCourseResponse,
	chapterId: string,
): string[] {
	return response.sections
		.filter((section) => section.parent_section_id === chapterId)
		.sort((a, b) => a.order_index - b.order_index)
		.map((section) => section.section_id);
}

/** 服务器快照 → 基线（刷新后如实显示“已暂停”，RT-5）。 */
export function leafBaseline(
	response: LeafCourseResponse,
	chapterId: string,
): ActionState {
	return leafChapterFromSnapshot({
		sectionIds: chapterLeafSectionIds(response, chapterId),
		progress: response.section_progress ?? {},
		errors: response.section_resource_errors,
		composed: new Set(Object.keys(response.section_composed_markdowns)),
		regenerating: new Set(response.regenerating_section_ids ?? []),
	});
}

export interface LeafGenerationSummary {
	total: number;
	composed: number;
	failed: number;
	activeGroup: string | null;
}

export function summarize(
	state: ActionState | undefined,
): LeafGenerationSummary {
	const units = Object.values(state?.units ?? {});
	const composes = units.filter((unit) => unit.step === "compose");
	const growing = units.find((unit) => unit.state === "growing");
	return {
		total: state?.groups.length ?? 0,
		composed: composes.filter((unit) => unit.state === "ready").length,
		failed: new Set(
			units.filter((unit) => unit.state === "failed").map((unit) => unit.group),
		).size,
		activeGroup: growing?.group ?? null,
	};
}

interface Options {
	token: string | null;
	response: LeafCourseResponse | null;
	chapterId: string | null;
	/** 某一节拼装完成：只需要静默刷新数据，不整页重载。 */
	onSectionComposed: (sectionId: string) => void;
}

/** 服务器快照变了就对账（运行中的动作不受影响）。 */
function useSnapshotBaseline(
	key: string | null,
	response: LeafCourseResponse | null,
	chapterId: string | null,
) {
	useEffect(() => {
		if (!key || !response || !chapterId) return;
		actionStore.reconcile(
			key,
			leafChapterAdapter,
			leafBaseline(response, chapterId),
		);
	}, [key, response, chapterId]);
}

/** 某一节拼装完成的那一刻。 */
function useComposedSignal(
	key: string | null,
	onSectionComposed: (sectionId: string) => void,
) {
	useEffect(() => {
		if (!key) return undefined;
		return actionStore.observe((signal) => {
			if (signal.key !== key || signal.type !== "unit") return;
			if (signal.unit.step === "compose" && signal.unit.state === "ready")
				onSectionComposed(signal.unit.group);
		});
	}, [key, onSectionComposed]);
}

/** 叶茂页与 AI 动作运行时之间唯一的连接点。 */
export function useLeafGeneration({
	token,
	response,
	chapterId,
	onSectionComposed,
}: Options) {
	const courseId = response?.course.course_node_id ?? null;
	const key =
		courseId && chapterId ? leafChapterKey(courseId, chapterId) : null;
	const state = useActionState(key ?? "leaf.chapter:none");

	useSnapshotBaseline(key, response, chapterId);
	useComposedSignal(key, onSectionComposed);

	const start = useCallback(
		(mode: "generate" | "regenerate", focus?: string) => {
			if (!key || !token || !courseId || !chapterId) return;
			const params = {
				token,
				courseId,
				chapterId,
				mode,
				...(focus ? { focus } : {}),
			};
			actionStore.start(key, leafChapterAdapter, params, LEAF_GENERATE_ANCHOR);
		},
		[key, token, courseId, chapterId],
	);

	const pause = useCallback(() => {
		if (key) actionStore.pause(key);
	}, [key]);

	const summary = useMemo(() => summarize(state), [state]);
	return {
		key,
		state,
		summary,
		start,
		pause,
		active: state ? isActive(state.phase) : false,
	};
}

/** 同一时刻只保留一次静默刷新；进行中再请求就排到它之后合并成一次。 */
export function useCoalescedRefresh(refresh: () => Promise<unknown>) {
	return useMemo(() => {
		let running: Promise<unknown> | null = null;
		let queued = false;
		const run = (): Promise<unknown> => {
			if (running) {
				queued = true;
				return running;
			}
			running = refresh().finally(() => {
				running = null;
				if (queued) {
					queued = false;
					void run();
				}
			});
			return running;
		};
		return run;
	}, [refresh]);
}
