import { parseSourceMode } from "../lib/sourceMode";
import { DEFAULT_PASSING_SCORE } from "../types/forest";
import type {
	LeafAnimationBlock,
	LeafChapterProgress,
	LeafComposedSection,
	LeafContentBlock,
	LeafCourse,
	LeafCourseResponse,
	LeafGenerationStatus,
	LeafPhaseStatus,
	LeafSection,
	LeafSectionProgress,
	LeafSectionResourceError,
	LeafVideoBlock,
} from "../types/leaf";
import {
	API_BASE_URL,
	authenticatedFetch,
	notifyAuthInvalidFromError,
	readApiError,
} from "./http";

function isRecord(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === "object";
}

function isStringArray(value: unknown): value is string[] {
	return (
		Array.isArray(value) && value.every((item) => typeof item === "string")
	);
}

function normalizeChapterState(value: unknown): LeafChapterProgress["state"] {
	return value === "available" || value === "passed" ? value : "locked";
}

/** 章节进度：旧接口缺少最近一次分数、通过线和薄弱小节时给安全默认。 */
export function normalizeChapterProgress(value: unknown): LeafChapterProgress {
	if (!isRecord(value) || typeof value.chapter_id !== "string") {
		throw new Error("叶茂章节进度格式不正确");
	}
	return {
		chapter_id: value.chapter_id,
		state: normalizeChapterState(value.state),
		best_score: typeof value.best_score === "number" ? value.best_score : 0,
		latest_attempt_id:
			typeof value.latest_attempt_id === "string"
				? value.latest_attempt_id
				: null,
		latest_score:
			typeof value.latest_score === "number" ? value.latest_score : null,
		latest_passed:
			typeof value.latest_passed === "boolean" ? value.latest_passed : null,
		passing_score:
			typeof value.passing_score === "number"
				? value.passing_score
				: DEFAULT_PASSING_SCORE,
		weak_section_ids: isStringArray(value.weak_section_ids)
			? value.weak_section_ids
			: [],
	};
}

function normalizeCourse(value: unknown): LeafCourse {
	if (!isRecord(value)) throw new Error("叶茂数据格式不正确");
	if (
		typeof value.course_node_id !== "string" ||
		typeof value.grade_id !== "string" ||
		typeof value.course_or_chapter_theme !== "string" ||
		typeof value.course_goal !== "string" ||
		!["completed", "current", "locked"].includes(String(value.status)) ||
		typeof value.has_outline !== "boolean"
	) {
		throw new Error("叶茂数据格式不正确");
	}
	return {
		...(value as unknown as LeafCourse),
		source_mode: parseSourceMode(value.source_mode),
	};
}

function normalizeKnowledgePoints(value: unknown[]): string[] {
	return value.flatMap((point) => {
		const candidates =
			typeof point === "string"
				? [point]
				: isRecord(point)
					? [point.name, point.title, point.id, point.knowledge_point_id]
					: [];
		const name = candidates.find(
			(candidate) => typeof candidate === "string" && candidate.trim() !== "",
		);
		return typeof name === "string" ? [name.trim()] : [];
	});
}

function normalizeSection(value: unknown): LeafSection {
	if (!isRecord(value)) throw new Error("叶茂数据格式不正确");
	if (
		typeof value.section_id !== "string" ||
		!(
			value.parent_section_id === null ||
			typeof value.parent_section_id === "string"
		) ||
		typeof value.depth !== "number" ||
		typeof value.title !== "string" ||
		typeof value.order_index !== "number" ||
		typeof value.description !== "string" ||
		!Array.isArray(value.key_knowledge_points) ||
		typeof value.source_textbook_id !== "string" ||
		typeof value.source_textbook_title !== "string" ||
		!isStringArray(value.source_section_ids) ||
		!isStringArray(value.source_section_titles) ||
		typeof value.source_content_chars !== "number"
	) {
		throw new Error("叶茂数据格式不正确");
	}
	return {
		...value,
		key_knowledge_points: normalizeKnowledgePoints(value.key_knowledge_points),
	} as unknown as LeafSection;
}

function normalizeVideoItem(value: unknown): LeafVideoBlock["videos"][number] {
	if (!isRecord(value) || typeof value.url !== "string") {
		throw new Error("叶茂内容格式不正确");
	}

	return {
		title: typeof value.title === "string" ? value.title : "",
		url: value.url,
		cover_url: typeof value.cover_url === "string" ? value.cover_url : "",
		cover_status:
			typeof value.cover_status === "string" ? value.cover_status : "",
		source: typeof value.source === "string" ? value.source : "",
	};
}

function normalizeVideoBlock(value: Record<string, unknown>): LeafVideoBlock {
	if (
		typeof value.brief_id !== "string" ||
		typeof value.title !== "string" ||
		typeof value.purpose !== "string" ||
		(value.status !== "available" && value.status !== "unavailable") ||
		!Array.isArray(value.videos)
	) {
		throw new Error("叶茂内容格式不正确");
	}
	return {
		type: "video",
		brief_id: value.brief_id,
		title: value.title,
		purpose: value.purpose,
		status: value.status,
		videos: value.videos.map(normalizeVideoItem),
	};
}

function normalizeAnimationBlock(
	value: Record<string, unknown>,
): LeafAnimationBlock {
	if (
		typeof value.brief_id !== "string" ||
		typeof value.title !== "string" ||
		(value.status !== "available" && value.status !== "unavailable") ||
		typeof value.html !== "string"
	) {
		throw new Error("叶茂内容格式不正确");
	}
	return value as unknown as LeafAnimationBlock;
}

