"""Internal helpers for the TS gateway's intake / learning-path agents (M5).

The model-facing steps moved to the gateway; the deterministic parts that already
encode the `learning_path.v2.course_node` contract stay here and are exposed over
`/internal/*`, so the contract has a single implementation.
"""

from __future__ import annotations

from datetime import datetime, timezone

from sqlmodel import Session

from app.services.course_content_service import describe_course_content
from app.services.course_identity import (
    assign_course_ids,
    completed_course_ids,
    course_id_of,
    course_title_of,
    replaced_courses,
    with_inherited_progress,
)
from app.services.learning_path_service import (
    get_all_year_learning_paths,
    get_current_learning_course,
    get_grade_courses,
    get_learning_path_progress_snapshots,
    get_year_learning_path,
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


def path_change_impact(
    session: Session, user_uid: str, grade_year: str, intake_courses: list[dict]
) -> dict:
    """按草案保存这个年级的路径会删掉哪些已有内容；只看这一个年级。

    被替换但还没有任何内容的课不算风险。
    """
    previous = get_year_learning_path(session, user_uid, grade_year) or {}
    completed = _completed_ids(previous, grade_year)
    removed = []
    for course in replaced_courses(
        get_grade_courses(previous, grade_year), intake_courses
    ):
        course_id = course_id_of(course)
        losses = describe_course_content(session, user_uid, course_id)
        if course_id in completed:
            losses.append("已学完状态")
        if losses:
            removed.append(
                {
                    "course_node_id": course_id,
                    "title": course_title_of(course) or course_id,
                    "losses": losses,
                }
            )
    return {
        "removed_courses": removed,
        "warnings": [
            f"《{item['title']}》：{'、'.join(item['losses'])}" for item in removed
        ],
    }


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
    return path


def save_year_path(
    session: Session,
    user_uid: str,
    grade_year: str,
    learning_topic: str,
    path: dict,
) -> None:
    """One transaction: write the year path and drop only the replaced courses."""
    try:
        lock_student(session, user_uid)
        # Progress may have moved while the plan was being generated.
        previous = get_year_learning_path(session, user_uid, grade_year) or {}
        path = with_inherited_progress(
            path, grade_year, _completed_ids(previous, grade_year)
        )
        path["generated_at"] = datetime.now(timezone.utc).isoformat()
        upsert_year_learning_path(
            session, user_uid, grade_year, learning_topic, path, commit=False
        )
        session.commit()
    except Exception:
        session.rollback()
        raise
