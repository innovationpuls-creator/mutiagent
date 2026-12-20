import { useNavigate } from "react-router-dom";
import { Button } from "../../components/ui/Button";
import type { LeafCourseResponse, LeafSection } from "../../types/leaf";
import { getLeafSectionLabel } from "./leafContentParser";
import {
	buildLeafNext,
	type LeafNextAction,
	type LeafNextLink,
	leafTitleTier,
} from "./leafOpenerModel";

interface LeafNextStepProps {
	response: LeafCourseResponse;
	section: LeafSection;
	/** 本章能生成内容：下一节还没有内容时说明打开后可以生成。 */
	canGenerate: boolean;
	onSelect: (sectionId: string) => void;
}

/** 同一章里排在这一节后面的那一节；这一章读完时返回 null。 */
export function nextSectionInChapter(
	sections: LeafSection[],
	section: LeafSection,
): LeafSection | null {
	const siblings = sections
		.filter((s) => s.parent_section_id === section.parent_section_id)
		.sort((a, b) => a.order_index - b.order_index);
	const at = siblings.findIndex((s) => s.section_id === section.section_id);
	return at >= 0 ? (siblings[at + 1] ?? null) : null;
}

function quizPath(courseNodeId: string, chapterId: string): string {
	return `/forest/${encodeURIComponent(courseNodeId)}?chapter_id=${encodeURIComponent(chapterId)}`;
}

function useRunAction(
	courseNodeId: string,
	onSelect: (sectionId: string) => void,
) {
	const navigate = useNavigate();
	return (action: LeafNextAction) => {
		if (action.kind === "read") onSelect(action.sectionId);
		else if (action.kind === "quiz")
			navigate(quizPath(courseNodeId, action.chapterId));
		else navigate("/canopy");
	};
}

/** 去成林的按钮从这一块出发转场（viewTravel 的 data-nav-from）。 */
function navFrom(link: LeafNextLink): string | undefined {
	return link.action.kind === "quiz" ? ".leaf-next" : undefined;
}

function nextNote(
	response: LeafCourseResponse,
	section: LeafSection,
	canGenerate: boolean,
): string | null {
	const next = nextSectionInChapter(response.sections, section);
	if (!next) return null;
	const label = getLeafSectionLabel(next.section_id);
	return canGenerate
		? `${label} 还没有内容，打开后可以生成本章内容。`
		: `${label} 还没有内容。`;
}

/**
 * 读完一节后的下一步：还有下一节就继续读，本章最后一节按测验状态去做测验、读下一章或去成森。
 * 页尾一块暖色舞台（不是深墨：本页唯一的深墨是首屏的本节要点），文案见 buildLeafNext。
 */
export function LeafNextStep({
	response,
	section,
	canGenerate,
	onSelect,
}: LeafNextStepProps) {
	const model = buildLeafNext(response, section);
	const run = useRunAction(response.course.course_node_id, onSelect);
	const { primary } = model;
	const note =
		model.nextReady === false ? nextNote(response, section, canGenerate) : null;
	return (
		<aside className="leaf-next" aria-label="读完这一节">
			<p className="stage-eyebrow leaf-next-eyebrow">{model.eyebrow}</p>
			<h2 className="leaf-next-say" data-tier={leafTitleTier(model.say)}>
				{model.say}
			</h2>
			{model.lead ? (
				<p className="stage-lead leaf-next-lead">{model.lead}</p>
			) : null}
			{note ? <p className="stage-note leaf-next-note">{note}</p> : null}
			<div className="leaf-next-actions">
				{primary ? (
					<Button
						variant="primary"
						data-nav-from={navFrom(primary)}
						onClick={() => run(primary.action)}
					>
						{primary.label}
					</Button>
				) : null}
				{model.secondary.map((link) => (
					<button
						key={link.label}
						type="button"
						className="leaf-link"
						data-nav-from={navFrom(link)}
						onClick={() => run(link.action)}
					>
						{link.label}
					</button>
				))}
			</div>
		</aside>
	);
}
