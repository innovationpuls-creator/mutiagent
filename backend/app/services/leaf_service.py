from __future__ import annotations

from fastapi import HTTPException, status
from sqlmodel import Session

from app.models import ChapterProgress, ChapterQuiz, ChapterQuizAttempt, User
from app.schemas import (
    LeafChapterProgressRead,
    LeafCourseRead,
    LeafCourseReadResponse,
    LeafGenerationStatusRead,
    LeafSectionProgressRead,
)
from app.services.course_generation_status_service import get_course_generation_status
from app.services.course_knowledge_service import get_user_course_knowledge_outline
from app.services.cultivation_program_service import get_matched_program_for_student
from app.services.forest_progress_service import (
    attempt_weak_points,
    top_level_sections,
    weak_section_ids,
)
from app.services.forest_service import (
    _chapter_is_available,
    first_generatable_chapter_id,
)
from app.services.learning_path_service import (
    compare_grade_years,
    get_all_year_learning_paths,
    get_current_grade_year_from_path,
    get_current_learning_course,
    get_grade_courses,
)


def _clean_text(value: object) -> str:
    return value.strip() if isinstance(value, str) else ""


def _status_for_course(
    path_data: dict, rendered_grade_id: str, courses: list[dict], index: int
) -> str:
    current_grade_id = get_current_grade_year_from_path(path_data)
    grade_compare = compare_grade_years(rendered_grade_id, current_grade_id)
    if grade_compare < 0:
        return "completed"
    if grade_compare > 0:
        return "locked"

    current = get_current_learning_course(path_data)
    current_course_id = (
        _clean_text(current.get("course_node_id")) if isinstance(current, dict) else ""
    )
    current_index = next(
        (
            item_index
            for item_index, course in enumerate(courses)
            if course.get("course_node_id") == current_course_id
        ),
        -1,
    )
    if current_index < 0:
        return "locked"
    if index < current_index:
        return "completed"
    if index == current_index:
        progress_state = (
            _clean_text(current.get("progress_state"))
            if isinstance(current, dict)
            else ""
        )
        return "completed" if progress_state == "completed" else "current"
    return "locked"


def _find_course(
    year_paths: dict[str, dict], course_node_id: str
) -> tuple[dict, str, dict, int, str] | None:
    for grade_id, path_data in year_paths.items():
        if not isinstance(path_data, dict):
            continue
        courses = get_grade_courses(path_data, grade_id)
        for index, course in enumerate(courses):
            if not isinstance(course, dict):
                continue
            if course.get("course_node_id") != course_node_id:
                continue
            status_value = _status_for_course(path_data, grade_id, courses, index)
            return path_data, grade_id, course, index, status_value
    return None


def _grade_id_for_program_course(course: dict) -> str:
    time_arrangement = course.get("time_arrangement")
    semester_scope = (
        time_arrangement.get("semester_scope")
        if isinstance(time_arrangement, dict)
        else None
    )
    try:
        semester = int(semester_scope or "1")
    except (TypeError, ValueError):
        semester = 0
    if semester >= 7:
        return "year_4"
    if semester >= 5:
        return "year_3"
    if semester >= 3:
        return "year_2"
    return "year_1"


def _find_matched_program_course(
    session: Session, user_uid: str, course_node_id: str
) -> tuple[str, dict, str] | None:
    student = session.get(User, user_uid)
    if student is None:
        return None
    program = get_matched_program_for_student(session, student)
    if program is None:
        return None
    for course in program.courses:
        if not isinstance(course, dict):
            continue
        if course.get("course_node_id") != course_node_id:
            continue
        course_status = (
            "completed" if course.get("status") == "completed" else "current"
        )
        return _grade_id_for_program_course(course), course, course_status
    return None


_PROGRESS_PHASES = ("markdown", "video", "animation", "compose")
_PROGRESS_STATUSES = {"completed", "failed"}


def _section_progress(outline: object) -> dict[str, LeafSectionProgressRead]:
    """Expose the per-section phase checkpoints so a page can resume after a reload."""
    if not isinstance(outline, dict):
        return {}
    stored = outline.get("section_resource_checkpoints")
    if not isinstance(stored, dict):
        return {}
    progress: dict[str, LeafSectionProgressRead] = {}
    for section_id, phases in stored.items():
        if not isinstance(phases, dict):
            continue
        values = {}
        for phase in _PROGRESS_PHASES:
            checkpoint = phases.get(phase)
            status_value = (
                checkpoint.get("status") if isinstance(checkpoint, dict) else None
            )
            if status_value in _PROGRESS_STATUSES:
                values[phase] = status_value
        if values:
            progress[str(section_id)] = LeafSectionProgressRead(**values)
    return progress


