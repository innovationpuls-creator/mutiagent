import styled from "styled-components";
import type {
	GradeId,
	KnowledgeRelation,
	LearningPathResult,
	ResourceDirection,
} from "../../types/chat";

interface LearningPathCardProps {
	path: LearningPathResult;
}

interface ListBlockProps {
	items: string[];
}

/** 没有内容就不渲染，不展示"等待补充"之类的占位文案。 */
function ListBlock({ items }: ListBlockProps) {
	if (items.length === 0) {
		return null;
	}

	return (
		<List>
			{items.map((item) => (
				<li key={item}>{item}</li>
			))}
		</List>
	);
}

function ListSection({ title, items }: { title: string; items: string[] }) {
	if (items.length === 0) {
		return null;
	}

	return (
		<SubSection>
			<h5>{title}</h5>
			<ListBlock items={items} />
		</SubSection>
	);
}

function TextPair({ label, value }: { label: string; value: string }) {
	if (!value) {
		return null;
	}

	return (
		<div>
			<dt>{label}</dt>
			<dd>{value}</dd>
		</div>
	);
}

const gradeOrder: GradeId[] = [
	"year_1",
	"year_2",
	"year_3",
	"year_4",
	"year_5",
];

const relationTypeLabels: Record<string, string> = {
	prerequisite: "先修",
	contains: "包含",
	parallel: "并行",
	reinforces: "强化",
	applies_to: "应用",
	extends: "扩展",
	review_before: "复习先于",
	resource_basis_for: "资源基础",
};

function findResourceDirections(
	path: LearningPathResult,
	ids: string[],
): ResourceDirection[] {
	return path.resource_generation_contract.resource_directions.filter(
		(direction) => ids.includes(direction.resource_direction_id),
	);
}

/** 把内部节点 id 解析成学生能读懂的名称；解析不到就返回 undefined，调用方跳过。 */
function buildNameResolver(
	gradePlans: NonNullable<LearningPathResult["grade_plans"][GradeId]>[],
): (id: string) => string | undefined {
	const names = new Map<string, string>();
	for (const gradePlan of gradePlans) {
		for (const course of gradePlan.course_nodes) {
			names.set(course.course_node_id, course.course_or_chapter_theme);
			for (const point of course.core_knowledge_points) {
				names.set(point.knowledge_point_id, point.name);
			}
			for (const chapter of course.chapter_nodes) {
				names.set(chapter.chapter_node_id, chapter.chapter_theme);
				for (const item of chapter.knowledge_hierarchy) {
					names.set(item.hierarchy_id, item.title);
				}
			}
		}
	}
	return (id) => names.get(id);
}

const termLabels: Record<string, string> = {
	course_node: "课程节点",
	chapter_node: "章节节点",
};

const internalIdPattern = /\b[a-z]+(?:_[a-z0-9]+)+\b/g;

/** 文本里夹带的内部 id 换成名称；解析不到的整个去掉，避免界面出现 year_1_course_1。 */
function humanizeTexts(
	items: string[],
	resolve: (id: string) => string | undefined,
): string[] {
	return items
		.map((item) =>
			item
				.replace(internalIdPattern, (id) => resolve(id) ?? termLabels[id] ?? "")
				.replace(/\s*→\s*(?=→|$)/g, "")
				.trim(),
		)
		.filter(Boolean);
}

function describeRelations(
	relations: KnowledgeRelation[],
	resolve: (id: string) => string | undefined,
): string[] {
	const lines: string[] = [];
	for (const relation of relations) {
		const from = resolve(relation.from_node_id);
		const to = resolve(relation.to_node_id);
		if (!from || !to) {
			continue;
		}
		const label = relationTypeLabels[relation.relation_type] ?? "关联";
		lines.push(
			`${from} ${label} ${to}${relation.description ? `：${relation.description}` : ""}`,
		);
	}
	return lines;
}

function buildPathTitle(
	gradePlans: NonNullable<LearningPathResult["grade_plans"][GradeId]>[],
	currentLearningCourse?: LearningPathResult["current_learning_course"],
): string {
	if (currentLearningCourse?.grade_id) {
		const activePlan = gradePlans.find(
			(p) => p.grade_id === currentLearningCourse.grade_id,
		);
		if (activePlan) {
			return `${activePlan.grade_name}课程路径`;
		}
	}
	if (gradePlans.length === 1) {
		return `${gradePlans[0].grade_name}课程路径`;
	}
	if (gradePlans.length > 1) {
		return "多学年课程路径";
	}
	return "当前年级课程路径";
}

