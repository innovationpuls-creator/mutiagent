from __future__ import annotations

import copy

from app.core.quiz_policy import PASSING_SCORE
from app.orchestration.agents.learning_path_nodes import (
    _build_course_structure,
    _course_node,
    _critical_path,
    _knowledge_relation,
    _resource_direction,
)
from app.orchestration.grade_contract import grade_display_name
from app.orchestration.source_mode import course_source_issue, course_source_of

DEFAULT_TOPIC = "学习路径"
MIN_LEARNING_PATH_COURSES = 4
MAX_LEARNING_PATH_COURSES = 8


def _validate_learning_path_contract(path_data: dict) -> str:
    if path_data.get("schema_version") != "learning_path.v2.course_node":
        return "学习路径 schema_version 不正确。"
    current = path_data.get("current_learning_course")
    if not isinstance(current, dict):
        return "学习路径缺少 current_learning_course。"
    progress_state = current.get("progress_state")
    if progress_state not in {"in_progress", "completed"}:
        return (
            "current_learning_course.progress_state 必须是 in_progress 或 completed。"
        )
    grade_id = current.get("grade_id")
    course_id = current.get("course_node_id")
    grade_plans = path_data.get("grade_plans")
    if not isinstance(grade_plans, dict):
        return "current_learning_course.grade_id 无法定位。"
    grade_plan = grade_plans.get(grade_id)
    if not isinstance(grade_plan, dict):
        return "current_learning_course.grade_id 无法定位。"
    course_nodes = grade_plan.get("course_nodes")
    if not isinstance(course_nodes, list):
        return "current_learning_course.course_node_id 无法定位。"
    normalized_course_nodes = [
        course for course in course_nodes if isinstance(course, dict)
    ]
    if (
        not MIN_LEARNING_PATH_COURSES
        <= len(normalized_course_nodes)
        <= MAX_LEARNING_PATH_COURSES
    ):
        return "当前学年课程数量必须在 4 到 8 门之间。"
    if not any(
        course.get("course_node_id") == course_id for course in normalized_course_nodes
    ):
        return "current_learning_course.course_node_id 无法定位。"
    return _course_sources_issue(normalized_course_nodes)


def _course_sources_issue(courses: list[dict]) -> str:
    for course in courses:
        if issue := course_source_issue(course):
            return f"课程《{course.get('course_or_chapter_theme')}》{issue}。"
    return ""


def _path_courses(path_data: dict, grade_year: str) -> list[dict]:
    grade_plans = path_data.get("grade_plans")
    if not isinstance(grade_plans, dict):
        return []
    grade_plan = grade_plans.get(grade_year)
    if not isinstance(grade_plan, dict):
        return []
    course_nodes = grade_plan.get("course_nodes")
    if not isinstance(course_nodes, list):
        return []
    return [course for course in course_nodes if isinstance(course, dict)]


def _current_course_from_node(
    course: dict,
    *,
    progress_state: str = "in_progress",
    current_focus: str | None = None,
    next_action: str | None = None,
) -> dict:
    return {
        "grade_id": course["grade_id"],
        "course_node_id": course["course_node_id"],
        "course_or_chapter_theme": course["course_or_chapter_theme"],
        "course_goal": course["course_goal"],
        "time_arrangement": course["time_arrangement"],
        "current_focus": current_focus
        or f"正在学习 {course['course_or_chapter_theme']}",
        "progress_state": progress_state,
        "next_action": next_action or "开始第一章的学习",
    }


def _normalize_goal_type(value: str) -> str:
    normalized = value.strip()
    if normalized in {"考试", "课程学习", "项目实践", "能力提升", "就业准备", "其他"}:
        return normalized

    lowered = normalized.lower()
    if "exam" in lowered or "考试" in normalized:
        return "考试"
    if "course" in lowered or "课程" in normalized:
        return "课程学习"
    if "project" in lowered or "项目" in normalized:
        return "项目实践"
    if (
        "career" in lowered
        or "job" in lowered
        or "求职" in normalized
        or "就业" in normalized
    ):
        return "就业准备"
    if "ability" in lowered or "skill" in lowered or "能力" in normalized:
        return "能力提升"
    return "其他"


def _normalize_semester_scope(
    value: str, *, course_index: int, total_courses: int
) -> str:
    normalized = value.strip()
    for scope in ("上学期", "下学期", "寒假", "暑假", "全年级内弹性安排"):
        if scope in normalized:
            return scope
    if "上" in normalized and "学期" in normalized:
        return "上学期"
    if "下" in normalized and "学期" in normalized:
        return "下学期"
    if "寒" in normalized:
        return "寒假"
    if "暑" in normalized:
        return "暑假"
    return "上学期" if course_index < total_courses else "下学期"


