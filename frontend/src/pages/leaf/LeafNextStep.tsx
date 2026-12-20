import { ArrowRight } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "../../components/ui/Button";
import type { LeafSection } from "../../types/leaf";
import {
	getLeafSectionHeading,
	getLeafSectionLabel,
} from "./leafContentParser";

interface LeafNextStepProps {
	courseNodeId: string;
	sections: LeafSection[];
	section: LeafSection;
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

/**
 * 读完一节后的下一步（样板链路 R2）：叶茂这一页唯一的一块深墨，接住“现在要做的那一件事”——
 * 还有下一节就继续读，这一章读完了就去做章节测验，把萌芽 → 叶茂 → 成林串成一条路。
 */
export function LeafNextStep({
	courseNodeId,
	sections,
	section,
	onSelect,
}: LeafNextStepProps) {
	const navigate = useNavigate();
	const next = nextSectionInChapter(sections, section);
	const chapterId = section.parent_section_id ?? section.section_id;
	const chapterLabel = getLeafSectionLabel(chapterId);
	const goNext = () => {
		if (!next) return;
		onSelect(next.section_id);
		window.scrollTo({ top: 0 });
	};
	const goQuiz = () =>
		navigate(
			`/forest/${encodeURIComponent(courseNodeId)}?chapter_id=${encodeURIComponent(chapterId)}`,
		);
	return (
		<aside className="leaf-next brand-ink" aria-label="读完这一节">
			<p className="leaf-next-kicker">读完这一节</p>
			<h2 className="leaf-next-title">
				{next ? getLeafSectionHeading(next) : `${chapterLabel}读完了，做个测验`}
			</h2>
			<p className="leaf-next-meta">
				{next ? `下一节 · ${chapterLabel}` : "通过测验，这一章就在成森里点亮"}
			</p>
			<div className="leaf-next-actions">
				{next ? (
					<Button
						variant="primary"
						icon={<ArrowRight size={16} aria-hidden="true" />}
						onClick={goNext}
					>
						继续读下一节
					</Button>
				) : (
					<Button variant="primary" data-nav-from=".leaf-next" onClick={goQuiz}>
						做{chapterLabel}测验
					</Button>
				)}
			</div>
		</aside>
	);
}
