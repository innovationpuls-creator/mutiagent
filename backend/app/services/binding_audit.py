"""Read-only audit: which saved courses cannot generate an outline any more.

A textbook course needs an explicit binding (no keyword guessing). Paths saved by
older versions may lack it; this finds them so the owners can be asked to
regenerate the path draft. A course planned without a textbook (source_mode
"general") is fine as long as it carries no leftover source fields. It never writes.
"""

from __future__ import annotations

from sqlmodel import Session, select

from app.models import Textbook, UserYearLearningPath
from app.orchestration.source_mode import (
    GENERAL,
    course_source_issue,
    course_source_of,
)
from app.services.learning_path_service import get_grade_courses


def _unusable_reason(course: dict, published: set[str]) -> str:
    source = course_source_of(course)
    if source["source_mode"] == GENERAL:
        leftover = course_source_issue(course)
        return "无教材课程残留了教材来源字段" if leftover else ""
    if not source["source_textbook_id"]:
        return "没有教材绑定"
    if not source["source_outline_section_ids"]:
        return "没有绑定教材小节"
    if source["source_textbook_id"] not in published:
        return "绑定的教材已不是已发布状态"
    return ""


def audit_course_bindings(session: Session) -> list[dict[str, str]]:
    """One row per unusable course: user, grade, course id/title and the reason."""
    published = {
        textbook_id
        for textbook_id in session.exec(
            select(Textbook.textbook_id).where(
                Textbook.student_availability_status == "published"
            )
        ).all()
    }
    problems: list[dict[str, str]] = []
    for row in session.exec(select(UserYearLearningPath)).all():
        for course in get_grade_courses(row.path_data or {}, row.grade_year):
            reason = _unusable_reason(course, published)
            if reason:
                problems.append(
                    {
                        "user_uid": row.user_uid,
                        "grade_year": row.grade_year,
                        "course_node_id": str(course.get("course_node_id") or ""),
                        "course": str(course.get("course_or_chapter_theme") or ""),
                        "reason": reason,
                    }
                )
    return problems
