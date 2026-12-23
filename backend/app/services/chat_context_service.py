"""Chat context assembly and turn persistence for the TS orchestration gateway.

The gateway owns orchestration; Python stays the data core. These helpers back the
``/internal/chat/*`` and ``/internal/students/*`` endpoints.
"""

from __future__ import annotations

import logging
import re
from datetime import datetime, timezone
from typing import Any

from sqlmodel import Session, select

from app.orchestration.grade_contract import is_complete_profile_data
from app.services.conversation_session_service import (
    apply_session_state_patch,
    latest_learning_path_intake,
    load_session,
    lock_session,
)
from app.services.profile_service import (
    ProfileConflictError,
    ProfileFieldConflictError,
    save_profile_turn,
)
from app.services.student_lock import lock_student

logger = logging.getLogger(__name__)


class SessionNotFoundError(LookupError):
    """Session missing or owned by someone else (indistinguishable on purpose)."""


def _text_of(content: object) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts = [
            str(item.get("text", ""))
            for item in content
            if isinstance(item, dict) and item.get("type") == "text"
        ]
        return "\n".join(part for part in parts if part)
    return ""


# 只发图片的消息在后续对话里的文字说明；不留占位，模型会看不出学生说过话。
IMAGE_ONLY_TEXT = "（只发送了图片，没有文字）"


def _has_image(content: object) -> bool:
    return isinstance(content, list) and any(
        isinstance(item, dict) and item.get("type") == "image_url" for item in content
    )


def history_for_gateway(raw_messages: list[Any]) -> list[dict[str, str]]:
    """Plain role/content history; structured legacy entries are not chat turns."""
    chat_dicts = [
        m
        for m in raw_messages or []
        if not (isinstance(m, dict) and m.get("type") == "learning_path_intake")
    ]
    history: list[dict[str, str]] = []
    for message in chat_dicts:
        kind = message.get("type") if isinstance(message, dict) else None
        if kind == "human":
            role = "user"
        elif kind == "ai":
            role = "assistant"
        else:
            continue
        data = message.get("data")
        content = data.get("content") if isinstance(data, dict) else ""
        text = _text_of(content)
        if not text.strip() and _has_image(content):
            text = IMAGE_ONLY_TEXT
        if text.strip():
            history.append({"role": role, "content": text})
    return history


_LEAF_REGEN_PENDING_PATTERN = re.compile(
    r"\[LEAF_REGEN_PENDING\](?P<body>.*?)\[/LEAF_REGEN_PENDING\]", re.DOTALL
)
_PENDING_KEYS = {"course_node_id", "chapter_section_id"}


def _parse_key_value_block(body: str, allowed_keys: set[str]) -> dict[str, str]:
    result: dict[str, str] = {}
    key_pattern = "|".join(
        re.escape(key) for key in sorted(allowed_keys, key=len, reverse=True)
    )
    inline_pattern = re.compile(
        rf"(?P<key>{key_pattern})\s*:\s*(?P<value>.*?)(?=\s+(?:{key_pattern})\s*:|$)",
        re.DOTALL,
    )
    for match in inline_pattern.finditer(body.strip()):
        key = match.group("key").strip()
        value = match.group("value").strip()
        if key in allowed_keys and value:
            result[key] = value
    if result:
        return result
    for raw_line in body.splitlines():
        line = raw_line.strip()
        if not line or ":" not in line:
            continue
        key, value = line.split(":", 1)
        if key.strip() in allowed_keys:
            result[key.strip()] = value.strip()
    return result


def parse_leaf_regeneration_pending_marker(text: str) -> dict[str, str] | None:
    """Read the pre-migration `[LEAF_REGEN_PENDING]` marker out of an old AI reply."""
    match = _LEAF_REGEN_PENDING_PATTERN.search(text)
    if match is None:
        return None
    parsed = _parse_key_value_block(match.group("body"), _PENDING_KEYS)
    return parsed if _PENDING_KEYS.issubset(parsed) else None


def _latest_ai_text(raw_messages: list[Any]) -> str:
    chat_dicts = [
        m for m in raw_messages or [] if isinstance(m, dict) and m.get("type") == "ai"
    ]
    for message in reversed(chat_dicts):
        data = message.get("data")
        text = _text_of(data.get("content") if isinstance(data, dict) else "")
        if text.strip():
            return text.strip()
    return ""


