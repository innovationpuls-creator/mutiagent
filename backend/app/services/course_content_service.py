"""一门课程名下的学生内容：统计将失去什么，以及整门删除。

风险提示和实际删除用的是同一份表清单，两者不会对不上。
"""

from __future__ import annotations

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
    session: Session, user_uid: str, course_ids: set[str]
) -> None:
    """删除这些课程的大纲（含讲解）、测验、作答和进度；其他课程不动。"""
    if not course_ids:
        return
    quizzes = _course_rows(session, ChapterQuiz, user_uid, course_ids)
    for attempt in _attempts(session, user_uid, quizzes):
        session.delete(attempt)
    for model in (UserCourseKnowledgeOutline, *_COURSE_NODE_MODELS):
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


def describe_course_content(
    session: Session, user_uid: str, course_id: str
) -> list[str]:
    """这门课现有的学生内容，逐项写成“3 个小节的讲解”这样的短语；没有内容为空。"""
    ids = {course_id}
    losses: list[str] = []
    for outline in _course_rows(session, UserCourseKnowledgeOutline, user_uid, ids):
        losses.append("课程大纲")
        if lectures := _lecture_count(outline.outline_data):
            losses.append(f"{lectures} 个小节的讲解")
    quizzes = _course_rows(session, ChapterQuiz, user_uid, ids)
    if quizzes:
        losses.append(f"{len(quizzes)} 份章节测验")
    if attempts := _attempts(session, user_uid, quizzes):
        losses.append(f"{len(attempts)} 次作答记录")
    progress = _course_rows(session, ChapterProgress, user_uid, ids)
    if passed := sum(row.state == "passed" for row in progress):
        losses.append(f"{passed} 章的通过记录")
    return losses
