import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import type { CanopyOverview } from "../../types/canopy";
import { CanopyHero, CanopyHeroError, CanopyHeroSkeleton } from "./CanopyHero";
import { ChapterList, ChapterRings } from "./ChapterRings";
import { type CanopyFocus, deriveCanopyFocus } from "./canopyFocus";
import { type FocusCourseData, useCanopyFocus } from "./useCanopyFocus";

/** 加载中 / 出错时年轮的空壳：一道虚线圈 + 中心角色，版面不跳。 */
const PLACEHOLDER: CanopyFocus = deriveCanopyFocus({
	courses: [],
	quizAttempts: 0,
	courseId: null,
	courseTitle: "",
	progress: null,
	records: [],
	rememberedSectionId: null,
	nextCourse: null,
});

export interface PageFocus {
	focus: CanopyFocus | null;
	data: FocusCourseData | null;
}

/** 整页共用的聚焦课程：首屏、成绩区都从这一份取。 */
export function usePageFocus(
	token: string | null,
	uid: string | undefined,
	overview: CanopyOverview,
	ready: boolean,
): PageFocus {
	const [params] = useSearchParams();
	const state = useCanopyFocus(
		token,
		uid,
		overview,
		ready,
		params.get("course"),
	);
	const data = ready && state.status === "ready" ? state.data : null;
	const focus = useMemo(
		() =>
			data
				? deriveCanopyFocus({
						courses: overview.courses,
						quizAttempts: overview.quizAttempts,
						hasChapterReview: true,
						...data,
					})
				: null,
		[overview, data],
	);
	return { focus, data };
}

interface FirstScreenProps extends PageFocus {
	signedIn: boolean;
	error: string | null;
	onRetry: () => void;
}

/**
 * 成森首屏：左栏写下一步动作，右栏是这门课的年轮（每章一圈），角色坐在年轮中心、也是 AI 入口。
 * 状态色调层按状态改一点色温：测验没过偏冷、这门课学完偏金。
 */
export function CanopyFirstScreen({
	focus,
	data,
	signedIn,
	error,
	onRetry,
}: FirstScreenProps) {
	const shown = focus ?? PLACEHOLDER;
	return (
		<div className="cn-stage" data-travel-part="" data-kind={focus?.kind}>
			<div
				className="stage-tint"
				data-tone={focus?.tone ?? "warm"}
				aria-hidden="true"
			/>
			<div className="cn-hero">
				{error ? (
					<CanopyHeroError
						message={error}
						signedIn={signedIn}
						onRetry={onRetry}
					/>
				) : focus ? (
					<CanopyHero focus={focus} />
				) : (
					<CanopyHeroSkeleton />
				)}
				<ChapterRings
					focus={shown}
					progress={data?.progress ?? null}
					remembered={data?.rememberedSectionId ?? null}
				/>
				<ChapterList
					progress={data?.progress ?? null}
					remembered={data?.rememberedSectionId ?? null}
				/>
			</div>
		</div>
	);
}