def effective_session_state(session_state: dict | None, raw_messages: list) -> dict:
    """Explicit ``session_state`` first; legacy sessions are read through the old
    in-message conventions so both shapes restore without migration of old rows."""
    state: dict[str, Any] = dict(session_state or {})
    if "learning_path_intake" not in state:
        intake = latest_learning_path_intake(raw_messages or [])
        if intake:
            state["learning_path_intake"] = intake
    if "pending_leaf_regeneration" not in state:
        marker = parse_leaf_regeneration_pending_marker(_latest_ai_text(raw_messages))
        if marker is not None:
            state["pending_leaf_regeneration"] = marker
    return state


def unconsumed_quiz_weaknesses(
    session: Session, user_uid: str, course_id: str
) -> list[str]:
    """测验暴露、还没被后续内容消化的知识点名；与学生自述的薄弱点分开传。"""
    if not course_id:
        return []
    from app.models import ChapterWeakness

    rows = session.exec(
        select(ChapterWeakness)
        .where(
            ChapterWeakness.user_uid == user_uid,
            ChapterWeakness.course_node_id == course_id,
            ChapterWeakness.consumed.is_(False),
        )
        .order_by(ChapterWeakness.created_at.desc())
    ).all()
    return list(
        dict.fromkeys(
            row.knowledge_point_name for row in rows if row.knowledge_point_name
        )
    )


def _registered_account(session: Session, user_uid: str) -> dict[str, str]:
    """注册时填写的学校、专业、班级；只用来预填，由学生在对话里确认。"""
    from app.models import User

    user = session.get(User, user_uid)
    return {
        "school": user.school.strip() if user else "",
        "major": user.major.strip() if user else "",
        "class_name": user.class_name.strip() if user else "",
    }


def load_owned_session_row(session: Session, session_id: str, user_uid: str):
    row = load_session(session, session_id)
    if row is None or row.user_uid != user_uid:
        raise SessionNotFoundError(session_id)
    return row


def build_chat_context(
    session: Session, session_id: str, user_uid: str, turn_id: str | None = None
) -> dict:
    from app.services.course_knowledge_service import get_user_course_knowledge_outline
    from app.services.learning_path_service import (
        get_all_year_learning_paths,
        get_current_course_id_from_year_learning_paths,
        get_latest_grade_year,
    )
    from app.services.profile_service import get_user_profile

    row = load_owned_session_row(session, session_id, user_uid)
    raw_messages = list(row.messages or [])
    profile = get_user_profile(session, user_uid)
    year_paths = get_all_year_learning_paths(session, user_uid)
    latest_grade_year = get_latest_grade_year(session, user_uid)
    course_id = get_current_course_id_from_year_learning_paths(
        year_paths, latest_grade_year
    )
    course_knowledge = (
        get_user_course_knowledge_outline(session, user_uid, course_id)
        if course_id
        else None
    )
    state = effective_session_state(row.session_state, raw_messages)
    draft = state.pop("profile_draft", None)
    previous = _turn_reply(raw_messages, turn_id)
    return {
        **({"turn_reply": previous} if previous else {}),
        **({"profile_draft_version": draft["version"]} if draft else {}),
        "session_id": session_id,
        "user_uid": user_uid,
        "history": history_for_gateway(_other_turns(raw_messages, turn_id)),
        "session_state": state,
        "profile": profile,
        "profile_draft": draft["profile"] if draft else None,
        "account": _registered_account(session, user_uid),
        "quiz_weaknesses": unconsumed_quiz_weaknesses(session, user_uid, course_id),
        "has_complete_profile": is_complete_profile_data(profile),
        "year_learning_paths": year_paths or None,
        "latest_grade_year": latest_grade_year or None,
        "course_knowledge": course_knowledge,
    }


def _stored_message(kind: str, content: str | list) -> dict:
    """One chat message in the stored row shape (kept readable by older rows)."""
    data: dict[str, Any] = {
        "content": content,
        "additional_kwargs": {},
        "response_metadata": {},
        "type": kind,
        "name": None,
        "id": None,
    }
    if kind == "ai":
        data.update(tool_calls=[], invalid_tool_calls=[], usage_metadata=None)
    return {"type": kind, "data": data}


def _user_message(text: str, image_attachment: str | None) -> dict:
    if image_attachment:
        image = {"type": "image_url", "image_url": {"url": image_attachment}}
        parts = [{"type": "text", "text": text}, image] if text else [image]
        return _stored_message("human", parts)
    return _stored_message("human", text)


