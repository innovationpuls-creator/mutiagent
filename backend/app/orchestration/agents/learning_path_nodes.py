"""learning_path.v2 各类节点的结构：只负责把给定的值摆成契约要求的形状。"""

from __future__ import annotations


def _time_arrangement(
    duration: str, pace_reason: str, semester_scope: str = "上学期"
) -> dict:
    return {
        "semester_scope": semester_scope,
        "duration": duration,
        "pace_reason": pace_reason,
    }


def _knowledge_point(
    *,
    knowledge_point_id: str,
    name: str,
    level: str,
    description: str,
    mastery_standard: str,
    parent_knowledge_point_id: str | None = None,
) -> dict:
    return {
        "knowledge_point_id": knowledge_point_id,
        "name": name,
        "parent_knowledge_point_id": parent_knowledge_point_id,
        "level": level,
        "description": description,
        "mastery_standard": mastery_standard,
    }


def _knowledge_hierarchy(
    *,
    hierarchy_id: str,
    hierarchy_level: str,
    title: str,
    summary: str,
    knowledge_point_ids: list[str],
    parent_hierarchy_id: str | None = None,
) -> dict:
    return {
        "hierarchy_id": hierarchy_id,
        "parent_hierarchy_id": parent_hierarchy_id,
        "hierarchy_level": hierarchy_level,
        "title": title,
        "summary": summary,
        "knowledge_point_ids": knowledge_point_ids,
    }


def _knowledge_relation(
    *,
    from_node_id: str,
    to_node_id: str,
    relation_type: str,
    description: str,
) -> dict:
    return {
        "from_node_id": from_node_id,
        "to_node_id": to_node_id,
        "relation_type": relation_type,
        "description": description,
    }


def _chapter_node(
    *,
    chapter_node_id: str,
    chapter_theme: str,
    knowledge_hierarchy: list[dict],
    core_knowledge_point_ids: list[str],
    key_points: list[str],
    difficult_points: list[str],
    prerequisite_node_ids: list[str],
    learning_sequence: list[str],
    knowledge_relations: list[dict],
    downstream_resource_direction_ids: list[str],
) -> dict:
    return {
        "chapter_node_id": chapter_node_id,
        "chapter_theme": chapter_theme,
        "knowledge_hierarchy": knowledge_hierarchy,
        "core_knowledge_point_ids": core_knowledge_point_ids,
        "key_points": key_points,
        "difficult_points": difficult_points,
        "prerequisite_node_ids": prerequisite_node_ids,
        "learning_sequence": learning_sequence,
        "knowledge_relations": knowledge_relations,
        "downstream_resource_direction_ids": downstream_resource_direction_ids,
    }


def _resource_direction(
    *,
    resource_direction_id: str,
    target_node_ids: list[str],
    resource_type: str,
    generation_goal: str,
    content_requirements: list[str],
    difficulty_level: str,
) -> dict:
    return {
        "resource_direction_id": resource_direction_id,
        "target_node_ids": target_node_ids,
        "resource_type": resource_type,
        "generation_goal": generation_goal,
        "content_requirements": content_requirements,
        "difficulty_level": difficulty_level,
    }


def _critical_path(path_id: str, purpose: str, ordered_node_ids: list[str]) -> dict:
    return {
        "path_id": path_id,
        "purpose": purpose,
        "ordered_node_ids": ordered_node_ids,
    }


def _course_node(
    *,
    course_node_id: str,
    grade_id: str,
    theme: str,
    source: dict,
    course_stage_plan: list[str],
    semester_scope: str = "上学期",
    duration: str,
    pace_reason: str,
    goal: str,
    key_points: list[str],
    difficult_points: list[str],
    learning_sequence: list[str],
    acceptance_criteria: list[str],
    prerequisite_node_ids: list[str],
    chapter_nodes: list[dict],
    core_knowledge_points: list[dict],
    knowledge_relations: list[dict],
    downstream_resource_direction_ids: list[str],
) -> dict:
    return {
        "course_node_id": course_node_id,
        "grade_id": grade_id,
        "course_or_chapter_theme": theme,
        **source,
        "course_stage_plan": course_stage_plan,
        "time_arrangement": _time_arrangement(duration, pace_reason, semester_scope),
        "course_goal": goal,
        "prerequisite_node_ids": prerequisite_node_ids,
        "chapter_nodes": chapter_nodes,
        "core_knowledge_points": core_knowledge_points,
        "key_points": key_points,
        "difficult_points": difficult_points,
        "learning_sequence": learning_sequence,
        "knowledge_relations": knowledge_relations,
        "downstream_resource_direction_ids": downstream_resource_direction_ids,
        "acceptance_criteria": acceptance_criteria,
    }


