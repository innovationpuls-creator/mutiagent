from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4

from fastapi import HTTPException, status
from sqlmodel import Session, select

from app.core.quiz_policy import PASSING_SCORE, is_passing_score
from app.models import ChapterProgress, ChapterQuiz, ChapterQuizAttempt, ChapterWeakness
from app.schemas import (
    ForestAttemptRead,
    ForestChapterProgressRead,
    ForestQuizQuestionRead,
    ForestQuizRead,
    ForestQuizSessionReadResponse,
)
from app.services.course_knowledge_service import get_user_course_knowledge_outline
from app.services.forest_progress_service import (
    attempt_weak_points,
    chapter_summary,
    next_steps_for_progress,
    quiz_version,
    weak_point_counts,
    weak_point_section_refs,
)
from app.services.forest_progress_service import (
    chapter_ids_for_course as _chapter_ids_for_course,
)
from app.services.forest_progress_service import find_course as _find_course
from app.services.forest_progress_service import next_chapter_id as _next_chapter_id
from app.services.forest_progress_service import (
    top_level_sections as _top_level_sections,
)
from app.services.learning_path_service import (
    advance_current_learning_course,
    get_all_year_learning_paths,
)
from app.services.student_lock import lock_student

__all__ = [
    "PASSING_SCORE",
    "_chapter_ids_for_course",
    "_find_course",
    "_next_chapter_id",
    "_top_level_sections",
    "quiz_version",
]


def _clean_text(value: object) -> str:
    return value.strip() if isinstance(value, str) else ""


def _read_quiz(
    session: Session,
    user_uid: str,
    course_node_id: str,
    chapter_id: str,
) -> ChapterQuiz | None:
    stmt = select(ChapterQuiz).where(
        ChapterQuiz.user_uid == user_uid,
        ChapterQuiz.course_node_id == course_node_id,
        ChapterQuiz.chapter_id == chapter_id,
    )
    return session.exec(stmt.execution_options(populate_existing=True)).first()


def _progress_to_read(progress: ChapterProgress) -> ForestChapterProgressRead:
    return ForestChapterProgressRead(
        course_node_id=progress.course_node_id,
        chapter_id=progress.chapter_id,
        state=progress.state,
        best_score=progress.best_score,
        latest_attempt_id=progress.latest_attempt_id,
        passed_at=progress.passed_at,
        updated_at=progress.updated_at,
    )


def _normalize_options(options_raw: object) -> list[dict[str, str]]:  # noqa: C901
    if not isinstance(options_raw, list):
        return []
    normalized_opts = []
    for idx, opt in enumerate(options_raw):
        if isinstance(opt, dict):
            option_id = _clean_text(opt.get("option_id"))
            text = _clean_text(opt.get("text"))
            if not option_id:
                option_id = chr(65 + idx)
            if not text:
                text = (
                    _clean_text(opt.get("option_text"))
                    or _clean_text(opt.get("label"))
                    or ""
                )
            normalized_opts.append({"option_id": option_id, "text": text})
        elif isinstance(opt, str):
            opt_str = opt.strip()
            option_id = ""
            text = opt_str
            if (
                len(opt_str) > 2
                and opt_str[0].isalpha()
                and opt_str[1] in (".", ":", "、", " ")
            ):
                option_id = opt_str[0].upper()
                text = opt_str[2:].strip()
            elif (
                len(opt_str) > 1
                and opt_str[0].isalpha()
                and opt_str[0].isupper()
                and idx < 26
            ):
                expected_letter = chr(65 + idx)
                if opt_str.startswith(expected_letter):
                    option_id = expected_letter
                    text = opt_str[len(expected_letter) :].strip()
                    if text.startswith((".", ":", "、", " ")):
                        text = text[1:].strip()

            if not option_id:
                option_id = chr(65 + idx)
            normalized_opts.append({"option_id": option_id, "text": text})
    return normalized_opts