class TurnConflictError(ValueError):
    """A turn identifier was reused with different input."""


def _in_turn(message: object, turn_id: str | None) -> bool:
    return bool(
        turn_id and isinstance(message, dict) and message.get("turn_id") == turn_id
    )


def _other_turns(messages: list, turn_id: str | None) -> list:
    return [message for message in messages if not _in_turn(message, turn_id)]


def _turn_reply(messages: list, turn_id: str | None) -> dict | None:
    """这一轮已经成功的回复；失败的回复不算，重试时要重新处理。"""
    for message in messages:
        if (
            _in_turn(message, turn_id)
            and message.get("type") == "ai"
            and not message.get("turn_failed")
        ):
            return {"assistant_message": message["data"]["content"]}
    return None


def _human_position(messages: list, human: dict, turn_id: str) -> int | None:
    for index, message in enumerate(messages):
        if not _in_turn(message, turn_id) or message.get("type") != "human":
            continue
        if message["data"]["content"] != human["data"]["content"]:
            raise TurnConflictError("turn_id 已用于另一条消息。")
        return index
    return None


def _write_turn(
    session: Session,
    session_id: str,
    user_uid: str,
    human: dict,
    assistant: dict | None,
    patch: dict,
    profile_update: dict | None,
) -> dict:
    if profile_update is not None:
        lock_student(session, user_uid)
    row = lock_session(session, session_id)
    if row is None or row.user_uid != user_uid:
        raise SessionNotFoundError(session_id)
    messages = list(row.messages or [])
    turn_id = human.get("turn_id")
    index = _human_position(messages, human, turn_id) if turn_id else None
    previous = _turn_reply(messages, turn_id)
    if previous:
        session.commit()
        return {"persisted": "full", "replayed": True, **previous}
    if index is None:
        index = len(messages)
        messages.append(human)
    if assistant:
        if profile_update is not None:
            saved_text = save_profile_turn(session, row, profile_update, patch)
            if saved_text is not None:
                assistant["data"]["content"] = saved_text
        # 重试成功后，用新回复替换这一轮上次失败的回复。
        messages = [
            message
            for message in messages
            if not (_in_turn(message, turn_id) and message.get("type") == "ai")
        ]
        messages.insert(index + 1, assistant)
    if patch:
        apply_session_state_patch(row, patch)
    row.messages = messages
    row.updated_at = datetime.now(timezone.utc)
    session.add(row)
    session.commit()
    if assistant:
        return {"persisted": "full", "assistant_message": assistant["data"]["content"]}
    return {"persisted": "user_only"}


def _turn_messages(
    user_message: str,
    image_attachment: str | None,
    assistant_message: str | None,
    turn_id: str | None,
    turn_failed: bool,
) -> tuple[dict, dict | None]:
    human = _user_message(user_message, image_attachment)
    assistant = (
        _stored_message("ai", assistant_message)
        if assistant_message and assistant_message.strip()
        else None
    )
    if turn_id:
        human["turn_id"] = turn_id
        if assistant:
            assistant["turn_id"] = turn_id
            if turn_failed:
                assistant["turn_failed"] = True
    return human, assistant


def persist_turn(
    session: Session,
    session_id: str,
    user_uid: str,
    *,
    user_message: str,
    image_attachment: str | None,
    assistant_message: str | None,
    session_state_patch: dict | None,
    turn_id: str | None = None,
    profile_update: dict | None = None,
    turn_failed: bool = False,
) -> dict:
    """回复、会话状态和画像同一事务提交；失败时只保留学生的消息。"""
    human, assistant = _turn_messages(
        user_message, image_attachment, assistant_message, turn_id, turn_failed
    )
    patch = dict(session_state_patch or {})
    try:
        return _write_turn(
            session, session_id, user_uid, human, assistant, patch, profile_update
        )
    except (SessionNotFoundError, TurnConflictError):
        raise
    except ProfileConflictError as exc:
        session.rollback()
        # 草稿的基准已过期：清掉它，重试时从最新画像开始，不会一直冲突。
        stale = isinstance(exc, ProfileFieldConflictError)
        reset = (
            {"profile_draft": None, "pending_profile_followup": None} if stale else {}
        )
        result = _write_turn(session, session_id, user_uid, human, None, reset, None)
        return result if result.get("replayed") else {**result, "conflict": str(exc)}
    except Exception:
        session.rollback()
        if assistant is None:
            raise
        logger.exception(
            "conversation_turn_persistence_failed", extra={"session_id": session_id}
        )
        return _write_turn(session, session_id, user_uid, human, None, {}, None)