function normalizeBlock(value: unknown): LeafContentBlock {
	if (!isRecord(value) || typeof value.type !== "string") {
		throw new Error("叶茂内容格式不正确");
	}
	if (value.type === "markdown" && typeof value.markdown === "string") {
		return { type: "markdown", markdown: value.markdown };
	}
	if (value.type === "video") {
		return normalizeVideoBlock(value);
	}
	if (value.type === "animation") {
		return normalizeAnimationBlock(value);
	}
	throw new Error("叶茂内容格式不正确");
}

function normalizeComposedSection(value: unknown): LeafComposedSection {
	if (!isRecord(value) || !Array.isArray(value.blocks)) {
		throw new Error("叶茂内容格式不正确");
	}
	if (
		typeof value.section_id !== "string" ||
		!(
			value.parent_section_id === null ||
			typeof value.parent_section_id === "string"
		) ||
		typeof value.title !== "string" ||
		typeof value.markdown !== "string" ||
		typeof value.generated_at !== "string"
	) {
		throw new Error("叶茂内容格式不正确");
	}
	return {
		section_id: value.section_id,
		parent_section_id: value.parent_section_id,
		title: value.title,
		markdown: value.markdown,
		blocks: value.blocks.map(normalizeBlock),
		generated_at: value.generated_at,
	};
}

function normalizeSectionResourceError(
	value: unknown,
): LeafSectionResourceError {
	if (!isRecord(value)) {
		throw new Error("叶茂内容格式不正确");
	}
	if (
		typeof value.section_id !== "string" ||
		typeof value.phase !== "string" ||
		typeof value.message !== "string" ||
		typeof value.retryable !== "boolean" ||
		typeof value.updated_at !== "string"
	) {
		throw new Error("叶茂内容格式不正确");
	}
	return value as unknown as LeafSectionResourceError;
}

const PHASES = ["markdown", "video", "animation", "compose"] as const;

function normalizePhaseStatus(value: unknown): LeafPhaseStatus {
	return value === "completed" || value === "failed" ? value : null;
}

/** 阶段检查点：缺字段或未知值一律视为“未运行”，不让整页失败。 */
function normalizeSectionProgress(
	value: unknown,
): Record<string, LeafSectionProgress> {
	if (!isRecord(value)) return {};
	const entries = Object.entries(value).filter(([, phases]) =>
		isRecord(phases),
	);
	return Object.fromEntries(
		entries.map(([sectionId, phases]) => {
			const record = phases as Record<string, unknown>;
			const progress = Object.fromEntries(
				PHASES.map((phase) => [phase, normalizePhaseStatus(record[phase])]),
			) as unknown as LeafSectionProgress;
			return [sectionId, progress];
		}),
	);
}

function normalizeGenerationStatus(
	value: unknown,
): LeafGenerationStatus | null {
	if (value === null || value === undefined) return null;
	if (!isRecord(value)) throw new Error("叶茂数据格式不正确");
	if (
		typeof value.course_node_id !== "string" ||
		typeof value.chapter_section_id !== "string" ||
		value.status !== "running" ||
		typeof value.message !== "string"
	) {
		throw new Error("叶茂数据格式不正确");
	}
	return value as unknown as LeafGenerationStatus;
}

export async function fetchLeafCourse(
	token: string,
	courseNodeId: string,
): Promise<LeafCourseResponse> {
	const response = await authenticatedFetch(
		`${API_BASE_URL}/api/leaf/courses/${encodeURIComponent(courseNodeId)}`,
		{
			headers: { Authorization: `Bearer ${token}` },
		},
	);

	if (!response.ok) {
		const error = await readApiError(response);
		notifyAuthInvalidFromError(response, error);
		throw new Error(
			(typeof error?.detail === "string" ? error.detail : null) ??
				"叶茂数据加载失败",
		);
	}

	const payload = await response.json();
	if (!isRecord(payload) || !Array.isArray(payload.sections)) {
		throw new Error("叶茂数据格式不正确");
	}
	if (
		payload.access_state !== "available" &&
		payload.access_state !== "locked"
	) {
		throw new Error("叶茂数据格式不正确");
	}
	const composedRaw = isRecord(payload.section_composed_markdowns)
		? payload.section_composed_markdowns
		: {};
	const sectionComposedMarkdowns = Object.fromEntries(
		Object.entries(composedRaw).map(([sectionId, value]) => [
			sectionId,
			normalizeComposedSection(value),
		]),
	);
	const resourceErrorsRaw = isRecord(payload.section_resource_errors)
		? payload.section_resource_errors
		: {};
	const sectionResourceErrors = Object.fromEntries(
		Object.entries(resourceErrorsRaw).map(([sectionId, value]) => [
			sectionId,
			normalizeSectionResourceError(value),
		]),
	);

	return {
		access_state: payload.access_state,
		chapter_progress: Array.isArray(payload.chapter_progress)
			? payload.chapter_progress.map(normalizeChapterProgress)
			: [],
		course: normalizeCourse(payload.course),
		outline: isRecord(payload.outline) ? payload.outline : null,
		sections: payload.sections.map(normalizeSection),
		section_composed_markdowns: sectionComposedMarkdowns,
		section_resource_errors: sectionResourceErrors,
		section_progress: normalizeSectionProgress(payload.section_progress),
		regenerating_section_ids: isStringArray(payload.regenerating_section_ids)
			? payload.regenerating_section_ids
			: [],
		generation_status: normalizeGenerationStatus(payload.generation_status),
		can_generate: payload.can_generate === true,
		first_generatable_chapter_id:
			typeof payload.first_generatable_chapter_id === "string"
				? payload.first_generatable_chapter_id
				: null,
		locked_reason:
			typeof payload.locked_reason === "string" ? payload.locked_reason : null,
		generation_blocked_reason:
			typeof payload.generation_blocked_reason === "string"
				? payload.generation_blocked_reason
				: null,
	};
}
