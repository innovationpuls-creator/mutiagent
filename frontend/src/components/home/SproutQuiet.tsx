import type { ReactNode } from "react";
import { SPROUT_PROFILE_ANCHOR } from "../../lib/ai-action";
import { Grow, originProps } from "../../lib/motion";
import { anchorProps } from "../../lib/presence";
import { PROFILE_CARD_ORIGIN } from "./ProfileDetailOverlay";
import type { SproutQuiet as Quiet } from "./sproutStageModel";

/** 对话里更新画像后，这一层在原位长出一次（grow），首屏不播放。 */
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

function Facts({ facts }: { facts: Quiet["facts"] }) {
	if (facts.length === 0) return null;
	return (
		<dl className="sprout-quiet-facts">
			{facts.map((fact) => (
				<div key={fact.key}>
					<dt>{fact.key}</dt>
					<dd>{fact.value}</dd>
					<dd className="sprout-quiet-sub">{fact.note}</dd>
				</div>
			))}
		</dl>
	);
}

/**
 * 折下的安静层：学习画像（年级、专业、短期目标）和当前课程、下一门。
 * 整层是对话写回画像的落点（SPROUT_PROFILE_ANCHOR），“查看完整画像”是画像浮层的起点。
 */
export function SproutQuiet({
	quiet,
	grown,
	onOpenProfile,
}: {
	quiet: Quiet;
	grown: number;
	onOpenProfile: () => void;
}) {
	return (
		<section className="sprout-quiet" aria-label="学习画像">
			<div
				className="hero-profile-slot"
				data-travel-part=""
				{...anchorProps(SPROUT_PROFILE_ANCHOR)}
			>
				<ProfileSlot grown={grown}>
					<div className="sprout-quiet-in">
						<div className="sprout-quiet-side">
							<p className="stage-eyebrow">
								学习画像
								{quiet.profileLine && <> · {quiet.profileLine}</>}
							</p>
							<button
								type="button"
								className="sprout-more-link"
								onClick={onOpenProfile}
								{...originProps(PROFILE_CARD_ORIGIN)}
							>
								查看完整画像
							</button>
						</div>
						<div className="sprout-quiet-main">
							{quiet.goal && (
								<>
									<p className="stage-eyebrow">短期目标</p>
									<h2 className="sprout-quiet-goal">{quiet.goal}</h2>
								</>
							)}
							<Facts facts={quiet.facts} />
						</div>
					</div>
				</ProfileSlot>
			</div>
		</section>
	);
}
