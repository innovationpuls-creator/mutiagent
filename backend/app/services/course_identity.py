"""课程身份与逐门进度：重新规划学年时，判断哪些课没变、哪些课被替换。

身份只看教学来源：教材课按教材 id + 小节 id，通用课按归一化课名。模型每次都会
重写的课程目标、节奏等文字不算身份。这里只有纯函数，不碰数据库。
"""

from __future__ import annotations

import copy
import unicodedata
from uuid import uuid4

from app.orchestration.grade_contract import compare_grade_years
from app.orchestration.source_mode import GENERAL, course_source_of

COMPLETED = "completed"
CURRENT = "current"
LOCKED = "locked"


def course_id_of(course: dict) -> str:
    return str(course.get("course_node_id") or "").strip()


def course_title_of(course: dict) -> str:
    """课程节点用 course_or_chapter_theme，草案课程用 title。"""
    return str(
        course.get("course_or_chapter_theme") or course.get("title") or ""
    ).strip()


def _half_width(char: str) -> str:
    if unicodedata.decomposition(char).startswith(("<wide>", "<narrow>")):
        return unicodedata.normalize("NFKC", char)
    return char


def _normalized_title(course: dict) -> str:
    """统一大小写、全半角，去掉空白和括号引号；+、#、. 等能区分课程的符号保留。"""
    text = "".join(_half_width(char) for char in course_title_of(course))
    return "".join(
        char
        for char in unicodedata.normalize("NFC", text).casefold()
        if not char.isspace()
        and unicodedata.category(char) not in {"Ps", "Pe", "Pi", "Pf"}
        and char not in "\"'"
    )


def source_identity(course: dict) -> tuple[str, ...]:
    source = course_source_of(course)
    if source["source_mode"] == GENERAL:
        return (GENERAL, _normalized_title(course))
    textbook_id = source["source_textbook_id"]
    sections = sorted(set(source["source_outline_section_ids"]))
    if textbook_id and sections:
        return ("textbook", textbook_id, *sections)
    # 早期数据没有教材绑定：只能认同一个节点上的同名课。
    return ("unbound", course_id_of(course), _normalized_title(course))


def same_course_source(previous: dict, upcoming: dict) -> bool:
    old, new = source_identity(previous), source_identity(upcoming)
    if old == new:
        return True
    # 无完整绑定的旧节点，修复绑定时只认原 ID 上的同名教材课。
    return (
        old[0] == "unbound"
        and new[0] == "textbook"
        and bool(course_id_of(previous))
        and course_id_of(previous) == course_id_of(upcoming)
        and _can_restore_binding(previous, upcoming)
    )


def _can_restore_binding(previous: dict, upcoming: dict) -> bool:
    old, new = course_source_of(previous), course_source_of(upcoming)
    return (
        source_identity(previous)[0] == "unbound"
        and source_identity(upcoming)[0] == "textbook"
        and _normalized_title(previous) == _normalized_title(upcoming)
        and old["source_textbook_id"] in ("", new["source_textbook_id"])
        and set(old["source_outline_section_ids"]).issubset(
            new["source_outline_section_ids"]
        )
    )


def match_courses(previous: list[dict], upcoming: list[dict]) -> list[dict | None]:
    """为 upcoming 的每门课找到 previous 中身份相同的那一门，一对一；没有则为 None。"""
    remaining = list(previous)
    matched: list[dict | None] = [None] * len(upcoming)
    # 同一绑定出现多次时，课名也相同的先配对。
    for require_same_title in (True, False):
        for index, course in enumerate(upcoming):
            if matched[index] is not None:
                continue
            found = next(
                (
                    old
                    for old in remaining
                    if same_course_source(old, course)
                    and (
                        not require_same_title
                        or _normalized_title(old) == _normalized_title(course)
                    )
                ),
                None,
            )
            if found is not None:
                matched[index] = found
                remaining = [old for old in remaining if old is not found]
    # 草案还没有节点 ID，只有两侧都能唯一配对时才修复旧绑定。
    available = [
        course for course, old in zip(upcoming, matched, strict=True) if old is None
    ]
    for index, course in enumerate(upcoming):
        if matched[index] is not None:
            continue
        candidates = [old for old in remaining if _can_restore_binding(old, course)]
        if (
            len(candidates) == 1
            and sum(_can_restore_binding(candidates[0], item) for item in available)
            == 1
        ):
            matched[index] = candidates[0]
            remaining = [old for old in remaining if old is not candidates[0]]
    return matched