def _normalize_difficulty_level(value: str) -> str:
    normalized = value.strip()
    if normalized in {"入门", "基础", "中级", "高级"}:
        return normalized

    lowered = normalized.lower()
    if "begin" in lowered or "starter" in lowered or "入门" in normalized:
        return "入门"
    if "basic" in lowered or "foundation" in lowered or "基础" in normalized:
        return "基础"
    if "high" in lowered or "advanced" in lowered or "高级" in normalized:
        return "高级"
    if "medium" in lowered or "intermediate" in lowered or "中级" in normalized:
        return "中级"
    return "中级"


def _normalize_grade_goal(
    value: str, *, grade_year: str, default_grade_goal: str
) -> str:
    normalized = value.strip()
    if not normalized:
        return default_grade_goal
    lowered = normalized.lower()
    if lowered == grade_year.lower() or lowered.startswith("year_"):
        return default_grade_goal
    return normalized


def _default_grade_goal(topic: str) -> str:
    """Fallback goal of a grade (the plan itself comes from the agent)."""
    return f"围绕{topic}完成本学年学习"


def _build_learning_path_from_course_specs(
    profile: dict,
    *,
    grade_year: str,
    learning_topic: str,
    grade_goal: str,
    goal_type: str,
    desired_outcome: str,
    four_year_outcome: str,
    current_focus: str,
    next_action: str,
    course_specs: list[dict],
) -> dict:
    confirmed = profile.get("confirmed_info", {}) if isinstance(profile, dict) else {}
    major = str(confirmed.get("major") or "")
    current_grade = str(confirmed.get("current_grade") or "")
    weekly_time = str(confirmed.get("weekly_available_time") or "")
    # 系统按默认补全的字段不是学生自述，不写进学习基线。
    defaulted = set(profile.get("defaulted_fields") or [])

    def stated(field: str) -> str:
        return "" if field in defaulted else str(confirmed.get(field) or "")

    constraints = stated("constraints")
    weaknesses_text = stated("weaknesses")
    weaknesses = [item for item in weaknesses_text.split("、") if item]
    knowledge_foundation = stated("knowledge_foundation")
    mastered_content = [knowledge_foundation] if knowledge_foundation else []
    topic = learning_topic or DEFAULT_TOPIC
    resource_directions: list[dict] = []
    grade_name = grade_display_name(grade_year, current_grade)
    default_grade_goal = _default_grade_goal(topic)

    def build_course_resources(
        course_node_id: str, theme: str, focus: list[str], difficulty_level: str
    ) -> list[str]:
        resource_id = f"{course_node_id}_resource"
        resource_directions.append(
            _resource_direction(
                resource_direction_id=resource_id,
                target_node_ids=[course_node_id],
                resource_type="文档",
                generation_goal=f"围绕{theme}生成阶段讲义与任务清单",
                content_requirements=focus + ["包含阶段验收标准", "包含复盘问题"],
                difficulty_level=difficulty_level,
            )
        )
        return [resource_id]

    grade_courses: list[dict] = []
    global_relations: list[dict] = []
    ordered_node_ids: list[str] = []
    previous_course_id = ""
    for index, spec in enumerate(course_specs, start=1):
        resource_ids = build_course_resources(
            spec["course_node_id"],
            spec["theme"],
            spec["key_points"][:2],
            spec["difficulty_level"],
        )
        chapter_nodes, core_knowledge_points, knowledge_relations = (
            _build_course_structure(
                course_node_id=spec["course_node_id"],
                theme=spec["theme"],
                stage_titles=spec["stage_titles"],
                key_points=spec["key_points"],
                difficult_points=spec["difficult_points"],
                acceptance_criteria=spec["acceptance_criteria"],
                resource_direction_ids=resource_ids,
            )
        )
        prerequisite_node_ids = [previous_course_id] if previous_course_id else []
        grade_courses.append(
            _course_node(
                course_node_id=spec["course_node_id"],
                grade_id=grade_year,
                theme=spec["theme"],
                source=spec["source"],
                course_stage_plan=spec["course_stage_plan"],
                semester_scope=_normalize_semester_scope(
                    str(spec.get("semester_scope") or ""),
                    course_index=index,
                    total_courses=len(course_specs),
                ),
                duration=spec["duration"],
                pace_reason=spec["pace_reason"],
                goal=spec["goal"],
                key_points=spec["key_points"],
                difficult_points=spec["difficult_points"],
                learning_sequence=spec["stage_titles"],
                acceptance_criteria=spec["acceptance_criteria"],
                prerequisite_node_ids=prerequisite_node_ids,
                chapter_nodes=chapter_nodes,
                core_knowledge_points=core_knowledge_points,
                knowledge_relations=knowledge_relations,
                downstream_resource_direction_ids=resource_ids,
            )
        )
        if previous_course_id:
            global_relations.append(
                _knowledge_relation(
                    from_node_id=previous_course_id,
                    to_node_id=spec["course_node_id"],
                    relation_type="extends",
                    description=(
                        f"先完成 {previous_course_id}，再进入 {spec['theme']}。"
                    ),
                )
            )
        previous_course_id = spec["course_node_id"]
        ordered_node_ids.append(spec["course_node_id"])

    grade_plans = {
        grade_year: {
            "grade_id": grade_year,
            "grade_name": grade_name,
            "grade_goal": grade_goal or default_grade_goal,
            "course_nodes": grade_courses,
        }
    }
    if not grade_courses:
        raise ValueError("学习路径 course_specs 为空，无法展开为完整路径。")
    current_course = grade_courses[0]
    normalized_current_focus = (
        current_focus.strip()
        if isinstance(current_focus, str) and current_focus.strip()
        else f"正在学习 {current_course['course_or_chapter_theme']}"
    )
    normalized_next_action = (
        next_action.strip()
        if isinstance(next_action, str) and next_action.strip()
        else "开始第一章的学习"
    )
    current_learning_course = _current_course_from_node(
        current_course,
        current_focus=normalized_current_focus,
        next_action=normalized_next_action,
    )

    return {
        "schema_version": "learning_path.v2.course_node",
        "learning_goal": {
            "target_course_or_skill": topic,
            "goal_type": _normalize_goal_type(goal_type),
            "desired_outcome": desired_outcome,
            "four_year_outcome": four_year_outcome,
        },
        "learner_baseline": {
            "current_grade": current_grade,
            "major": major,
            "mastered_content": mastered_content,
            "weaknesses": weaknesses,
            "constraints": [constraints] if constraints else [],
            "weekly_available_time": weekly_time,
        },
        "planning_rules": {
            "node_unit": "course_node",
            "grade_boundary_rule": "一个学年生成一张学习路径表，按课程节点递进",
            "sequence_rule": "同一年级内先完成前置课程，再推进后续课程",
            "resource_rule": "按课程节点生成资源与后续练习",
        },
        "grade_plans": grade_plans,
        "knowledge_graph": {
            "global_relations": global_relations,
            "critical_paths": [
                _critical_path(
                    f"{grade_year}_learning_path",
                    f"围绕{topic}形成 {grade_name} 当前学年的主路径",
                    ordered_node_ids,
                )
            ],
        },
        "resource_generation_contract": {
            "downstream_agents": [
                "course_knowledge_agent",
                "section_markdown_agent",
                "section_video_search_agent",
                "section_html_animation_agent",
            ],
            "resource_directions": resource_directions,
        },
        "dynamic_update_contract": {
            "trackable_metrics": ["题目得分", "项目里程碑完成度"],
            "update_triggers": [f"score > {PASSING_SCORE}", "milestone completed"],
            "adjustment_strategy": "通过后推进下一门课程，未通过则补强薄弱点",
        },
        "current_learning_courses": [current_learning_course],
        "current_learning_course": current_learning_course,
    }


