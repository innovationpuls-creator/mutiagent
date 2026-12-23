"""按学生查询最近一份还没变成学习路径的课程草案。"""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import DateTime, cast
from sqlmodel import Session, select

from app.models import ConversationSession, UserYearLearningPath
from app.orchestration.source_mode import source_mode_of
from app.student_state_schemas import (
    UnfinishedDraftCourseRead,
    UnfinishedDraftRead,
)

INTAKE_KEY = "learning_path_intake"
_STATUSES = {"draft", "risk_pending", "confirmed"}


def _text(value: object) -> str:
    return value.strip() if isinstance(value, str) else ""


def _path_generated_at(session: Session, user_uid: str) -> dict[str, datetime]:
    """各年级正式路径的生成时间；早期路径没有记录这个时间，不参与比较。"""
    rows = session.exec(
        select(UserYearLearningPath).where(UserYearLearningPath.user_uid == user_uid)
    ).all()
    generated = {}
    for row in rows:
        raw = row.path_data.get("generated_at") if row.path_data else None
        if isinstance(raw, str):
            generated[row.grade_year] = datetime.fromisoformat(raw)
    return generated


def _draft_from(
    row: ConversationSession, updated_at: datetime
) -> UnfinishedDraftRead | None:
    intake = (row.session_state or {}).get(INTAKE_KEY)
    if not isinstance(intake, dict) or intake.get("status") not in _STATUSES:
        return None
    raw_courses = intake.get("courses")
    courses = [
        UnfinishedDraftCourseRead(
            title=_text(course.get("title")),
            purpose=_text(course.get("purpose")),
            source_mode=source_mode_of(course),
            source_textbook_title=_text(course.get("source_textbook_title")),
        )
        for course in (raw_courses if isinstance(raw_courses, list) else [])
        if isinstance(course, dict)
    ]
    if not courses:
        return None
    warnings = intake.get("risk_warnings")
    return UnfinishedDraftRead(
        session_id=row.session_id,
        status=intake["status"],
        grade_year=_text(intake.get("grade_year")),
        grade_name=_text(intake.get("grade_name")),
        learning_topic=_text(intake.get("learning_topic")),
        courses=courses,
        risk_warnings=[
            _text(item) for item in (warnings if isinstance(warnings, list) else [])
        ],
        updated_at=updated_at,
    )


def latest_unfinished_draft(
    session: Session, user_uid: str
) -> UnfinishedDraftRead | None:
    # 该列不带时区，按数据库会话时区写入；转成带时区的值才能与生成时间比较。
    updated_at_column = cast(
        ConversationSession.updated_at, DateTime(timezone=True)
    ).label("updated_at_tz")
    rows = session.exec(
        select(ConversationSession, updated_at_column)
        .where(
            ConversationSession.user_uid == user_uid,
            ConversationSession.session_state.has_key(INTAKE_KEY),
        )
        .order_by(ConversationSession.updated_at.desc())
    ).all()
    generated = _path_generated_at(session, user_uid)
    for row, updated_at in rows:
        draft = _draft_from(row, updated_at)
        if draft is None:
            continue
        path_time = generated.get(draft.grade_year)
        # 同一年级后来已经在别的会话里生成了路径，这份草案就过时了。
        if path_time is None or updated_at > path_time:
            return draft
    return None