export function LearningPathCard({ path }: LearningPathCardProps) {
	const orderedGradePlans = gradeOrder
		.map((gradeId) => path.grade_plans[gradeId])
		.filter((gradePlan) => gradePlan !== undefined);
	const pathTitle = buildPathTitle(
		orderedGradePlans,
		path.current_learning_course,
	);
	const resolveName = buildNameResolver(orderedGradePlans);
	const { learner_baseline: baseline, learning_goal: goal } = path;
	const hasConstraints =
		baseline.mastered_content.length > 0 ||
		baseline.weaknesses.length > 0 ||
		baseline.constraints.length > 0;
	const criticalPaths = path.knowledge_graph.critical_paths
		.map((pathItem) => {
			const names = pathItem.ordered_node_ids
				.map(resolveName)
				.filter((name): name is string => Boolean(name));
			return names.length > 0
				? `${pathItem.purpose}：${names.join(" → ")}`
				: "";
		})
		.filter(Boolean);
	const globalRelations = describeRelations(
		path.knowledge_graph.global_relations,
		resolveName,
	);
	const resourceDirections =
		path.resource_generation_contract.resource_directions.map(
			(direction) => `${direction.resource_type}：${direction.generation_goal}`,
		);
	const updateBasis = humanizeTexts(
		[
			...path.dynamic_update_contract.trackable_metrics,
			...path.dynamic_update_contract.update_triggers,
		],
		resolveName,
	);
	const adjustmentStrategy = humanizeTexts(
		[path.dynamic_update_contract.adjustment_strategy],
		resolveName,
	)[0];

	return (
		<Card>
			<Header>
				<strong>{pathTitle}</strong>
			</Header>

			<Section>
				<h3>目标与基础画像</h3>
				<GoalGrid>
					<TextPair
						label="目标课程或技能"
						value={goal.target_course_or_skill}
					/>
					<TextPair label="学习目标类型" value={goal.goal_type} />
					<TextPair label="最终效果" value={goal.desired_outcome} />
					<TextPair label="四年结果" value={goal.four_year_outcome} />
					<TextPair label="当前年级" value={baseline.current_grade} />
					<TextPair label="专业方向" value={baseline.major} />
					<TextPair
						label="每周可用时间"
						value={baseline.weekly_available_time}
					/>
				</GoalGrid>
			</Section>

			{hasConstraints ? (
				<Section>
					<h3>画像约束</h3>
					<RouteGrid>
						<ListSection title="已掌握内容" items={baseline.mastered_content} />
						<ListSection title="薄弱环节" items={baseline.weaknesses} />
						<ListSection title="学习约束" items={baseline.constraints} />
					</RouteGrid>
				</Section>
			) : null}

			<Section>
				<h3>年级课程节点</h3>
				<GradeStack>
					{orderedGradePlans.map((gradePlan) => (
						<GradeCard key={gradePlan.grade_id}>
							<GradeHeader>
								<h4>{gradePlan.grade_name}</h4>
								{gradePlan.grade_goal ? <p>{gradePlan.grade_goal}</p> : null}
							</GradeHeader>

							<CourseStack>
								{gradePlan.course_nodes.map((courseNode) => {
									const prerequisites = courseNode.prerequisite_node_ids
										.map(resolveName)
										.filter((name): name is string => Boolean(name));
									const hierarchyLines = courseNode.chapter_nodes
										.map((chapterNode) => ({
											id: chapterNode.chapter_node_id,
											theme: chapterNode.chapter_theme,
											items: chapterNode.knowledge_hierarchy.map(
												(item) =>
													`${item.hierarchy_level}：${item.title}${item.summary ? `，${item.summary}` : ""}`,
											),
										}))
										.filter((chapter) => chapter.theme);
									const directions = findResourceDirections(
										path,
										courseNode.downstream_resource_direction_ids,
									);
									const timeText = [
										courseNode.time_arrangement.semester_scope,
										courseNode.time_arrangement.duration,
									]
										.filter(Boolean)
										.join(" · ");

									return (
										<CourseItem key={courseNode.course_node_id}>
											<CourseHeader>
												<h5>{courseNode.course_or_chapter_theme}</h5>
												{timeText ? <TimeText>{timeText}</TimeText> : null}
											</CourseHeader>

											{courseNode.course_goal ? (
												<Overview>{courseNode.course_goal}</Overview>
											) : null}

											<Fold>
												<summary>课程详情</summary>
												<FoldBody>
													<StageGrid>
														<ListSection
															title="先修知识"
															items={prerequisites}
														/>
														<ListSection
															title="学习顺序"
															items={humanizeTexts(
																courseNode.learning_sequence,
																resolveName,
															)}
														/>
														<ListSection
															title="重点"
															items={courseNode.key_points}
														/>
														<ListSection
															title="难点"
															items={courseNode.difficult_points}
														/>
													</StageGrid>

													{courseNode.core_knowledge_points.length > 0 ? (
														<SubSection>
															<h5>核心知识点</h5>
															<KnowledgeGrid>
																{courseNode.core_knowledge_points.map(
																	(knowledgePoint) => (
																		<KnowledgeItem
																			key={knowledgePoint.knowledge_point_id}
																		>
																			<span>{knowledgePoint.level}</span>
																			<strong>{knowledgePoint.name}</strong>
																			<p>{knowledgePoint.description}</p>
																			<small>
																				{knowledgePoint.mastery_standard}
																			</small>
																		</KnowledgeItem>
																	),
																)}
															</KnowledgeGrid>
														</SubSection>
													) : null}

													{hierarchyLines.length > 0 ? (
														<SubSection>
															<h5>章节与知识点层级</h5>
															<ChapterStack>
																{hierarchyLines.map((chapter) => (
																	<ChapterItem key={chapter.id}>
																		<strong>{chapter.theme}</strong>
																		<ListBlock items={chapter.items} />
																	</ChapterItem>
																))}
															</ChapterStack>
														</SubSection>
													) : null}

													<ListSection
														title="知识点之间的关系"
														items={describeRelations(
															courseNode.knowledge_relations,
															resolveName,
														)}
													/>

													{directions.length > 0 ? (
														<SubSection>
															<h5>后续资源生成方向</h5>
															<ResourceGrid>
																{directions.map((direction) => (
																	<ResourceItem
																		key={direction.resource_direction_id}
																	>
																		<span>
																			{direction.resource_type} ·{" "}
																			{direction.difficulty_level}
																		</span>
																		<strong>{direction.generation_goal}</strong>
																		<ListBlock
																			items={direction.content_requirements}
																		/>
																	</ResourceItem>
																))}
															</ResourceGrid>
														</SubSection>
													) : null}

													<ListSection
														title="验收标准"
														items={courseNode.acceptance_criteria}
													/>
												</FoldBody>
											</Fold>
										</CourseItem>
									);
								})}
							</CourseStack>
						</GradeCard>
					))}
				</GradeStack>
			</Section>

			<Section>
				<Fold>
					<summary>全局关系与更新规则</summary>
					<FoldBody>
						<RouteGrid>
							<ListSection title="关键路径" items={criticalPaths} />
							<ListSection title="跨节点关系" items={globalRelations} />
							<ListSection
								title="后续资源生成方向"
								items={resourceDirections}
							/>
							<ListSection title="动态更新依据" items={updateBasis} />
							{adjustmentStrategy ? (
								<SubSection>
									<h5>调整策略</h5>
									<Overview>{adjustmentStrategy}</Overview>
								</SubSection>
							) : null}
						</RouteGrid>
					</FoldBody>
				</Fold>
			</Section>
		</Card>
	);
}