def _scope_learning_path_to_grade_year(path_dict: dict, grade_year: str) -> dict:
    scoped_path = copy.deepcopy(path_dict)
    grade_plans = scoped_path.get("grade_plans")
    if not isinstance(grade_plans, dict) or grade_year not in grade_plans:
        return scoped_path

    scoped_path["grade_plans"] = {grade_year: grade_plans[grade_year]}
    courses = _path_courses(scoped_path, grade_year)
    if not courses:
        return scoped_path

    current = scoped_path.get("current_learning_course")
    if not isinstance(current, dict) or current.get("grade_id") != grade_year:
        current = _current_course_from_node(courses[0])
        scoped_path["current_learning_course"] = current

    current_courses = scoped_path.get("current_learning_courses")
    if not isinstance(current_courses, list) or not current_courses:
        scoped_path["current_learning_courses"] = [
            scoped_path["current_learning_course"]
        ]
    else:
        scoped_path["current_learning_courses"] = [
            scoped_path["current_learning_course"]
        ]
    return scoped_path


def _bind_confirmed_course_sources(
    path_dict: dict, grade_year: str, intake_courses: list[dict] | None
) -> dict:
    courses = _path_courses(path_dict, grade_year)
    expected_courses = intake_courses if isinstance(intake_courses, list) else []
    if not courses or not expected_courses:
        return path_dict
    if len(courses) != len(expected_courses):
        raise ValueError("学习路径 course_nodes 数量必须与已确认课程草案一致。")

    for index, course_node in enumerate(courses):
        intake_course = expected_courses[index]
        course_node["course_or_chapter_theme"] = str(intake_course["title"]).strip()
        course_node.update(course_source_of(intake_course))
        course_node["course_stage_plan"] = [
            str(item).strip()
            for item in course_node.get("course_stage_plan", [])
            if str(item).strip()
        ] or [
            str(item).strip()
            for item in course_node.get("learning_sequence", [])
            if str(item).strip()
        ]
    return path_dict