def _build_course_structure(
    *,
    course_node_id: str,
    theme: str,
    stage_titles: list[str],
    key_points: list[str],
    difficult_points: list[str],
    acceptance_criteria: list[str],
    resource_direction_ids: list[str],
) -> tuple[list[dict], list[dict], list[dict]]:
    knowledge_points = [
        _knowledge_point(
            knowledge_point_id=f"{course_node_id}_kp_{index + 1}",
            name=point,
            level="核心" if index == 0 else "应用",
            description=f"围绕{theme}需要稳定掌握的关键能力：{point}",
            mastery_standard=f"能够把{point}用于{theme}当前阶段任务。",
        )
        for index, point in enumerate(key_points)
    ]
    knowledge_points.extend(
        [
            _knowledge_point(
                knowledge_point_id=f"{course_node_id}_difficulty_{index + 1}",
                name=point,
                level="进阶",
                description=f"{theme}中的重点难点：{point}",
                mastery_standard=f"能够独立定位并处理与{point}相关的问题。",
            )
            for index, point in enumerate(difficult_points)
        ]
    )

    point_ids = [
        item["knowledge_point_id"]
        for item in knowledge_points[: max(1, min(2, len(knowledge_points)))]
    ]
    chapter_nodes: list[dict] = []
    knowledge_relations: list[dict] = []

    for index, stage_title in enumerate(stage_titles, start=1):
        chapter_node_id = f"{course_node_id}_chapter_{index}"
        chapter_key_points = [stage_title]
        if index - 1 < len(key_points):
            chapter_key_points.append(key_points[index - 1])

        stage_hierarchy_id = f"{chapter_node_id}_hier_stage"
        task_hierarchy_id = f"{chapter_node_id}_hier_task"
        chapter_nodes.append(
            _chapter_node(
                chapter_node_id=chapter_node_id,
                chapter_theme=stage_title,
                knowledge_hierarchy=[
                    _knowledge_hierarchy(
                        hierarchy_id=stage_hierarchy_id,
                        hierarchy_level="章节",
                        title=stage_title,
                        summary=f"围绕{stage_title}推进{theme}的主线任务。",
                        knowledge_point_ids=point_ids,
                    ),
                    _knowledge_hierarchy(
                        hierarchy_id=task_hierarchy_id,
                        parent_hierarchy_id=stage_hierarchy_id,
                        hierarchy_level="主题",
                        title=f"{stage_title}阶段任务",
                        summary=f"把{stage_title}拆成可执行任务，并对齐验收要求。",
                        knowledge_point_ids=point_ids,
                    ),
                ],
                core_knowledge_point_ids=point_ids,
                key_points=chapter_key_points,
                difficult_points=difficult_points[:2],
                prerequisite_node_ids=[chapter_nodes[-1]["chapter_node_id"]]
                if chapter_nodes
                else [],
                learning_sequence=[stage_hierarchy_id, task_hierarchy_id],
                knowledge_relations=[
                    _knowledge_relation(
                        from_node_id=course_node_id,
                        to_node_id=chapter_node_id,
                        relation_type="contains",
                        description=f"{theme}课程包含章节 {stage_title}。",
                    )
                ],
                downstream_resource_direction_ids=resource_direction_ids,
            )
        )
        knowledge_relations.append(
            _knowledge_relation(
                from_node_id=chapter_node_id,
                to_node_id=course_node_id,
                relation_type="contains",
                description=f"章节 {stage_title} 属于课程 {theme}。",
            )
        )
        if index > 1:
            knowledge_relations.append(
                _knowledge_relation(
                    from_node_id=f"{course_node_id}_chapter_{index - 1}",
                    to_node_id=chapter_node_id,
                    relation_type="prerequisite",
                    description=f"先完成上一阶段，再进入 {stage_title}。",
                )
            )

    if acceptance_criteria:
        knowledge_relations.append(
            _knowledge_relation(
                from_node_id=course_node_id,
                to_node_id=f"{course_node_id}_acceptance",
                relation_type="applies_to",
                description=f"{theme}最终以验收标准收束：{'；'.join(acceptance_criteria)}",
            )
        )

    return chapter_nodes, knowledge_points, knowledge_relations
