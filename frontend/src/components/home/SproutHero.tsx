import { type ReactNode, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../../contexts/AuthContext";
import {
	branchPathKey,
	SPROUT_PROFILE_ANCHOR,
	sproutProfileKey,
	useActionSucceeded,
} from "../../lib/ai-action";
import { Grow } from "../../lib/motion";
import { anchorProps } from "../../lib/presence";
import { Button } from "../ui/Button";
import { FeedbackState } from "../ui/FeedbackState";
import { ProfileCard } from "./ProfileCard";
import { ProfileDetailOverlay } from "./ProfileDetailOverlay";
import { SproutStage } from "./SproutStage";
import { TodayLearningDetailOverlay } from "./TodayLearningDetailOverlay";
import { useSproutData } from "./useSproutData";
import { YearPathStrip } from "./YearPathStrip";
import "./SproutHero.css";
import "./sprout-v2.css";
import "./sprout-stage.css";

/** 画像卡：对话里更新画像后在原位长出一次（grow），首屏不播放。 */
function ProfileSlot({
	grown,
	children,
}: {
	grown: number;
	children: ReactNode;
}) {
	if (grown === 0) return <>{children}</>;
	return (
		<Grow key={grown} className="hero-profile-grow">
			{children}
		</Grow>
	);
}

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
 * 萌芽：首屏一句“现在做什么”（舞台），下面是画像与这一学年的路径。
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
	const data = useSproutData(auth.token, uid, reload);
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

	const { dashboard, stage } = data;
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
			</div>

			<aside className="sprout-v2-rail" aria-label="学习画像">
				<div
					className="hero-profile-slot"
					data-travel-part=""
					{...anchorProps(SPROUT_PROFILE_ANCHOR)}
				>
					<ProfileSlot grown={grown}>
						<ProfileCard
							profile={dashboard.profile}
							completeness={dashboard.profileCompleteness}
							summaryText={dashboard.profileSummaryText}
							onClick={profilePanel.show}
						/>
					</ProfileSlot>
				</div>
			</aside>
			<YearPathStrip data={dashboard.todayLearning} />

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
