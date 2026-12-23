import { ArrowRight } from "lucide-react";
import { Button } from "../../components/ui/Button";
import type { LeafCourseResponse, LeafSection } from "../../types/leaf";
import { LeafSectionProgress } from "./LeafSectionProgress";
import { getLeafChildSections, getLeafSectionLabel } from "./leafContentParser";
import { isSectionReady, leafTitleText } from "./leafOpenerModel";

interface LeafChapterSectionsProps {
	response: LeafCourseResponse;
	chapter: LeafSection;
	/** 正在生成时的动作键；没有在生成时为 null */
	actionKey: string | null;
	growingIds: ReadonlySet<string>;
	note: string | null;
	onGenerate: (() => void) | null;
	onSelectSection: (sectionId: string) => void;
}

/**
 * 章本身没有正文，内容都在小节里：这里列出本章小节和各自的状态，点一行就去读那一节。
 * 生成中每节用四段进度环，生成好一节就能先读一节。
 */
export function LeafChapterSections({
	response,
	chapter,
	actionKey,
	growingIds,
	note,
	onGenerate,
	onSelectSection,
}: LeafChapterSectionsProps) {
	const sections = getLeafChildSections(response.sections, chapter.section_id);
	const firstReady = sections.find((item) =>
		isSectionReady(response, item.section_id),
	);
	return (
		<section className="leaf-chapter" aria-label="本章小节">
			<ol className="leaf-chapter-list">
				{sections.map((item) => {
					const id = item.section_id;
					const growing = actionKey !== null && growingIds.has(id);
					const ready = !growing && isSectionReady(response, id);
					return (
						<li key={id}>
							<button
								type="button"
								className="leaf-chapter-row"
								onClick={() => onSelectSection(id)}
							>
								<span className="leaf-chapter-num">{id}</span>
								<span className="leaf-chapter-title">
									{leafTitleText(item)}
								</span>
								<span className="leaf-chapter-state">
									{growing ? (
										<LeafSectionProgress actionKey={actionKey} sectionId={id} />
									) : null}
									{growing ? "生成中" : ready ? "可以阅读" : "未生成"}
								</span>
								<ArrowRight aria-hidden="true" />
							</button>
						</li>
					);
				})}
			</ol>
			{firstReady ? (
				<Button
					variant="primary"
					className="leaf-empty-action"
					onClick={() => onSelectSection(firstReady.section_id)}
				>
					{`开始读 ${getLeafSectionLabel(firstReady.section_id)}`}
				</Button>
			) : onGenerate ? (
				<Button
					variant="primary"
					className="leaf-empty-action"
					onClick={onGenerate}
				>
					生成本章内容
				</Button>
			) : note ? (
				<p className="stage-note">{note}</p>
			) : null}
		</section>
	);
}
