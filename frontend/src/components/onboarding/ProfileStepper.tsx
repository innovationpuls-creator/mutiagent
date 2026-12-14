import type { ChatStage, SessionMessage } from "../../types/chat";
import { PROFILE_STAGE_LABELS } from "./profileStages";

/** 画像收集的四组字段，顺序与后端 `stage` 一致。 */
const PROFILE_STAGES = [
	"basic_info",
	"learning_preference",
	"ability_basis",
	"goal_constraint",
] as const satisfies readonly ChatStage[];

type ProfileStage = (typeof PROFILE_STAGES)[number];
type StageStatus = "completed" | "active" | "pending";
type ConfirmedInfo = NonNullable<SessionMessage["confirmed_info"]>;

const STAGE_FIELDS: Record<ProfileStage, readonly (keyof ConfirmedInfo)[]> = {
	basic_info: ["current_grade", "major"],
	learning_preference: [
		"learning_stage",
		"has_clear_goal",
		"learning_method_preference",
		"learning_pace_preference",
		"content_preference",
		"need_guidance",
	],
	ability_basis: [
		"knowledge_foundation",
		"strengths",
		"weaknesses",
		"experience",
	],
	goal_constraint: [
		"short_term_goal",
		"long_term_goal",
		"weekly_available_time",
		"constraints",
	],
};

function hasFields(info: ConfirmedInfo | undefined, stage: ProfileStage) {
	if (!info) return false;
	return STAGE_FIELDS[stage].some((key) => {
		const value = info[key];
		return Array.isArray(value) ? value.length > 0 : Boolean(value);
	});
}

export function stageStatuses(
	message: SessionMessage | undefined,
): Record<ProfileStage, StageStatus> {
	const current = message?.stage ?? "basic_info";
	const currentIndex = PROFILE_STAGES.indexOf(current as ProfileStage);
	const result = {} as Record<ProfileStage, StageStatus>;
	PROFILE_STAGES.forEach((stage, index) => {
		if (current === "generated") result[stage] = "completed";
		else if (stage === current) result[stage] = "active";
		else if (index < currentIndex || hasFields(message?.confirmed_info, stage))
			result[stage] = "completed";
		else result[stage] = "pending";
	});
	return result;
}

interface ProfileStepperProps {
	message: SessionMessage | undefined;
}

/**
 * 头部内嵌的画像进度：四组字段各一格。窄屏收成“画像 n/4”加四个圆点
 * （样式见 AiGreetingInput.styles.ts `.profile-stepper`）。
 */
export function ProfileStepper({ message }: ProfileStepperProps) {
	const statuses = stageStatuses(message);
	const done = PROFILE_STAGES.filter((s) => statuses[s] === "completed").length;
	return (
		<div className="profile-stepper">
			<span className="profile-stepper-count" aria-hidden="true">
				画像 {done}/{PROFILE_STAGES.length}
			</span>
			<ol
				aria-label={`画像收集进度：已完成 ${done} / ${PROFILE_STAGES.length} 组`}
			>
				{PROFILE_STAGES.map((stage) => (
					<li
						key={stage}
						data-status={statuses[stage]}
						aria-current={statuses[stage] === "active" ? "step" : undefined}
					>
						<span className="profile-stepper-dot" aria-hidden="true" />
						<span className="profile-stepper-label">
							{PROFILE_STAGE_LABELS[stage]}
						</span>
					</li>
				))}
			</ol>
		</div>
	);
}