def _quiz_to_read(quiz: ChapterQuiz) -> ForestQuizRead:
    questions = []
    for question in quiz.questions:
        if isinstance(question, dict):
            question_type = question.get("type") or "single_choice"
            questions.append(
                ForestQuizQuestionRead(
                    question_id=question.get("question_id") or "",
                    type=question_type,
                    prompt=question.get("prompt") or "",
                    options=_normalize_options(question.get("options")),
                    starter_code=(question.get("starter_code") or "")
                    if question_type == "code"
                    else "",
                    image_prompt=question.get("image_prompt") or "",
                    points=question.get("points") or 0,
                )
            )
    return ForestQuizRead(
        quiz_id=quiz.quiz_id,
        quiz_version=quiz_version(quiz.questions),
        course_node_id=quiz.course_node_id,
        chapter_id=quiz.chapter_id,
        status=quiz.status,
        questions=questions,
        generation_error=quiz.generation_error,
        created_at=quiz.created_at,
        updated_at=quiz.updated_at,
    )


def _attempt_to_read(attempt: ChapterQuizAttempt | None) -> ForestAttemptRead | None:
    if attempt is None:
        return None
    return ForestAttemptRead(
        attempt_id=attempt.attempt_id,
        quiz_version=attempt.quiz_version,
        quiz_id=attempt.quiz_id,
        score=attempt.score,
        passed=attempt.passed,
        answers=attempt.answers,
        grading_result=attempt.grading_result,
        created_at=attempt.created_at,
    )


def _ensure_progress(
    session: Session,
    user_uid: str,
    course_node_id: str,
    chapter_id: str,
    initial_state: str,
) -> ChapterProgress:
    progress = session.get(
        ChapterProgress, (user_uid, course_node_id, chapter_id), populate_existing=True
    )
    if progress is None:
        progress = ChapterProgress(
            user_uid=user_uid,
            course_node_id=course_node_id,
            chapter_id=chapter_id,
            state=initial_state,
        )
        session.add(progress)
        session.flush()
    return progress


def _chapter_is_available(
    session: Session,
    user_uid: str,
    course_node_id: str,
    chapter_id: str,
    chapters: list[dict],
) -> bool:
    if chapters and chapters[0].get("section_id") == chapter_id:
        return True

    index = next(
        (
            idx
            for idx, chapter in enumerate(chapters)
            if chapter.get("section_id") == chapter_id
        ),
        -1,
    )
    if index <= 0:
        return False

    previous_id = chapters[index - 1].get("section_id")
    if not isinstance(previous_id, str):
        return False

    previous_progress = session.get(
        ChapterProgress, (user_uid, course_node_id, previous_id)
    )
    return previous_progress is not None and previous_progress.state == "passed"


def first_generatable_chapter_id(
    session: Session,
    user_uid: str,
    course_node_id: str,
    outline: dict | None,
) -> str | None:
    if not isinstance(outline, dict):
        return "1"
    chapters = _top_level_sections(outline)
    if not chapters:
        return "1"
    progress_by_chapter = {
        row.chapter_id: row.state
        for row in session.exec(
            select(ChapterProgress.chapter_id, ChapterProgress.state).where(
                ChapterProgress.user_uid == user_uid,
                ChapterProgress.course_node_id == course_node_id,
            )
        ).all()
    }
    for index, chapter in enumerate(chapters):
        chapter_id = chapter.get("section_id")
        if not isinstance(chapter_id, str):
            continue
        if progress_by_chapter.get(chapter_id) == "passed":
            continue
        if index == 0:
            return chapter_id
        previous_id = chapters[index - 1].get("section_id")
        if not isinstance(previous_id, str):
            return None
        if progress_by_chapter.get(previous_id) == "passed":
            return chapter_id
        return None
    return None


def chapter_generation_is_available(
    session: Session,
    user_uid: str,
    course_node_id: str,
    chapter_id: str,
    outline: dict | None,
) -> bool:
    return (
        first_generatable_chapter_id(session, user_uid, course_node_id, outline)
        == chapter_id
    )


def _course_to_read_dict(course_node_id: str, grade_year: str, course: dict) -> dict:
    title = _clean_text(course.get("course_or_chapter_theme")) or course_node_id
    goal = _clean_text(course.get("course_goal")) or "继续沿着学习路径稳步推进。"
    return {
        "course_node_id": course_node_id,
        "grade_id": grade_year,
        "course_or_chapter_theme": title,
        "course_goal": goal,
        "status": "current",
        "has_outline": True,
    }


def _chapter_context(outline: dict, chapter_id: str) -> dict | None:
    chapter = next(
        (
            item
            for item in _top_level_sections(outline)
            if item.get("section_id") == chapter_id
        ),
        None,
    )
    if chapter is None:
        return None
    for key in ("section_composed_markdowns", "section_markdowns"):
        markdowns = outline.get(key)
        markdown = markdowns.get(chapter_id) if isinstance(markdowns, dict) else None
        if isinstance(markdown, dict) and markdown:
            return {**chapter, "composed_markdown": markdown}
    return chapter


