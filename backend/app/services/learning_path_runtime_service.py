"""Internal helpers for the TS gateway's intake / learning-path agents (M5).

The model-facing steps moved to the gateway; the deterministic parts that already
encode the `learning_path.v2.course_node` contract stay here and are exposed over
`/internal/*`, so the contract has a single implementation.
"""

from __future__ import annotations

from datetime import datetime, timezone

from sqlmodel import Session

from app.orchestration.source_mode import (
    GENERAL,
    course_source_issue,
    course_source_of,
)
from app.services.course_content_service import (
    course_content_snapshot,
    stable_fingerprint,
)
from app.services.course_identity import (
    assign_course_ids,
    completed_course_ids,
    course_id_of,
    course_title_of,
    replaced_courses,
    source_identity,
    with_inherited_progress,
)
from app.services.knowledge_base_service import validate_course_textbook_binding
from app.services.learning_path_service import (
    get_all_year_learning_paths,
    get_current_learning_course,
    get_grade_courses,
    get_learning_path_progress_snapshots,
    get_year_learning_path,
    removed_course_ids,
    upsert_year_learning_path,
)
from app.services.student_lock import lock_student


def progress_snapshots(session: Session, user_uid: str) -> list[dict[str, object]]:
    return get_learning_path_progress_snapshots(
        get_all_year_learning_paths(session, user_uid)
    )


def _completed_ids(path: dict, grade_year: str) -> set[str]:
    return completed_course_ids(
        get_grade_courses(path, grade_year),
        get_current_learning_course(path),
        grade_year,
    )


class PathImpactChanged(Exception):
    def __init__(self, impact: dict):
        self.impact = impact


def path_change_impact(
    session: Session, user_uid: str, grade_year: str, intake_courses: list[dict]
) -> dict:
    """按草案预览。保存时用同一算法，但待删 ID 取自实际提交的路径。"""
    previous = get_year_learning_path(session, user_uid, grade_year) or {}
    _validate_new_bindings(
        session, intake_courses, get_grade_courses(previous, grade_year)
    )
    removed = replaced_courses(get_grade_courses(previous, grade_year), intake_courses)
    return _impact(session, user_uid, grade_year, previous, removed, intake_courses)


def _impact(
    session: Session,
    user_uid: str,
    grade_year: str,
    previous: dict,
    removed: list[dict],
    upcoming: list[dict],
) -> dict:
    completed = _completed_ids(previous, grade_year)
    losses_by_course = []
    versions = {}
    for course in removed:
        course_id = course_id_of(course)
        losses, version = course_content_snapshot(session, user_uid, course_id)
        if course_id in completed:
            losses.append("已学完状态")
        if losses:
            versions[course_id] = version
            losses_by_course.append(
                {
                    "course_node_id": course_id,
                    "title": course_title_of(course) or course_id,
                    "losses": losses,
                }
            )
    return {
        "removed_courses": losses_by_course,
        "warnings": [
            f"《{item['title']}》：{'、'.join(item['losses'])}"
            for item in losses_by_course
        ],
        "fingerprint": stable_fingerprint(
            [
                user_uid,
                grade_year,
                path_version(previous),
                versions,
                [source_identity(course) for course in upcoming],
            ]
        ),
    }


def path_version(path: dict) -> str:
    # 课程完成进度独立继承；重新规划则总会写入新的 generated_at。
    return stable_fingerprint(
        [
            path.get("generated_at"),
            {
                year: [
                    (course_id_of(course), source_identity(course))
                    for course in get_grade_courses(path, year)
                ]
                for year in (path.get("grade_plans") or {})
            },
        ]
    )


def _validate_new_bindings(
    session: Session, courses: list[dict], previous: list[dict]
) -> None:
    """新绑定的教材小节必须可用且连续；一次报出所有有问题的课程。

    绑定没变的旧课不拦：它的学习内容仍可保留，来源问题在生成大纲时单独提示。
    """
    kept = {source_identity(course) for course in previous}
    issues = []
    for course in courses:
        issue = course_source_issue(course)
        source = course_source_of(course)
        if (
            not issue
            and source["source_mode"] != GENERAL
            and source_identity(course) not in kept
        ):
            try:
                validate_course_textbook_binding(
                    session,
                    source["source_textbook_id"],
                    source["source_outline_section_ids"],
                )
            except ValueError as exc:
                issue = f"：{exc}"
        if issue:
            issues.append(f"课程《{course_title_of(course)}》{issue.rstrip('。')}。")
    if issues:
        raise ValueError("\n".join(issues))


def assemble_learning_path(
    session: Session,
    user_uid: str,
    *,
    profile: dict,
    grade_year: str,
    learning_topic: str,
    plan: dict,
    intake_courses: list[dict],
) -> dict:
    """Expand the model's lightweight plan into the full v2 contract.

    Courses whose teaching source is unchanged keep their node id and progress.
    Raises ValueError (message is safe to show the model) when the plan is unusable.
    """
    from app.orchestration.agents.learning_path import (
        _build_learning_path_from_plan,
        _validate_learning_path_contract,
    )

    previous = get_year_learning_path(session, user_uid, grade_year) or {}
    _validate_new_bindings(
        session, intake_courses, get_grade_courses(previous, grade_year)
    )
    path = _build_learning_path_from_plan(
        profile,
        grade_year=grade_year,
        learning_topic=learning_topic,
        # The gateway submits course_specs only; node ids are never the model's.
        plan_data={k: v for k, v in plan.items() if k != "schema_version"},
        intake_courses=intake_courses,
        course_node_ids=assign_course_ids(
            grade_year, get_grade_courses(previous, grade_year), intake_courses
        ),
    )
    path = with_inherited_progress(
        path, grade_year, _completed_ids(previous, grade_year)
    )
    error = _validate_learning_path_contract(path)
    if error:
        raise ValueError(error)
    return {**path, "_base_path_version": path_version(previous)}


def save_year_path(
    session: Session,
    user_uid: str,
    grade_year: str,
    learning_topic: str,
    path: dict,
    impact_fingerprint: str | None = None,
) -> dict:
    """One transaction: write the year path and drop only the replaced courses."""
    try:
        lock_student(session, user_uid)
        # Progress may have moved while the plan was being generated.
        previous = get_year_learning_path(session, user_uid, grade_year) or {}
        upcoming = get_grade_courses(path, grade_year)
        removed_ids = removed_course_ids(previous, path, grade_year)
        removed = [
            course
            for course in get_grade_courses(previous, grade_year)
            if course_id_of(course) in removed_ids
        ]
        impact = _impact(session, user_uid, grade_year, previous, removed, upcoming)
        base = path.get("_base_path_version")
        stale_path = base is not None and base != path_version(previous)
        # 没有要删的内容、也没带指纹时直接保存；带了指纹就必须与现在一致。
        unconfirmed = impact_fingerprint != impact["fingerprint"] and bool(
            impact["warnings"] or impact_fingerprint
        )
        if stale_path or unconfirmed:
            raise PathImpactChanged(impact)
        path = {
            key: value for key, value in path.items() if key != "_base_path_version"
        }
        path = with_inherited_progress(
            path, grade_year, _completed_ids(previous, grade_year)
        )
        path["generated_at"] = datetime.now(timezone.utc).isoformat()
        upsert_year_learning_path(
            session, user_uid, grade_year, learning_topic, path, commit=False
        )
        session.commit()
        return path
    except Exception:
        session.rollback()
        raise
