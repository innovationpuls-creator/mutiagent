import { ChevronRight } from "lucide-react";
import type React from "react";
import { originProps } from "../../lib/motion";
import type { UserProfile } from "../../types/profile";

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
		"aria-label": "今天 · 你的画像，查看完整详情",
		onClick,
		onKeyDown: (event: React.KeyboardEvent) => {
			if (event.key === "Enter" || event.key === " ") {
				event.preventDefault();
				onClick();
			}
		},
	};
}

/** 画像里还没聊到的字段是空串或“未知”一类占位，不显示。 */
function filled(value: string | undefined): value is string {
	const text = value?.trim() ?? "";
	return text !== "" && !/^(未知|暂无|无|未填写)$/.test(text);
}

/** 完成度环：一道圆环加中间的数字（借鉴 Apple Fitness 的圆环摘要）。 */
function CompletenessRing({ value }: { value: number }) {
	const pct = Math.max(0, Math.min(100, Math.round(value)));
	return (
		<span className="profile-ring" aria-hidden="true">
			<svg viewBox="0 0 48 48" aria-hidden="true">
				<circle className="profile-ring-track" cx="24" cy="24" r="20" />
				<circle
					className="profile-ring-fill"
					cx="24"
					cy="24"
					r="20"
					pathLength={100}
					strokeDasharray={`${pct} 100`}
				/>
			</svg>
			<span className="profile-ring-value">{pct}</span>
		</span>
	);
}

/**
 * 萌芽侧栏的画像（借鉴 Duolingo / Brilliant 右侧栏的小部件）：
 * 顶部一道完成度环和“年级 · 专业”，下面三行“目标 / 基础 / 偏好”，各一句话；
 * 不再是一整段灰字。点开升起完整画像。
 */
export function ProfileCard({
	profile,
	completeness,
	summaryText,
	onClick,
}: ProfileCardProps) {
	const identity = [profile.currentGrade, profile.major]
		.filter(filled)
		.join(" · ");
	const rows = [
		["目标", profile.shortTermGoal],
		["基础", profile.knowledgeFoundation],
		["偏好", profile.learningMethodPreference],
	].filter((row): row is [string, string] => filled(row[1]));
	return (
		<div
			className={`profile-rail ${onClick ? "profile-rail--interactive" : ""}`}
			{...(onClick ? interactiveProps(onClick) : {})}
		>
			<div className="profile-rail-head">
				<CompletenessRing value={completeness} />
				<div>
					<p className="profile-rail-kicker">你的画像</p>
					<p className="profile-rail-identity">{identity || "还没聊到"}</p>
				</div>
			</div>
			{rows.length > 0 ? (
				<dl className="profile-rail-rows">
					{rows.map(([label, value]) => (
						<div key={label} className="profile-rail-row">
							<dt>{label}</dt>
							<dd>{value}</dd>
						</div>
					))}
				</dl>
			) : (
				<p className="profile-rail-summary">{summaryText}</p>
			)}
			{onClick && (
				<span className="profile-rail-more">
					完整画像
					<ChevronRight size={14} aria-hidden="true" />
				</span>
			)}
		</div>
	);
}