def read_forest_quiz_session(
    session: Session,
    user_uid: str,
    course_node_id: str,
    chapter_id: str,
) -> ForestQuizSessionReadResponse:
    from app.services.leaf_service import read_leaf_course

    lock_student(session, user_uid)
    leaf = read_leaf_course(session, user_uid, course_node_id)
    if leaf.access_state == "locked":
        raise HTTPException(status_code=403, detail="课程尚未解锁")
    grade_year = leaf.course.grade_id
    course = leaf.course.model_dump()
    outline = get_user_course_knowledge_outline(session, user_uid, course_node_id)
    if not isinstance(outline, dict):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="课程大纲不存在"
        )

    chapters = _top_level_sections(outline)
    chapter = _chapter_context(outline, chapter_id)
    if chapter is None:
        raise HTTPException(status_code=404, detail="章节不存在")

    available = _chapter_is_available(
        session, user_uid, course_node_id, chapter_id, chapters
    )
    progress = _ensure_progress(
        session,
        user_uid,
        course_node_id,
        chapter_id,
        "available" if available else "locked",
    )
    if progress.state == "locked" and available:
        progress.state = "available"
        progress.updated_at = datetime.now(timezone.utc)
        session.add(progress)

    quiz = _read_quiz(session, user_uid, course_node_id, chapter_id)
    latest_attempt = (
        session.exec(
            select(ChapterQuizAttempt).where(
                ChapterQuizAttempt.attempt_id == progress.latest_attempt_id,
                ChapterQuizAttempt.user_uid == user_uid,
                ChapterQuizAttempt.quiz_id == quiz.quiz_id,
            )
        ).first()
        if quiz is not None and progress.latest_attempt_id
        else None
    )

    next_chapter_id, next_course_id = next_steps_for_progress(session, progress)
    weaknesses = (
        weakness_reads(
            session,
            user_uid,
            course_node_id,
            chapter_id,
            attempt_weak_points(latest_attempt, quiz),
            outline=outline,
        )
        if latest_attempt is not None
        else []
    )
    response = ForestQuizSessionReadResponse(
        course=_course_to_read_dict(course_node_id, grade_year, course),
        chapter=chapter,
        quiz=_quiz_to_read(quiz) if quiz is not None else None,
        latest_attempt=_attempt_to_read(latest_attempt),
        progress=_progress_to_read(progress),
        passing_score=PASSING_SCORE,
        next_unlocked_chapter_id=next_chapter_id,
        next_course_id=next_course_id,
        next_chapter=chapter_summary(outline, next_chapter_id),
        weaknesses=weaknesses,
    )
    session.commit()
    return response


def generate_or_read_quiz(
    session: Session,
    user_uid: str,
    course_node_id: str,
    chapter_id: str,
    questions: list[dict],
    *,
    regenerate: bool,
    expected_chapter: dict | None = None,
) -> ForestQuizRead:
    quiz_session = read_forest_quiz_session(
        session, user_uid, course_node_id, chapter_id
    )
    if quiz_session.progress.state == "locked":
        raise HTTPException(status_code=403, detail="章节尚未解锁")
    lock_student(session, user_uid)
    from app.services.leaf_service import read_leaf_course

    leaf = read_leaf_course(session, user_uid, course_node_id)
    current_chapter = _chapter_context(leaf.outline or {}, chapter_id)
    if (
        leaf.access_state == "locked"
        or current_chapter is None
        or (expected_chapter is not None and current_chapter != expected_chapter)
    ):
        raise HTTPException(
            status_code=409, detail="课程或章节内容已更新，请重新生成测验"
        )
    if not _chapter_is_available(
        session,
        user_uid,
        course_node_id,
        chapter_id,
        _top_level_sections(leaf.outline or {}),
    ):
        raise HTTPException(status_code=403, detail="章节尚未解锁")
    existing = _read_quiz(session, user_uid, course_node_id, chapter_id)
    if existing is not None and existing.status == "ready" and not regenerate:
        return _quiz_to_read(existing)

    _require_quiz_code_evidence(questions, leaf.outline or {}, current_chapter)
    return _save_quiz(
        session, user_uid, course_node_id, chapter_id, questions, existing
    )