def _grade_name_from_path(year: str, path: dict) -> str:
    grade_plans = path.get("grade_plans")
    if isinstance(grade_plans, dict):
        grade_plan = grade_plans.get(year)
        if isinstance(grade_plan, dict):
            grade_name = grade_plan.get("grade_name")
            if isinstance(grade_name, str) and grade_name.strip():
                return grade_name.strip()
    grade_name = path.get("grade_name")
    if isinstance(grade_name, str) and grade_name.strip():
        return grade_name.strip()
    return year


def _course_nodes_from_path(year: str, path: dict) -> list[dict]:
    from app.services.learning_path_service import get_grade_courses

    grade_plans = path.get("grade_plans")
    if isinstance(grade_plans, dict):
        return get_grade_courses(path, year)

    courses = path.get("courses")
    if isinstance(courses, list):
        return [course for course in courses if isinstance(course, dict)]
    return []


def _course_title(course: dict) -> str:
    for key in ("course_or_chapter_theme", "course_name", "title"):
        value = course.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    course_id = course.get("course_node_id") or course.get("course_id")
    return str(course_id).strip() if course_id else "未命名课程"


def _format_learning_path_text(
    year_paths: dict[str, dict], latest_grade_year: str = ""
) -> str:
    from app.orchestration.grade_contract import YEAR_ORDER

    lines = ["你的学习路径里已经有这些课程："]
    ordered_years = [year for year in YEAR_ORDER if year in year_paths]
    ordered_years.extend(year for year in year_paths if year not in ordered_years)
    for year in ordered_years:
        path = year_paths.get(year)
        if not isinstance(path, dict):
            continue
        grade_name = _grade_name_from_path(year, path)
        courses = _course_nodes_from_path(year, path)
        lines.append(f"{grade_name}（{year}）：{len(courses)} 门课")
        for index, course in enumerate(courses, start=1):
            title = _course_title(course)
            goal = course.get("course_goal")
            suffix = (
                f"：{goal.strip()}" if isinstance(goal, str) and goal.strip() else ""
            )
            lines.append(f"{index}. {title}{suffix}")

    from app.services.learning_path_service import (
        get_current_course_id_from_year_learning_paths,
    )

    current_course_id = get_current_course_id_from_year_learning_paths(
        year_paths, latest_grade_year
    )
    if current_course_id:
        lines.append(f"当前学习节点：{current_course_id}")
    return "\n".join(lines)


def _chapter_prefix(section_id: str) -> str:
    numbers = {
        "1": "第一章",
        "2": "第二章",
        "3": "第三章",
        "4": "第四章",
        "5": "第五章",
        "6": "第六章",
        "7": "第七章",
        "8": "第八章",
        "9": "第九章",
        "10": "第十章",
        "11": "第十一章",
        "12": "第十二章",
    }
    return numbers.get(section_id, f"第{section_id}章")


def _section_display_title(section: dict) -> str:
    title = section.get("title")
    section_id = section.get("section_id")
    if not isinstance(title, str) or not title.strip():
        return ""
    if not isinstance(section_id, str) or "." in section_id:
        if isinstance(section_id, str) and section_id.strip():
            sid = section_id.strip()
            t = title.strip()
            if t.startswith(f"{sid} ") or t.startswith(f"{sid}　") or t == sid:
                return t
            return f"{sid} {t}"
        return title.strip()
    if title.startswith("第"):
        return title.strip()
    return f"{_chapter_prefix(section_id)}：{title.strip()}"


