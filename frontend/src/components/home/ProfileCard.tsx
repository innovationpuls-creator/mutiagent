import type React from "react";
import type { CSSProperties } from "react";
import { originProps } from "../../lib/motion";
import type { UserProfile } from "../../types/profile";
import { StatusBadge } from "../ui/StatusBadge";

/** 完整画像从这张卡片升起、关闭时回到它（ProfileDetailOverlay）。 */
export const PROFILE_CARD_ORIGIN = "sprout-profile-card";

interface ProfileCardProps {
	profile: UserProfile;
	completeness: number;
	summaryText: string;
	onClick?: () => void;
}

/** 可点击时：按钮语义、键盘可用，并登记为完整画像的起点。 */
function interactiveProps(onClick: () => void) {
	return {
		...originProps(PROFILE_CARD_ORIGIN),
		role: "button" as const,
		tabIndex: 0,
		onClick,
		onKeyDown: (event: React.KeyboardEvent) => {
			if (event.key === "Enter" || event.key === " ") {
				event.preventDefault();
				onClick();
			}
		},
	};
}

/**
 * 主卡片 — 用户画像摘要
 * 复刻 Headspace 主推荐卡片的版式：左侧装饰球体 + 右侧内容摘要
 */
export function ProfileCard({
	profile,
	completeness,
	summaryText,
	onClick,
}: ProfileCardProps) {
	const topTags = profile.contentPreference.slice(0, 3);

	return (
		<div
			className={`profile-card ${onClick ? "profile-card--interactive" : ""}`}
			{...(onClick ? interactiveProps(onClick) : {})}
		>
			{/* Whisper badge — 对应 Headspace 的 "TODAY · 10 MIN" */}
			<div className="profile-card-whisper">
				<span className="whisper-dot active" />
				<span>今天 · 你的画像</span>
				{onClick && (
					<span className="whisper-action">
						查看完整详情
						<svg
							width="12"
							height="12"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							strokeWidth="2"
							strokeLinecap="round"
							strokeLinejoin="round"
							aria-hidden="true"
							style={{ marginLeft: 4 }}
						>
							<polyline points="9 18 15 12 9 6"></polyline>
						</svg>
					</span>
				)}
			</div>

			{/* 装饰性发光球体 — 对应 Headspace 的 3D 金色球 */}
			<div className="profile-sphere-wrap">
				<div className="profile-sphere" aria-hidden="true" />
			</div>

			{/* 画像内容区 */}
			<div className="profile-body">
				<h3 className="profile-summary-title">看见自己，</h3>
				<p className="profile-summary-subtitle">才能走得更远</p>

				<p className="profile-summary-text">{summaryText}</p>

				{/* 标签区 — 对应 Headspace 的教师信息 + breath badge */}
				<div className="profile-tags">
					<span className="profile-tag-avatar" aria-hidden="true">
						{profile.major.charAt(0)}
					</span>
					<span className="profile-tag-name">{profile.major}</span>
					<span className="profile-tag-role">
						{profile.currentGrade} · {profile.learningStage}
					</span>
					{topTags.map((tag) => (
						<StatusBadge key={tag} variant="pill" tone="accent">
							{tag}
						</StatusBadge>
					))}
				</div>
			</div>

			{/* 呼吸指示条 — 对应 Headspace 的 "breathe in" 指示器 */}
			<div className="profile-breathe-strip">
				<span className="breathe-indicator-dot" aria-hidden="true" />
				<span className="breathe-label">画像完成度</span>
				<div
					className="breathe-track"
					role="progressbar"
					aria-valuenow={completeness}
					aria-valuemin={0}
					aria-valuemax={100}
				>
					<div
						className="breathe-fill motion-fill"
						style={{ "--fill": completeness / 100 } as CSSProperties}
					/>
				</div>
			</div>
		</div>
	);
}
