"""成林章节进度的只读计算：章节顺序、下一步、失分知识点到小节的映射。

这里只放纯计算和只读查询，不写库；forest_service、forest_submission_service、
leaf_service 都从这里取同一套算法。
"""

from __future__ import annotations

import hashlib
import json

from sqlmodel import Session

from app.models import ChapterProgress, ChapterQuiz, ChapterQuizAttempt
from app.services.course_knowledge_service import get_user_course_knowledge_outline
from app.services.learning_path_service import (
    get_all_year_learning_paths,
    get_current_learning_course,
    get_grade_courses,
)


def quiz_version(questions: list) -> str:
    return hashlib.sha256(
        json.dumps(
            questions, sort_keys=True, ensure_ascii=False, separators=(",", ":")
        ).encode()
    ).hexdigest()


def attempt_is_for_current_questions(
    attempt: ChapterQuizAttempt, quiz: ChapterQuiz
) -> bool:
    """这份答卷答的是不是 quiz 现在的题目；换题会复用同一个 quiz_id。

    迁移 0005 之前的答卷没有题目版本：题目在那次作答之后没再更新过，才算同一份题。
    """
    if attempt.quiz_version:
        return attempt.quiz_version == quiz_version(quiz.questions)
    return quiz.updated_at <= attempt.created_at


def _clean_text(value: object) -> str:
    return value.strip() if isinstance(value, str) else ""


def _order_key(item: dict) -> int:
    order = item.get("order_index")
    return order if isinstance(order, int) else 0


def _outline_sections(outline: dict | None) -> list[dict]:
    sections = outline.get("sections") if isinstance(outline, dict) else None
    if not isinstance(sections, list):
        return []
    return [section for section in sections if isinstance(section, dict)]


def top_level_sections(outline: dict) -> list[dict]:
    top_level = [
        section
        for section in _outline_sections(outline)
        if section.get("parent_section_id") is None
    ]
    return sorted(top_level, key=_order_key)


def chapter_child_sections(outline: dict | None, chapter_id: str) -> list[dict]:
    """章下面的所有小节（任意层级），按大纲顺序。"""
    sections = _outline_sections(outline)
    parent_of = {
        _clean_text(s.get("section_id")): _clean_text(s.get("parent_section_id"))
        for s in sections
    }

    def under_chapter(section_id: str) -> bool:
        seen: set[str] = set()
        parent = parent_of.get(section_id, "")
        while parent and parent not in seen:
            if parent == chapter_id:
                return True
            seen.add(parent)
            parent = parent_of.get(parent, "")
        return False

    children = [s for s in sections if under_chapter(_clean_text(s.get("section_id")))]
    return sorted(children, key=_order_key)


def find_course(
    year_paths: dict[str, dict],
    course_node_id: str,
) -> tuple[str, dict, dict] | None:
    for grade_year, path_data in year_paths.items():
        for course in get_grade_courses(path_data, grade_year):
            if (
                isinstance(course, dict)
                and course.get("course_node_id") == course_node_id
            ):
                return grade_year, path_data, course
    return None


def chapter_ids_for_course(
    session: Session, user_uid: str, course_node_id: str
) -> tuple[str, list[str]]:
    outline = get_user_course_knowledge_outline(session, user_uid, course_node_id)
    if not isinstance(outline, dict):
        return "", []
    grade_year = _clean_text(outline.get("grade_year"))
    return grade_year, [
        chapter["section_id"]
        for chapter in top_level_sections(outline)
        if isinstance(chapter.get("section_id"), str)
    ]


def next_chapter_id(chapter_ids: list[str], chapter_id: str) -> str | None:
    index = chapter_ids.index(chapter_id) if chapter_id in chapter_ids else -1
    if index < 0 or index + 1 >= len(chapter_ids):
        return None
    return chapter_ids[index + 1]


def next_steps_for_progress(
    session: Session, progress: ChapterProgress
) -> tuple[str | None, str | None]:
    """章节已通过后的下一步：(下一章 id, 下一门课 id)。

    有下一章就只给下一章；本章是最后一章时，学习路径的当前课程若已推进到别的
    课程，就给那门课。提交结果和再次进入测验页都用这一个算法。
    """
    if progress.state != "passed":
        return None, None
    user_uid, course_node_id, chapter_id = (
        progress.user_uid,
        progress.course_node_id,
        progress.chapter_id,
    )
    _year, chapter_ids = chapter_ids_for_course(session, user_uid, course_node_id)
    next_chapter = next_chapter_id(chapter_ids, chapter_id)
    if next_chapter is not None:
        return next_chapter, None
    found = find_course(get_all_year_learning_paths(session, user_uid), course_node_id)
    current = get_current_learning_course(found[1]) if found else None
    if isinstance(current, dict) and current.get("course_node_id") != course_node_id:
        course_id = current.get("course_node_id")
        return None, course_id if isinstance(course_id, str) else None
    return None, None


def chapter_summary(outline: dict | None, chapter_id: str | None) -> dict | None:
    """{section_id, title, section_count}，章不存在时为 None。"""
    if not chapter_id or not isinstance(outline, dict):
        return None
    chapter = next(
        (c for c in top_level_sections(outline) if c.get("section_id") == chapter_id),
        None,
    )
    if chapter is None:
        return None
    return {
        "section_id": chapter_id,
        "title": _clean_text(chapter.get("title")) or chapter_id,
        "section_count": len(chapter_child_sections(outline, chapter_id)),
    }


