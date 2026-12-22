from __future__ import annotations

from collections.abc import Callable, Generator

from fastapi import APIRouter, Depends
from sqlmodel import Session, select

from app.core.security import create_get_current_user
from app.models import User, UserCourseKnowledgeOutline
from app.orchestration.grade_contract import YEAR_ORDER, grade_display_name
from app.orchestration.source_mode import source_mode_of
from app.schemas import (
    BranchCourseNodeRead,
    BranchOverviewReadResponse,
    BranchYearRead,
    CanopyOverviewResponse,
)
from app.services.course_identity import course_statuses
from app.services.learning_path_service import (
    get_all_year_learning_paths,
    get_canopy_overview,
    get_current_grade_year_from_path,
    get_current_learning_course,
    get_grade_courses,
    get_latest_year_learning_path_row,
)

SessionDependency = Callable[[], Generator[Session, None, None]]


def _grade_name(path_data: dict, grade_id: str) -> str:
    grade_plans = path_data.get("grade_plans")
    if isinstance(grade_plans, dict):
        grade_plan = grade_plans.get(grade_id)
        if isinstance(grade_plan, dict):
            grade_name = grade_plan.get("grade_name")
            if isinstance(grade_name, str) and grade_name.strip():
                return grade_name.strip()
    return grade_display_name(grade_id)


def _grade_courses(path_data: dict, grade_id: str) -> list[dict]:
    return get_grade_courses(path_data, grade_id)


def _current_course_id(
    path_data: dict, grade_id: str, courses: list[dict]
) -> str | None:
    if not courses:
        return None
    current_learning_course = get_current_learning_course(path_data)
    if not isinstance(current_learning_course, dict):
        return None
    current_grade_id = get_current_grade_year_from_path(path_data)
    if current_grade_id != grade_id:
        return None
    course_id = current_learning_course.get("course_node_id")
    if isinstance(course_id, str) and course_id.strip():
        return course_id.strip()
    return None


def _has_outline_payload(outline_data: object, course_id: str, grade_id: str) -> bool:
    if not isinstance(outline_data, dict):
        return False

    outline_course_id = outline_data.get("course_id")
    outline_course_name = outline_data.get("course_name")
    outline_grade_year = outline_data.get("grade_year")
    personalization_summary = outline_data.get("personalization_summary")
    sections = outline_data.get("sections")
    learning_sequence = outline_data.get("learning_sequence")
    total_estimated_hours = outline_data.get("total_estimated_hours")

    return (
        isinstance(outline_course_id, str)
        and outline_course_id.strip() == course_id
        and isinstance(outline_course_name, str)
        and bool(outline_course_name.strip())
        and isinstance(outline_grade_year, str)
        and outline_grade_year.strip() == grade_id
        and isinstance(personalization_summary, str)
        and isinstance(sections, list)
        and isinstance(learning_sequence, list)
        and isinstance(total_estimated_hours, str)
    )


def create_branch_router(session_dependency: SessionDependency) -> APIRouter:
    router = APIRouter(prefix="/api/branch", tags=["branch"])
    get_current_user = create_get_current_user(session_dependency)

    @router.get("/canopy", response_model=CanopyOverviewResponse)
    def read_canopy_overview(
        current_user: User = Depends(get_current_user),
        session: Session = Depends(session_dependency),
    ) -> CanopyOverviewResponse:
        return CanopyOverviewResponse(**get_canopy_overview(session, current_user.uid))

    @router.get("/overview", response_model=BranchOverviewReadResponse)
    def read_branch_overview(
        current_user: User = Depends(get_current_user),
        session: Session = Depends(session_dependency),
    ) -> BranchOverviewReadResponse:
        paths_by_year = get_all_year_learning_paths(session, current_user.uid)
        outline_rows = list(
            session.exec(
                select(UserCourseKnowledgeOutline).where(
                    UserCourseKnowledgeOutline.user_uid == current_user.uid
                )
            ).all()
        )

        outlines_by_course_id = {
            row.course_id: row
            for row in outline_rows
            if isinstance(row.course_id, str) and row.course_id.strip()
        }
        latest = get_latest_year_learning_path_row(session, current_user.uid)

        years: dict[str, BranchYearRead] = {}
        for grade_id in YEAR_ORDER:
            path_data = paths_by_year.get(grade_id, {})
            courses = _grade_courses(path_data, grade_id)
            if grade_id == "year_5" and not courses:
                # 只有五年制学生有大五；其他学生不显示这一年。
                continue
            current_course_id = _current_course_id(path_data, grade_id, courses)
            statuses = course_statuses(
                courses, get_current_learning_course(path_data), grade_id
            )

            branch_courses: list[BranchCourseNodeRead] = []
            has_outline_content = False
            for course, course_status in zip(courses, statuses, strict=True):
                course_id = course.get("course_node_id")
                if not isinstance(course_id, str) or not course_id.strip():
                    continue
                outline_row = outlines_by_course_id.get(course_id)
                outline_data = outline_row.outline_data if outline_row else None
                has_outline = _has_outline_payload(outline_data, course_id, grade_id)
                has_outline_content = has_outline_content or has_outline
                theme = course.get("course_or_chapter_theme")
                goal = course.get("course_goal")
                branch_courses.append(
                    BranchCourseNodeRead(
                        course_node_id=course_id,
                        course_or_chapter_theme=theme.strip()
                        if isinstance(theme, str) and theme.strip()
                        else course_id,
                        course_goal=goal.strip()
                        if isinstance(goal, str) and goal.strip()
                        else "继续沿着学习路径稳步推进。",
                        status=course_status,
                        has_outline=has_outline,
                        source_mode=source_mode_of(course),
                    )
                )

            has_courses = len(branch_courses) > 0
            years[grade_id] = BranchYearRead(
                grade_id=grade_id,
                grade_name=_grade_name(path_data, grade_id),
                has_courses=has_courses,
                has_outline_content=has_outline_content,
                is_clickable=has_courses,
                current_course_id=current_course_id,
                courses=branch_courses,
            )

        return BranchOverviewReadResponse(
            years=years,
            updated_at=latest.updated_at if latest else None,
        )

    return router