def _require_quiz_code_evidence(
    questions: list[dict], outline: dict, chapter: dict
) -> None:
    from app.orchestration.agents.quiz import validate_quiz_code_evidence
    from app.services.forest_ai_service import quiz_code_evidence

    if not any(question.get("type") == "code" for question in questions):
        return
    try:
        validate_quiz_code_evidence(
            questions, set(quiz_code_evidence(outline, chapter))
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=409, detail="章节的编程内容依据已变更，请重新生成测验"
        ) from exc


def _save_quiz(
    session: Session,
    user_uid: str,
    course_node_id: str,
    chapter_id: str,
    questions: list[dict],
    existing: ChapterQuiz | None,
) -> ForestQuizRead:
    now = datetime.now(timezone.utc)
    if existing is None:
        quiz = ChapterQuiz(
            quiz_id=make_id("quiz"),
            user_uid=user_uid,
            course_node_id=course_node_id,
            chapter_id=chapter_id,
            status="ready",
            questions=questions,
            created_at=now,
            updated_at=now,
        )
    else:
        quiz = existing
        quiz.status = "ready"
        quiz.questions = questions
        quiz.generation_error = ""
        quiz.updated_at = now

    session.add(quiz)
    session.commit()
    session.refresh(quiz)
    return _quiz_to_read(quiz)


def _resolve_knowledge_point_name(  # noqa: C901
    session: Session,
    user_uid: str,
    course_node_id: str,
    kp_id: str,
    *,
    outline: dict | None = None,
    year_paths: dict[str, dict] | None = None,
    preloaded: bool = False,
) -> str:
    """从课程大纲或学习路径中解析知识点名称，如果找不到则返回 kp_id 本身。"""
    if not kp_id:
        return ""

    def _safe_str(val: object) -> str:
        return str(val) if val is not None else ""

    # 1. 尝试从课程大纲 sections.key_knowledge_points 查找
    try:
        if outline is None and not preloaded:
            outline = get_user_course_knowledge_outline(
                session, user_uid, course_node_id
            )
        if isinstance(outline, dict):
            sections = outline.get("sections")
            if isinstance(sections, list):
                for section in sections:
                    if isinstance(section, dict):
                        key_kps = section.get("key_knowledge_points")
                        if isinstance(key_kps, list):
                            for kp in key_kps:
                                if isinstance(kp, str) and kp.strip() == kp_id:
                                    return kp.strip()
                                elif isinstance(kp, dict):
                                    if (
                                        _safe_str(kp.get("knowledge_point_id")).strip()
                                        == kp_id
                                        or _safe_str(kp.get("id")).strip() == kp_id
                                    ):
                                        return _safe_str(
                                            kp.get("name") or kp.get("title") or kp_id
                                        ).strip()
    except Exception:
        pass

    # 2. 尝试从学习路径 core_knowledge_points 查找
    try:
        if year_paths is None and not preloaded:
            year_paths = get_all_year_learning_paths(session, user_uid)
        found = _find_course(year_paths, course_node_id)
        if found is not None:
            _, _, course = found
            if isinstance(course, dict):
                core_kps = course.get("core_knowledge_points")
                if isinstance(core_kps, list):
                    for kp in core_kps:
                        if isinstance(kp, dict):
                            if (
                                _safe_str(kp.get("knowledge_point_id")).strip() == kp_id
                                or _safe_str(kp.get("id")).strip() == kp_id
                            ):
                                return _safe_str(
                                    kp.get("name") or kp.get("title") or kp_id
                                ).strip()
                        elif isinstance(kp, str) and kp.strip() == kp_id:
                            return kp.strip()
    except Exception:
        pass

    return kp_id


def _analyze_weakness(
    session: Session,
    *,
    user_uid: str,
    course_node_id: str,
    chapter_id: str,
    questions: list[dict],
    grading_result: dict,
) -> list[ChapterWeakness]:
    weak_points = weak_point_counts(questions, grading_result)
    if not weak_points:
        return []

    # Pre-fetch outline and year_paths once to prevent N+1 DB select query overhead
    outline = get_user_course_knowledge_outline(session, user_uid, course_node_id)
    year_paths = get_all_year_learning_paths(session, user_uid)

    weaknesses = []
    for kp_id, count in weak_points.items():
        severity = min(3, count)
        kp_name = _resolve_knowledge_point_name(
            session,
            user_uid,
            course_node_id,
            kp_id,
            outline=outline,
            year_paths=year_paths,
            preloaded=True,
        )
        weakness = ChapterWeakness(
            weakness_id=make_id("weakness"),
            user_uid=user_uid,
            course_node_id=course_node_id,
            chapter_id=chapter_id,
            knowledge_point_id=kp_id,
            knowledge_point_name=kp_name,
            severity=severity,
        )
        session.add(weakness)
        weaknesses.append(weakness)

    return weaknesses