def _knowledge_point_keys(point: object) -> list[str]:
    if isinstance(point, str):
        return [point.strip()] if point.strip() else []
    if not isinstance(point, dict):
        return []
    keys = [point.get(k) for k in ("knowledge_point_id", "id", "name", "title")]
    return [str(k).strip() for k in keys if k is not None and str(k).strip()]


def knowledge_point_section_map(
    outline: dict | None, chapter_id: str
) -> dict[str, dict]:
    """只返回能唯一定位到本章小节的知识点。"""
    candidates: dict[str, dict[str, dict]] = {}
    for section in chapter_child_sections(outline, chapter_id):
        section_id = _clean_text(section.get("section_id"))
        points = section.get("key_knowledge_points")
        if not section_id or not isinstance(points, list):
            continue
        for point in points:
            for key in _knowledge_point_keys(point):
                candidates.setdefault(key, {})[section_id] = section
    return {
        key: next(iter(sections.values()))
        for key, sections in candidates.items()
        if len(sections) == 1
    }


def weak_point_section_refs(
    outline: dict | None, chapter_id: str, weak_points: list[dict]
) -> list[dict]:
    """按题目来源定位小节，旧题按能唯一匹配的知识点定位。"""
    sections = {
        _clean_text(section.get("section_id")): section
        for section in chapter_child_sections(outline, chapter_id)
    }
    mapping = knowledge_point_section_map(outline, chapter_id)
    refs = []
    for point in weak_points:
        source = _clean_text(point.get("source_section_id"))
        section = (
            sections.get(source)
            if source
            else mapping.get(_clean_text(point.get("knowledge_point_id")))
        ) or {}
        refs.append(
            {
                "section_id": _clean_text(section.get("section_id")) or None,
                "section_title": _clean_text(section.get("title")) or None,
            }
        )
    return refs


def _weak_point_counts_by_source(
    questions: list, grading_result: dict
) -> dict[tuple[str, str], int]:
    results = grading_result.get("question_results", [])
    if not isinstance(results, list):
        return {}
    by_id = {q.get("question_id", ""): q for q in questions if isinstance(q, dict)}
    counts: dict[tuple[str, str], int] = {}
    for result in results:
        if not isinstance(result, dict):
            continue
        max_score = result.get("max_score", 0)
        if not (max_score > 0 and result.get("score", 0) < max_score):
            continue
        question = by_id.get(result.get("question_id", ""), {})
        source = _clean_text(question.get("source_section_id"))
        kp_ids = question.get("knowledge_point_ids", [])
        for kp_id in kp_ids if isinstance(kp_ids, list) else []:
            key = str(kp_id).strip()
            if key:
                pair = (key, source)
                counts[pair] = counts.get(pair, 0) + 1
    return counts


def _sum_weak_point_counts(
    counts_by_source: dict[tuple[str, str], int],
) -> dict[str, int]:
    counts: dict[str, int] = {}
    for (key, _), count in counts_by_source.items():
        counts[key] = counts.get(key, 0) + count
    return counts


def weak_point_counts(questions: list, grading_result: dict) -> dict[str, int]:
    """失分题涉及的知识点及失分题数，按题目顺序。"""
    return _sum_weak_point_counts(
        _weak_point_counts_by_source(questions, grading_result)
    )


def graded_weak_points(questions: list, grading_result: dict) -> list[dict]:
    """按来源小节列出薄弱点，严重度按本次作答的知识点失分题数计算。"""
    counts_by_source = _weak_point_counts_by_source(questions, grading_result)
    counts = _sum_weak_point_counts(counts_by_source)
    return [
        {
            "knowledge_point_id": key,
            "knowledge_point_name": "",
            "source_section_id": source,
            "severity": min(3, counts[key]),
        }
        for key, source in counts_by_source
    ]


def attempt_weak_points(
    attempt: ChapterQuizAttempt, quiz: ChapterQuiz | None
) -> list[dict]:
    """一次作答的失分知识点 [{knowledge_point_id, knowledge_point_name, severity}]。

    优先读提交时写下的恢复快照；没有快照时，只在题目版本与作答一致时按批改结果
    重算（名称留空，由调用方决定是否解析）；都拿不到返回空列表。
    """
    snapshot = attempt.recovery_snapshot
    stored = (
        snapshot.get("_weak_points", snapshot.get("weaknesses"))
        if isinstance(snapshot, dict)
        else None
    )
    if isinstance(stored, list):
        return [
            w
            for w in stored
            if isinstance(w, dict) and _clean_text(w.get("knowledge_point_id"))
        ]
    if not attempt.quiz_version or quiz is None or not isinstance(quiz.questions, list):
        return []
    if attempt.quiz_version != quiz_version(quiz.questions):
        return []
    return graded_weak_points(quiz.questions, attempt.grading_result or {})


def weak_section_ids(
    outline: dict | None, chapter_id: str, weak_points: list[dict]
) -> list[str]:
    return list(
        dict.fromkeys(
            ref["section_id"]
            for ref in weak_point_section_refs(outline, chapter_id, weak_points)
            if ref["section_id"]
        )
    )
