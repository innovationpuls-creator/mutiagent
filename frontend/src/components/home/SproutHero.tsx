import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAiWidget } from "../../contexts/AiWidgetContext";
import { useAuth } from "../../contexts/AuthContext";
import { useModelConfig } from "../../contexts/ModelConfigContext";
import {
	branchPathKey,
	sproutProfileKey,
	useActionSucceeded,
} from "../../lib/ai-action";
import { usePlanningRunning } from "../learning/usePlanningRunning";
import { Button } from "../ui/Button";
import { FeedbackState } from "../ui/FeedbackState";
import { ProfileDetailOverlay } from "./ProfileDetailOverlay";
import { SproutFoot } from "./SproutFoot";
import { SproutQuiet } from "./SproutQuiet";
import { SproutStage } from "./SproutStage";
import { withPlanning } from "./sproutPlanning";
import { buildSproutFoot, buildSproutQuiet } from "./sproutStageModel";
import { TodayLearningDetailOverlay } from "./TodayLearningDetailOverlay";
import { useSproutData } from "./useSproutData";
import "./sprout-stage.css";

/** 加载态：舞台形状的静态占位（不跑循环动画，不常驻合成图层）。 */
function SproutLoading() {
	return (
		<section className="sprout-hero sprout-page" aria-busy="true">
			<div className="sprout-first">
				<div className="sprout-stage" data-travel-part="">
					<span className="sprout-skeleton sprout-skeleton--mascot" />
					<span className="sprout-skeleton sprout-skeleton--eyebrow" />
					<span className="sprout-skeleton sprout-skeleton--say" />
					<span className="sprout-skeleton sprout-skeleton--lead" />
				</div>
			</div>
		</section>
	);
}

function SproutError({
	message,
	onRetry,
}: {
	message: string;
	onRetry: () => void;
}) {
	return (
		<section className="sprout-hero sprout-page">
			<FeedbackState
				variant="error"
				title="学习概览加载失败"
				description={message}
				actions={
					<Button variant="secondary" onClick={onRetry}>
						重新加载
					</Button>
				}
			/>
		</section>
	);
}

/** 收起对话时重新取数：草案、画像可能刚在对话里改过。 */
function useOnChatClosed(onClosed: () => void) {
	const { widgetState } = useAiWidget();
	const previous = useRef(widgetState);
	const latest = useRef(onClosed);
	latest.current = onClosed;
	useEffect(() => {
		const wasOpen = previous.current === "EXPANDED";
		previous.current = widgetState;
		if (wasOpen && widgetState !== "EXPANDED") latest.current();
	}, [widgetState]);
}

/** ?panel=profile 深链打开画像浮层；关闭时把参数去掉。 */
function useProfilePanel(ready: boolean) {
	const [params, setParams] = useSearchParams();
	const [open, setOpen] = useState(false);
	useEffect(() => {
		if (params.get("panel") === "profile" && ready) setOpen(true);
	}, [params, ready]);
	const close = () => {
		setOpen(false);
		if (!params.has("panel")) return;
		const next = new URLSearchParams(params);
		next.delete("panel");
		setParams(next, { replace: true });
	};
	return { open, show: () => setOpen(true), close };
}

/**
 * 萌芽：首屏一句“现在做什么”（舞台）和底边旁注，折下是学习画像与当前课程、下一门。
 * 对话里画像或学习路径生成成功后重新取数，画像在原位长出一次。
 */
export function SproutHero() {
	const auth = useAuth();
	const uid = auth.user?.uid;
	const [reload, setReload] = useState(0);
	const [grown, setGrown] = useState(0);
	useActionSucceeded(
		[sproutProfileKey(uid ?? "anonymous"), branchPathKey(uid ?? "anonymous")],
		() => {
			setGrown((n) => n + 1);
			setReload((n) => n + 1);
		},
	);
	const { needsSetup } = useModelConfig();
	const planning = usePlanningRunning();
	useOnChatClosed(() => setReload((n) => n + 1));
	const data = useSproutData(auth.token, uid, reload, needsSetup);
	const profilePanel = useProfilePanel(data.status === "ready");
	const [outlineOpen, setOutlineOpen] = useState(false);

	if (data.status === "error")
		return (
			<SproutError
				message={data.message}
				onRetry={() => setReload((n) => n + 1)}
			/>
		);
	if (data.status === "loading") return <SproutLoading />;

	const { dashboard } = data;
	// 课程详情没回来时浮层打不开：不给“查看完整大纲”这个空入口。
	const base =
		data.stage.secondary?.kind === "outline" &&
		!dashboard.todayLearning.currentCourseDetail
			? { ...data.stage, secondary: null }
			: data.stage;
	const stage = withPlanning(base, planning);
	return (
		<section
			className="sprout-hero sprout-page"
			data-state={stage.kind}
			data-tone={stage.tone}
		>
			<div className="stage-tint" data-tone={stage.tone} aria-hidden="true" />
			<div className="sprout-ring" aria-hidden="true" />
			<div className="sprout-first">
				<SproutStage stage={stage} onOutline={() => setOutlineOpen(true)} />
				<SproutFoot foot={buildSproutFoot(data.canopy)} />
			</div>

			<SproutQuiet
				quiet={buildSproutQuiet(dashboard, stage)}
				grown={grown}
				onOpenProfile={profilePanel.show}
			/>

			{/* 两个详情都从各自的起点升起；常驻挂载，关闭时才能飞回去。 */}
			<ProfileDetailOverlay
				isOpen={profilePanel.open}
				onClose={profilePanel.close}
				profile={dashboard.profile}
			/>
			<TodayLearningDetailOverlay
				isOpen={outlineOpen}
				onClose={() => setOutlineOpen(false)}
				data={dashboard.todayLearning}
				progress={data.course?.progress ?? null}
			/>
		</section>
	);
}
