"""一门课程名下的学生内容：统计将失去什么，以及整门删除。

风险提示和实际删除用的是同一份表清单，两者不会对不上。
"""

from __future__ import annotations

import hashlib
import json

from sqlmodel import Session, select

from app.models import (
    ChapterProgress,
    ChapterQuiz,
    ChapterQuizAttempt,
    ChapterWeakness,
    CourseResourceQuality,
    UserCourseKnowledgeOutline,
)

_COURSE_NODE_MODELS = (
    ChapterQuiz,
    ChapterProgress,
    ChapterWeakness,
    CourseResourceQuality,
)


def _course_rows(session: Session, model, user_uid: str, course_ids: set[str]) -> list:
    column = (
        model.course_id if model is UserCourseKnowledgeOutline else model.course_node_id
    )
    return list(
        session.exec(
            select(model).where(model.user_uid == user_uid, column.in_(course_ids))
        ).all()
    )


def _attempts(
    session: Session, user_uid: str, quizzes: list[ChapterQuiz]
) -> list[ChapterQuizAttempt]:
    if not quizzes:
        return []
    return list(
        session.exec(
            select(ChapterQuizAttempt).where(
                ChapterQuizAttempt.user_uid == user_uid,
                ChapterQuizAttempt.quiz_id.in_([quiz.quiz_id for quiz in quizzes]),
            )
        ).all()
    )


def delete_course_content(
    session: Session,
    user_uid: str,
    course_ids: set[str],
    *,
    include_outline: bool = True,
) -> None:
    """删除这些课程的大纲（含讲解）、测验、作答和进度；其他课程不动。"""
    if not course_ids:
        return
    quizzes = _course_rows(session, ChapterQuiz, user_uid, course_ids)
    for attempt in _attempts(session, user_uid, quizzes):
        session.delete(attempt)
    models = (
        (UserCourseKnowledgeOutline, *_COURSE_NODE_MODELS)
        if include_outline
        else _COURSE_NODE_MODELS
    )
    for model in models:
        for row in _course_rows(session, model, user_uid, course_ids):
            session.delete(row)


def _lecture_count(outline_data: object) -> int:
    if not isinstance(outline_data, dict):
        return 0
    sections: set[str] = set()
    for key in ("section_composed_markdowns", "section_markdowns"):
        stored = outline_data.get(key)
        if isinstance(stored, dict):
            sections.update(section_id for section_id, body in stored.items() if body)
    return len(sections)


def stable_fingerprint(value: object) -> str:
    payload = json.dumps(
        value, ensure_ascii=False, sort_keys=True, separators=(",", ":")
    )
    return hashlib.sha256(payload.encode()).hexdigest()


def course_content_snapshot(
    session: Session, user_uid: str, course_id: str, *, include_outline: bool = True
) -> tuple[list[str], str]:
    """将失去的内容，以及这些内容的版本；数量不变但内容改过，版本也会变。

    只算学生自己的成果。浏览章节时自动建的未通过进度、由系统算出的薄弱点和资源评分
    不单独提示，也不影响版本，否则打开一次页面就要重新确认。
    """
    ids = {course_id}
    outlines = _course_rows(session, UserCourseKnowledgeOutline, user_uid, ids)
    quizzes = _course_rows(session, ChapterQuiz, user_uid, ids)
    attempts = _attempts(session, user_uid, quizzes)
    passed = [
        row
        for row in _course_rows(session, ChapterProgress, user_uid, ids)
        if row.state == "passed"
    ]
    losses: list[str] = []
    if include_outline and outlines:
        losses.append("课程大纲")
    if lectures := sum(_lecture_count(row.outline_data) for row in outlines):
        losses.append(f"{lectures} 个小节的讲解")
    if quizzes:
        losses.append(f"{len(quizzes)} 份章节测验")
    if attempts:
        losses.append(f"{len(attempts)} 次作答记录")
    if passed:
        losses.append(f"{len(passed)} 章的通过记录")
    versions = [
        sorted(stable_fingerprint(row.model_dump(mode="json")) for row in rows)
        for rows in (outlines, quizzes, attempts, passed)
    ]
    return losses, stable_fingerprint(versions)