def new_course_id(grade_year: str) -> str:
    """不按位置编号，被替换课程的 id 永远不会被新课用上。"""
    return f"{grade_year}_course_{uuid4().hex[:12]}"


def assign_course_ids(
    grade_year: str, previous: list[dict], upcoming: list[dict]
) -> list[str]:
    return [
        (course_id_of(old) if old else "") or new_course_id(grade_year)
        for old in match_courses(previous, upcoming)
    ]


def replaced_courses(previous: list[dict], upcoming: list[dict]) -> list[dict]:
    kept = [old for old in match_courses(previous, upcoming) if old is not None]
    return [old for old in previous if not any(old is item for item in kept)]


def course_statuses(
    courses: list[dict], current: dict | None, grade_year: str
) -> list[str]:
    """每门课的 completed / current / locked，顺序与 courses 一致。

    当前课程之前的课都已完成；之后的课默认未解锁，除非节点上记着它早已完成
    （重新规划时插入了新课，学过的课排到了后面）。
    """
    current = current if isinstance(current, dict) else {}
    current_grade = str(current.get("grade_id") or "").strip()
    compare = compare_grade_years(grade_year, current_grade)
    if compare < 0:
        return [COMPLETED] * len(courses)
    current_id = course_id_of(current)
    current_index = next(
        (
            index
            for index, course in enumerate(courses)
            if compare == 0 and current_id and course_id_of(course) == current_id
        ),
        -1,
    )
    statuses = []
    for index, course in enumerate(courses):
        if index == current_index:
            done = str(current.get("progress_state") or "").strip() == COMPLETED
            statuses.append(COMPLETED if done else CURRENT)
        elif index < current_index or course.get("progress_state") == COMPLETED:
            statuses.append(COMPLETED)
        else:
            statuses.append(LOCKED)
    return statuses


def completed_course_ids(
    courses: list[dict], current: dict | None, grade_year: str
) -> set[str]:
    statuses = course_statuses(courses, current, grade_year)
    return {
        course_id_of(course)
        for course, status in zip(courses, statuses, strict=True)
        if status == COMPLETED
    }


def next_unfinished_index(courses: list[dict], after: int = -1) -> int:
    """after 之后第一门没有记为完成的课；没有则为 -1。"""
    return next(
        (
            index
            for index in range(after + 1, len(courses))
            if courses[index].get("progress_state") != COMPLETED
        ),
        -1,
    )


def _current_from(course: dict, *, completed: bool, resumed: bool) -> dict:
    title = course_title_of(course)
    if completed:
        focus, action = "当前阶段课程已全部完成", "当前年级课程已完成"
    elif resumed:
        focus, action = f"基于已完成进度，继续学习 {title}", "从这一门课继续"
    else:
        focus, action = f"正在学习 {title}", "开始第一章的学习"
    return {
        "grade_id": course.get("grade_id"),
        "course_node_id": course_id_of(course),
        "course_or_chapter_theme": title,
        "course_goal": course.get("course_goal"),
        "time_arrangement": course.get("time_arrangement"),
        "current_focus": focus,
        "progress_state": COMPLETED if completed else "in_progress",
        "next_action": action,
    }


def with_inherited_progress(
    path_data: dict, grade_year: str, completed_ids: set[str]
) -> dict:
    """把已学完的课标记到新路径上，当前课程取第一门没学完的课。"""
    path = copy.deepcopy(path_data)
    plan = (path.get("grade_plans") or {}).get(grade_year)
    nodes = plan.get("course_nodes") if isinstance(plan, dict) else None
    courses = [node for node in nodes or [] if isinstance(node, dict)]
    if not courses:
        return path
    current = path.get("current_learning_course")
    done = completed_ids | completed_course_ids(courses, current, grade_year)
    for course in courses:
        if course_id_of(course) in done:
            course["progress_state"] = COMPLETED
    target = next_unfinished_index(courses)
    all_done = target < 0
    course = courses[target]
    unchanged = (
        isinstance(current, dict)
        and course_id_of(current) == course_id_of(course)
        and (current.get("progress_state") == COMPLETED) == all_done
    )
    if not unchanged:
        current = _current_from(course, completed=all_done, resumed=bool(done))
    path["current_learning_course"] = current
    path["current_learning_courses"] = [current]
    return path