def weakness_reads(
    session: Session,
    user_uid: str,
    course_node_id: str,
    chapter_id: str,
    weak_points: list[dict],
    *,
    outline: dict | None,
) -> list[dict]:
    """失分知识点补上名称和所在小节 section_id / section_title（找不到为 None）。"""
    if not weak_points:
        return []
    refs = weak_point_section_refs(outline, chapter_id, weak_points)
    year_paths: dict[str, dict] | None = None
    reads = []
    for point, ref in zip(weak_points, refs, strict=True):
        kp_id = _clean_text(point.get("knowledge_point_id"))
        name = _clean_text(point.get("knowledge_point_name"))
        if not name:
            if year_paths is None:
                year_paths = get_all_year_learning_paths(session, user_uid)
            name = _resolve_knowledge_point_name(
                session,
                user_uid,
                course_node_id,
                kp_id,
                outline=outline,
                year_paths=year_paths,
                preloaded=True,
            )
        severity = point.get("severity")
        reads.append(
            {
                "knowledge_point_id": kp_id,
                "knowledge_point_name": name,
                "severity": severity if isinstance(severity, int) else 1,
                **ref,
            }
        )
    return reads


def submit_quiz_attempt(
    session: Session,
    user_uid: str,
    quiz_id: str,
    answers: dict,
    grading_result: dict,
    *,
    questions_snapshot: list[dict] | None = None,
    attempt_id: str | None = None,
    version: str | None = None,
    commit: bool = True,
) -> tuple[ForestAttemptRead, list[ChapterWeakness]]:
    lock_student(session, user_uid)
    quiz = session.get(ChapterQuiz, quiz_id)
    if quiz is None or quiz.user_uid != user_uid:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="测验不存在")

    score = int(grading_result.get("score", 0))
    passed = is_passing_score(score)
    attempt = ChapterQuizAttempt(
        attempt_id=attempt_id or make_id("attempt"),
        quiz_version=version,
        quiz_id=quiz.quiz_id,
        user_uid=user_uid,
        answers=answers,
        score=score,
        passed=passed,
        grading_result=grading_result,
    )
    session.add(attempt)

    weaknesses = _analyze_weakness(
        session,
        user_uid=user_uid,
        course_node_id=quiz.course_node_id,
        chapter_id=quiz.chapter_id,
        questions=questions_snapshot
        if questions_snapshot is not None
        else (quiz.questions if isinstance(quiz.questions, list) else []),
        grading_result=grading_result,
    )

    now = datetime.now(timezone.utc)
    current_progress = _ensure_progress(
        session, user_uid, quiz.course_node_id, quiz.chapter_id, "available"
    )
    current_progress.best_score = max(current_progress.best_score, score)
    current_progress.latest_attempt_id = attempt.attempt_id
    current_progress.updated_at = now

    first_pass = passed and current_progress.state != "passed"
    if passed:
        current_progress.state = "passed"
        current_progress.passed_at = current_progress.passed_at or now
        grade_year, chapter_ids = _chapter_ids_for_course(
            session, user_uid, quiz.course_node_id
        )
        next_chapter_id = _next_chapter_id(chapter_ids, quiz.chapter_id)
        if next_chapter_id:
            next_progress = _ensure_progress(
                session, user_uid, quiz.course_node_id, next_chapter_id, "available"
            )
            if next_progress.state != "passed":
                next_progress.state = "available"
            next_progress.updated_at = now
            session.add(next_progress)
        elif grade_year and first_pass:
            advance_current_learning_course(
                session,
                user_uid,
                grade_year,
                score,
                expected_course_id=quiz.course_node_id,
                commit=False,
            )

    session.add(current_progress)
    session.flush()
    if commit:
        session.commit()
        session.refresh(attempt)
    return _attempt_to_read(attempt), weaknesses  # type: ignore[return-value]


def make_id(prefix: str) -> str:
    return f"{prefix}_{uuid4().hex}"