const Card = styled.article`
  inline-size: min(100%, var(--container-default));
  display: grid;
  gap: var(--space-24);
  align-self: flex-start;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface-raised);
  padding: var(--space-24);
  color: var(--color-text-primary);
  font-family: var(--font-body);

  h3,
  h4,
  h5,
  p,
  dl,
  dd {
    margin: 0;
  }

  h3 {
    color: var(--color-text-primary);
    font-size: var(--text-h5);
    font-weight: var(--font-weight-medium);
    line-height: 1.4;
  }

  h4,
  h5,
  dt {
    color: var(--color-text-secondary);
    font-size: var(--text-body-sm);
    font-weight: var(--font-weight-medium);
    line-height: 1.6;
  }

  p,
  dd,
  li {
    color: var(--color-text-primary);
    font-size: var(--text-body-sm);
    line-height: 1.8;
    text-wrap: pretty;
  }

  @media (max-width: 767px) {
    padding: var(--space-24);
  }
`;

const Header = styled.header`
  display: grid;
  gap: var(--space-4);
  padding-block-end: var(--space-16);
  border-block-end: 1px solid var(--color-border);

  strong {
    color: var(--color-text-primary);
    font-size: var(--text-h4);
    font-weight: var(--font-weight-medium);
    line-height: 1.4;
    text-wrap: pretty;
  }
`;