def _build_learning_path_from_plan(
    profile: dict,
    *,
    grade_year: str,
    learning_topic: str,
    plan_data: dict,
    intake_courses: list[dict] | None = None,
    course_node_ids: list[str] | None = None,
) -> dict:
    """course_node_ids 与草案课程一一对应；不传时按位置编号。"""
    if plan_data.get("schema_version") == "learning_path.v2.course_node":
        scoped_path = _scope_learning_path_to_grade_year(plan_data, grade_year)
        return _bind_confirmed_course_sources(scoped_path, grade_year, intake_courses)

    default_grade_goal = _default_grade_goal(learning_topic or DEFAULT_TOPIC)

    raw_course_specs = plan_data.get("course_specs")
    if not isinstance(raw_course_specs, list):
        raise ValueError("学习路径规划结果缺少 course_specs。")
    if (
        not MIN_LEARNING_PATH_COURSES
        <= len(raw_course_specs)
        <= MAX_LEARNING_PATH_COURSES
    ):
        raise ValueError("学习路径 course_specs 数量必须在 4 到 8 门之间。")

    expected_courses = intake_courses if isinstance(intake_courses, list) else []
    if expected_courses and len(raw_course_specs) != len(expected_courses):
        raise ValueError("学习路径 course_specs 数量必须与已确认课程草案一致。")

    course_specs: list[dict] = []
    for index, spec in enumerate(raw_course_specs, start=1):
        if not isinstance(spec, dict):
            continue
        intake_course = (
            expected_courses[index - 1] if index <= len(expected_courses) else {}
        )
        intake_title = (
            str(intake_course["title"]).strip()
            if isinstance(intake_course, dict)
            else ""
        )
        intake_purpose = (
            str(intake_course["purpose"]).strip()
            if isinstance(intake_course, dict)
            else ""
        )
        spec_goal = str(spec.get("goal") or "").strip()
        course_specs.append(
            {
                "course_node_id": (
                    course_node_ids[index - 1]
                    if course_node_ids
                    else f"{grade_year}_course_{index}"
                ),
                "theme": intake_title or str(spec.get("theme") or "").strip(),
                "source": course_source_of(intake_course),
                "semester_scope": str(spec.get("semester_scope") or "").strip(),
                "duration": str(spec.get("duration") or "").strip(),
                "pace_reason": str(spec.get("pace_reason") or "").strip(),
                "goal": spec_goal or intake_purpose,
                "stage_titles": [
                    str(item).strip()
                    for item in spec.get("stage_titles", [])
                    if str(item).strip()
                ],
                "key_points": [
                    str(item).strip()
                    for item in spec.get("key_points", [])
                    if str(item).strip()
                ],
                "difficult_points": [
                    str(item).strip()
                    for item in spec.get("difficult_points", [])
                    if str(item).strip()
                ],
                "acceptance_criteria": [
                    str(item).strip()
                    for item in spec.get("acceptance_criteria", [])
                    if str(item).strip()
                ],
                "course_stage_plan": [
                    str(item).strip()
                    for item in spec.get("stage_titles", [])
                    if str(item).strip()
                ],
                "difficulty_level": _normalize_difficulty_level(
                    str(spec.get("difficulty_level") or "中级")
                ),
            }
        )

    path_dict = _build_learning_path_from_course_specs(
        profile,
        grade_year=grade_year,
        learning_topic=learning_topic,
        grade_goal=_normalize_grade_goal(
            str(plan_data.get("grade_goal") or ""),
            grade_year=grade_year,
            default_grade_goal=default_grade_goal,
        ),
        goal_type=str(plan_data.get("goal_type") or "").strip() or "课程学习",
        desired_outcome=str(
            plan_data.get("desired_outcome")
            or next((spec["goal"] for spec in course_specs if spec["goal"]), "")
            or f"掌握{learning_topic}本学年的核心内容"
        ).strip(),
        four_year_outcome=str(
            plan_data.get("four_year_outcome") or "形成本专业的系统能力"
        ).strip(),
        current_focus=str(plan_data.get("current_focus") or "").strip(),
        next_action=str(plan_data.get("next_action") or "").strip(),
        course_specs=course_specs,
    )
    return _bind_confirmed_course_sources(path_dict, grade_year, intake_courses)