def _format_course_outline_text(course_knowledge: dict) -> str:  # noqa: C901
    course_name = str(course_knowledge.get("course_name", "")).strip()
    grade_year = str(course_knowledge.get("grade_year", "")).strip()
    lines = [f"课程大纲 · {grade_year}".strip(), course_name]

    def append_personalization(summary: object) -> None:
        if isinstance(summary, str) and summary.strip():
            lines.extend(["", "个性化安排", summary.strip()])

    def append_learning_sequence(learning_sequence: object) -> None:
        if isinstance(learning_sequence, list) and learning_sequence:
            lines.extend(["", "推荐学习步骤"])
            lines.extend(
                str(item).strip() for item in learning_sequence if str(item).strip()
            )

    def append_sections(sections: object) -> None:
        if not isinstance(sections, list) or not sections:
            return
        lines.extend(["", "章节展开"])
        for section in sections:
            if not isinstance(section, dict):
                continue
            display_title = _section_display_title(section)
            if not display_title:
                continue
            description = section.get("description")
            if isinstance(description, str) and description.strip():
                lines.append(f"{display_title}：{description.strip()}")
            else:
                lines.append(display_title)
            key_points = section.get("key_knowledge_points")
            if isinstance(key_points, list):
                joined_points = "、".join(
                    str(item).strip() for item in key_points if str(item).strip()
                )
                if joined_points:
                    lines.append(f"核心知识点：{joined_points}")

    def append_generated_resource(label: str, resources: object) -> None:
        if isinstance(resources, dict) and resources:
            lines.extend(["", label])
            lines.extend(sorted(str(section_id) for section_id in resources.keys()))

    append_personalization(course_knowledge.get("personalization_summary"))
    append_learning_sequence(course_knowledge.get("learning_sequence"))
    append_sections(course_knowledge.get("sections"))
    append_generated_resource(
        "已生成教学文档", course_knowledge.get("section_markdowns")
    )
    append_generated_resource(
        "已生成视频资源", course_knowledge.get("section_video_links")
    )
    append_generated_resource(
        "已生成动画资源", course_knowledge.get("section_html_animations")
    )
    return "\n".join(line for line in lines if line is not None)


def _format_course_next_step_text(course_knowledge: dict) -> str:
    course_name = str(course_knowledge.get("course_name", "")).strip() or "当前课程"
    sections = course_knowledge.get("sections")
    first_section_title = ""
    if isinstance(sections, list):
        for section in sections:
            if not isinstance(section, dict):
                continue
            parent_section_id = section.get("parent_section_id")
            depth = section.get("depth")
            if parent_section_id is not None and depth != 1:
                continue
            first_section_title = _section_display_title(section)
            if first_section_title:
                break

    target = f"的{first_section_title}" if first_section_title else ""
    return "\n".join(
        [
            f"下一步：进入《{course_name}》{target}。",
            "先生成第一章教学内容，再按小节完成练习与检查点。",
            "直接发送：开始学习这门课",
        ]
    )


def _course_titles(path: dict, grade_year: str) -> dict[str, str]:
    return {
        str(
            course.get("course_node_id") or course.get("course_id") or ""
        ): _course_title(course)
        for course in _course_nodes_from_path(grade_year, path)
    }


def build_learning_overview(session: Session, user_uid: str) -> dict:
    from app.services.course_knowledge_service import get_user_course_knowledge_outline
    from app.services.learning_path_service import (
        get_all_year_learning_paths,
        get_current_course_id_from_year_learning_paths,
        get_latest_grade_year,
        get_learning_path_progress_snapshots,
    )

    year_paths = get_all_year_learning_paths(session, user_uid)
    latest_grade_year = get_latest_grade_year(session, user_uid)
    course_id = get_current_course_id_from_year_learning_paths(
        year_paths, latest_grade_year
    )
    course_knowledge = (
        get_user_course_knowledge_outline(session, user_uid, course_id)
        if course_id
        else None
    )
    progress = []
    for snapshot in get_learning_path_progress_snapshots(year_paths):
        grade_year = str(snapshot.get("grade_year", ""))
        titles = _course_titles(year_paths.get(grade_year, {}), grade_year)
        progress.append(
            {
                **snapshot,
                "current_course_title": titles.get(
                    str(snapshot.get("current_course_id", "")), ""
                ),
                "next_course_title": titles.get(
                    str(snapshot.get("next_course_id", "")), ""
                ),
            }
        )
    return {
        "has_paths": bool(year_paths),
        "has_outline": bool(course_knowledge),
        "latest_grade_year": latest_grade_year or None,
        "current_course_id": course_id or None,
        "progress": progress,
        "path_text": _format_learning_path_text(year_paths, latest_grade_year or "")
        if year_paths
        else "",
        "outline_text": _format_course_outline_text(course_knowledge)
        if course_knowledge
        else "",
        "next_step_text": _format_course_next_step_text(course_knowledge)
        if course_knowledge
        else "",
    }