const Section = styled.section`
  display: grid;
  gap: var(--space-16);
`;

const SubSection = styled.div`
  display: grid;
  gap: var(--space-8);
  min-inline-size: 0;
`;

const GoalGrid = styled.dl`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(var(--container-narrow), 100%), 1fr));
  gap: var(--space-12);

  div {
    display: grid;
    gap: var(--space-4);
  }
`;

const List = styled.ul`
  display: grid;
  gap: var(--space-4);
  margin: 0;
  padding-inline-start: var(--space-24);

  li::marker {
    color: var(--color-primary);
  }
`;

const GradeStack = styled.div`
  display: grid;
  gap: var(--space-16);
`;

const GradeCard = styled.article`
  display: grid;
  gap: var(--space-16);
  padding-block-start: var(--space-16);
  border-block-start: 1px solid var(--color-border);
`;

const GradeHeader = styled.header`
  display: grid;
  gap: var(--space-4);
  min-inline-size: 0;
`;

const CourseStack = styled.div`
  display: grid;
  gap: var(--space-16);
`;

const CourseItem = styled.article`
  display: grid;
  gap: var(--space-12);
  padding-block-start: var(--space-16);
  border-block-start: 1px solid var(--color-border-subtle);
`;

const CourseHeader = styled.header`
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-12);

  @media (max-width: 767px) {
    display: grid;
    gap: var(--space-4);
  }
`;

const TimeText = styled.p`
  flex: 0 0 auto;
  color: var(--color-text-muted);
  font-size: var(--text-caption);
  line-height: 1.6;
`;

const Fold = styled.details`
  display: grid;
  gap: var(--space-12);

  summary {
    inline-size: fit-content;
    color: var(--color-primary);
    font-size: var(--text-body-sm);
    font-weight: var(--font-weight-medium);
    line-height: 1.6;
    cursor: pointer;
    border-radius: var(--radius-sm);
  }

  summary:focus-visible {
    outline: 2px solid var(--color-focus-ring);
    outline-offset: var(--space-4);
  }

  &[open] > summary {
    margin-block-end: var(--space-12);
  }
`;

const FoldBody = styled.div`
  display: grid;
  gap: var(--space-16);
`;

const StageGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(var(--container-narrow), 100%), 1fr));
  gap: var(--space-16);
`;

const Overview = styled.p`
  color: var(--color-text-secondary);
`;

const RouteGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(var(--container-narrow), 100%), 1fr));
  gap: var(--space-16);
`;

const KnowledgeGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(var(--container-narrow), 100%), 1fr));
  gap: var(--space-12);
`;

const KnowledgeItem = styled.article`
  display: grid;
  gap: var(--space-4);

  span,
  small {
    color: var(--color-text-secondary);
    font-size: var(--text-caption);
    line-height: 1.6;
  }

  strong {
    color: var(--color-text-primary);
    font-size: var(--text-body-sm);
    font-weight: var(--font-weight-medium);
    line-height: 1.6;
  }
`;

const ChapterStack = styled.div`
  display: grid;
  gap: var(--space-8);
`;

const ChapterItem = styled.article`
  display: grid;
  gap: var(--space-8);

  strong {
    color: var(--color-text-primary);
    font-size: var(--text-body-sm);
    font-weight: var(--font-weight-medium);
    line-height: 1.6;
  }
`;

const ResourceGrid = styled.div`
  display: grid;
  gap: var(--space-8);
`;

const ResourceItem = styled.article`
  display: grid;
  gap: var(--space-8);

  span {
    color: var(--color-text-secondary);
    font-size: var(--text-caption);
    line-height: 1.6;
  }

  strong {
    color: var(--color-text-primary);
    font-size: var(--text-body-sm);
    font-weight: var(--font-weight-medium);
    line-height: 1.6;
  }
`;