def _chapter_progress_read(
    session: Session,
    user_uid: str,
    course_node_id: str,
    chapter: dict,
    chapters: list[dict],
    outline: dict | None,
) -> LeafChapterProgressRead:
    chapter_id = chapter["section_id"]
    progress = session.get(ChapterProgress, (user_uid, course_node_id, chapter_id))
    if progress is None:
        available = _chapter_is_available(
            session, user_uid, course_node_id, chapter_id, chapters
        )
        return LeafChapterProgressRead(
            chapter_id=chapter_id, state="available" if available else "locked"
        )
    attempt = (
        session.get(ChapterQuizAttempt, progress.latest_attempt_id)
        if progress.latest_attempt_id
        else None
    )
    weak_sections: list[str] = []
    if attempt is not None and not attempt.passed:
        quiz = session.get(ChapterQuiz, attempt.quiz_id)
        weak_sections = weak_section_ids(
            outline, chapter_id, attempt_weak_points(attempt, quiz)
        )
    return LeafChapterProgressRead(
        chapter_id=chapter_id,
        state=progress.state,
        best_score=progress.best_score,
        latest_attempt_id=progress.latest_attempt_id,
        latest_score=attempt.score if attempt is not None else None,
        latest_passed=attempt.passed if attempt is not None else None,
        weak_section_ids=weak_sections,
    )


def read_leaf_course(
    session: Session, user_uid: str, course_node_id: str
) -> LeafCourseReadResponse:
    year_paths = get_all_year_learning_paths(session, user_uid)
    found = _find_course(year_paths, course_node_id)
    if found is None:
        matched_course = _find_matched_program_course(session, user_uid, course_node_id)
        if matched_course is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="课程不存在"
            )
        grade_id, course, course_status = matched_course
    else:
        _path_data, grade_id, course, _index, course_status = found
    outline = get_user_course_knowledge_outline(session, user_uid, course_node_id)
    has_outline = isinstance(outline, dict)
    sections = (
        outline.get("sections", [])
        if isinstance(outline, dict) and isinstance(outline.get("sections"), list)
        else []
    )
    composed_value = (
        outline.get("section_composed_markdowns") if isinstance(outline, dict) else None
    )
    composed = dict(composed_value) if isinstance(composed_value, dict) else {}
    section_errors_value = (
        outline.get("section_resource_errors") if isinstance(outline, dict) else None
    )
    section_errors = (
        dict(section_errors_value) if isinstance(section_errors_value, dict) else {}
    )
    section_progress = _section_progress(outline)
    running = get_course_generation_status(user_uid, course_node_id)

    generation_status = (
        LeafGenerationStatusRead(
            course_node_id=running.course_node_id,
            chapter_section_id=running.chapter_section_id,
            status="running",
            message=running.message,
        )
        if running is not None
        else None
    )

    leaf_course = LeafCourseRead(
        course_node_id=course_node_id,
        grade_id=grade_id,
        course_or_chapter_theme=_clean_text(course.get("course_or_chapter_theme"))
        or course_node_id,
        course_goal=_clean_text(course.get("course_goal"))
        or "继续沿着学习路径稳步推进。",
        status=course_status,
        has_outline=has_outline,
    )

    if course_status == "locked":
        return LeafCourseReadResponse(
            access_state="locked",
            course=leaf_course,
            outline=None,
            sections=[],
            section_composed_markdowns={},
            section_resource_errors={},
            generation_status=generation_status,
            can_generate=False,
            first_generatable_chapter_id=None,
            locked_reason="这门课程还未解锁。",
        )

    first_chapter_id = (
        first_generatable_chapter_id(session, user_uid, course_node_id, outline)
        if course_status == "current"
        else None
    )

    chapters = top_level_sections(outline or {})
    return LeafCourseReadResponse(
        access_state="available",
        chapter_progress=[
            _chapter_progress_read(
                session, user_uid, course_node_id, chapter, chapters, outline
            )
            for chapter in chapters
        ],
        course=leaf_course,
        outline=outline,
        sections=sections,
        section_composed_markdowns=composed,
        section_resource_errors=section_errors,
        section_progress=section_progress,
        generation_status=generation_status,
        can_generate=course_status == "current",
        first_generatable_chapter_id=first_chapter_id,
        locked_reason=None,
    )
