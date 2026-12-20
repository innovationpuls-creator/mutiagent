import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import { peekOriginElement, Surface } from "../../lib/motion";
import type { UserProfile } from "../../types/profile";
import { useDialogAccessibility } from "../ui/useDialogAccessibility";
import "./ProfileDetailOverlay.css";

export const PROFILE_CARD_ORIGIN = "sprout-profile-card";

interface ProfileDetailOverlayProps {
	isOpen: boolean;
	onClose: () => void;
	profile: UserProfile;
}

type Group = {
	title: string;
	dot: "lavender" | "sage" | "peach";
	fields: { label: string; value: (profile: UserProfile) => string }[];
};

/** 画像按三组排：方向、现状、节奏。字段顺序就是对话里最常聊到的顺序。 */
const GROUPS: Group[] = [
	{
		title: "你的方向",
		dot: "lavender",
		fields: [
			{ label: "短期目标", value: (p) => p.shortTermGoal },
			{ label: "长期目标", value: (p) => p.longTermGoal },
			{ label: "目标清晰度", value: (p) => p.hasClearGoal },
		],
	},
	{
		title: "你的现状",
		dot: "sage",
		fields: [
			{ label: "知识储备", value: (p) => p.knowledgeFoundation },
			{ label: "实战经验", value: (p) => p.experience },
			{ label: "你的优势", value: (p) => p.strengths },
			{ label: "当前瓶颈", value: (p) => p.weaknesses },
		],
	},
	{
		title: "你的节奏",
		dot: "peach",
		fields: [
			{ label: "学习方式", value: (p) => p.learningMethodPreference },
			{ label: "节奏偏好", value: (p) => p.learningPacePreference },
			{ label: "内容形式", value: (p) => p.contentPreference.join("、") },
			{ label: "每周时间", value: (p) => p.weeklyAvailableTime },
			{ label: "指导需求", value: (p) => p.needGuidance },
			{ label: "约束条件", value: (p) => p.constraints },
		],
	},
];

const filled = (value: string | undefined | null) =>
	Boolean(value && value.trim() !== "" && value !== "未提供");

/** 没聊到的字段如实写"还没聊到"，不替学生编一句"一帆风顺，暂无阻碍"。 */
function FieldValue({ value }: { value: string }) {
	return filled(value) ? (
		<>{value}</>
	) : (
		<span className="overlay-placeholder">还没聊到</span>
	);
}

export function ProfileDetailOverlay({
	isOpen,
	onClose,
	profile,
}: ProfileDetailOverlayProps) {
	const closeRef = useRef<HTMLButtonElement>(null);
	useDialogAccessibility({
		isOpen,
		onClose,
		initialFocusRef: closeRef,
		returnFocus: () => peekOriginElement(PROFILE_CARD_ORIGIN),
	});

	// 展开时锁定背景滚动
	useEffect(() => {
		if (isOpen) {
			document.documentElement.setAttribute("data-overlay-open", "true");
		} else {
			document.documentElement.removeAttribute("data-overlay-open");
		}
		return () => {
			document.documentElement.removeAttribute("data-overlay-open");
		};
	}, [isOpen]);

	// 从画像卡升起，关闭时回到画像卡（rise）；遮罩只改透明度，页面层同时略缩。
	return (
		<Surface
			open={isOpen}
			origin={PROFILE_CARD_ORIGIN}
			label="我的完整画像"
			scrimClassName="overlay-portal"
			className="overlay-content"
			onDismiss={onClose}
		>
			<div className="overlay-header">
				<div>
					<h2 className="overlay-title">我的完整画像</h2>
					<p className="overlay-subtitle">
						{[profile.major, profile.currentGrade, profile.learningStage]
							.filter(filled)
							.join(" · ")}
					</p>
				</div>
				<button
					type="button"
					className="ui-close-btn"
					ref={closeRef}
					onClick={onClose}
					aria-label="关闭"
				>
					<X size={18} aria-hidden="true" />
				</button>
			</div>

			<div className="overlay-scroll-area">
				<div className="overlay-body">
					{GROUPS.map((group) => (
						<section
							className="overlay-section"
							key={group.title}
							aria-label={group.title}
						>
							<h3 className="section-title">
								<span
									className={`section-dot dot-${group.dot}`}
									aria-hidden="true"
								/>
								{group.title}
							</h3>
							<dl className="section-fields">
								{group.fields.map((field) => (
									<div className="field-row" key={field.label}>
										<dt>{field.label}</dt>
										<dd>
											<FieldValue value={field.value(profile)} />
										</dd>
									</div>
								))}
							</dl>
						</section>
					))}
					<p className="overlay-basis">
						学习路径、每节讲解的例子和节奏都按这份画像来安排。想改哪一项，直接在
						AI 对话里告诉它。
					</p>
				</div>
			</div>
		</Surface>
	);
}
