"""Internal helpers for the TS gateway's section resource pipeline (M7).

The model writes the Markdown document and the HTML animation, and the video agent
searches for videos. Gating, the chapter lock, prompts built from the textbook
evidence pack, every quality check, video verification, the deterministic animation
fallback, the placeholder composition and the per-section atomic persistence stay
here and are exposed through narrow internal endpoints.
"""

from __future__ import annotations

import copy
import logging
from datetime import datetime, timezone

from sqlmodel import Session, select

from app.models import ChapterWeakness, UserProfile
from app.orchestration.agents.course_resources import animation as animation_mod
from app.orchestration.agents.course_resources import bilibili as bilibili_mod
from app.orchestration.agents.course_resources import common as common_mod
from app.orchestration.agents.course_resources import compose as compose_mod
from app.orchestration.agents.course_resources import main as resource_main
from app.orchestration.agents.course_resources import markdown as markdown_mod
from app.orchestration.agents.course_resources import video as video_mod
from app.orchestration.agents.course_resources.markdown_prompts import (
    markdown_system_prompt,
)
from app.orchestration.agents.prompts import SECTION_HTML_ANIMATION_AGENT_SYSTEM_PROMPT
from app.orchestration.contracts import quality_passed
from app.orchestration.recovery import (
    finish_section_regeneration,
    regenerating_section_ids,
    section_regeneration,
    start_section_regeneration,
    update_section_phase_checkpoint,
)
from app.orchestration.source_mode import section_source_issue
from app.services.course_generation_status_service import (
    finish_course_generation,
    renew_course_generation,
    start_course_generation,
)
from app.services.course_knowledge_service import (
    get_user_course_knowledge_outline,
    upsert_user_course_knowledge_outline,
)
from app.services.forest_service import (
    chapter_generation_is_available,
    first_generatable_chapter_id,
)
from app.services.knowledge_base_service import require_student_visible_textbooks
from app.services.leaf_service import is_current_leaf_course
from app.services.learning_path_service import (
    get_all_year_learning_paths,
    get_latest_grade_year,
)
from app.services.student_lock import lock_student

logger = logging.getLogger(__name__)

PHASES = ("markdown", "video", "animation", "compose")
_STORE_KEYS = {
    "markdown": "section_markdowns",
    "video": "section_video_links",
    "animation": "section_html_animations",
}
_clean = common_mod._clean_text


class ResourceRequestError(ValueError):
    """The request cannot be served; the message is safe to show the student."""


def _load(session: Session, user_uid: str, course_id: str) -> dict:
    outline = get_user_course_knowledge_outline(session, user_uid, course_id)
    if not isinstance(outline, dict):
        raise ResourceRequestError("请先生成课程大纲。")
    return outline


def _state(session: Session, user_uid: str, outline: dict) -> dict:
    row = session.get(UserProfile, user_uid)
    return {
        "user_id": user_uid,
        "profile": row.profile_data
        if row is not None and isinstance(row.profile_data, dict)
        else None,
        "year_learning_paths": get_all_year_learning_paths(session, user_uid),
        "latest_grade_year": get_latest_grade_year(session, user_uid),
        "course_knowledge": outline,
    }


def _section(outline: dict, section_id: str) -> dict:
    section = common_mod._section_by_id(outline, section_id)
    if section is None or int(section.get("depth", 1)) <= 1:
        raise ResourceRequestError("指定小节无法定位。")
    return section


def _source_checked_section(outline: dict, section_id: str) -> dict:
    """写正文的小节必须来源完整：教材课丢了绑定时如实报错，不当成无教材课。"""
    section = _section(outline, section_id)
    _require_section_sources([section])
    return section


def _require_section_sources(sections: list[dict]) -> None:
    for section in sections:
        if issue := section_source_issue(section):
            raise ResourceRequestError(
                f"小节「{_clean(section.get('title'))}」{issue}，请重新生成课程大纲。"
            )


def _checkpoint_status(outline: dict, section_id: str) -> dict[str, str]:
    stored = outline.get("section_resource_checkpoints")
    stored = stored.get(section_id) if isinstance(stored, dict) else None
    return {
        phase: str((stored or {}).get(phase, {}).get("status", ""))
        for phase in PHASES
        if isinstance(stored, dict) and isinstance(stored.get(phase), dict)
    }


def _working_outline(outline: dict, section_id: str) -> dict:
    """生成这一节时看到的大纲：重新生成中只有新一版的正文、视频和动画，没有旧版的。"""
    record = section_regeneration(outline, section_id)
    if record is None:
        return outline
    working = dict(outline)
    for key in _STORE_KEYS.values():
        stored = outline.get(key)
        bucket = dict(stored) if isinstance(stored, dict) else {}
        bucket.pop(section_id, None)
        if key in record:
            bucket[section_id] = record[key]
        working[key] = bucket
    return working


def _record_restarts(
    session: Session,
    user_uid: str,
    outline: dict,
    section_ids: list[str],
    mode: str,
    focus: str,
) -> dict:
    """记下这次运行要从头重做的小节，返回更新后的大纲。

    全新的重新生成是整章；续跑只有旧数据里没留下记录的小节，其余按检查点接着做。
    """
    restart = section_ids
    if mode != "regenerate":
        unfinished = regenerating_section_ids(outline)
        restart = [
            sid
            for sid in section_ids
            if sid in unfinished and section_regeneration(outline, sid) is None
        ]
    if not restart:
        return outline
    outline = copy.deepcopy(outline)
    for sid in restart:
        start_section_regeneration(outline, sid, focus)
    upsert_user_course_knowledge_outline(session, user_uid, outline)
    return outline


def _focus_question(
    outline: dict, chapter_id: str, section_ids: list[str], confirm_resume: bool
) -> dict | None:
    """`generate` 要先问学生侧重点时的应答；可以直接开始或续跑时为 None。"""
    question = {"status": "needs_focus", "chapter_section_id": chapter_id}
    if set(section_ids) & set(regenerating_section_ids(outline)):
        if not confirm_resume:
            return None
        records = (section_regeneration(outline, sid) or {} for sid in section_ids)
        focuses = (_clean(record.get("focus")) for record in records)
        # 旧数据没有记下侧重点时为空。
        return {**question, "unfinished_focus": next(filter(None, focuses), "")}
    # Only a fully generated chapter asks for a focus; a partly failed one resumes.
    composed = outline.get("section_composed_markdowns")
    if isinstance(composed, dict) and all(sid in composed for sid in section_ids):
        return question
    return None


def _section_info(outline: dict, target: dict) -> dict:
    sid = _clean(target.get("section_id"))
    composed = outline.get("section_composed_markdowns")
    markdowns = _working_outline(outline, sid).get("section_markdowns")
    stored = markdowns.get(sid) if isinstance(markdowns, dict) else None
    return {
        "section_id": sid,
        "title": _clean(target.get("title")),
        "checkpoints": _checkpoint_status(outline, sid),
        "has_composed": isinstance(composed, dict) and sid in composed,
        "has_markdown": isinstance(stored, dict),
    }


def prepare_generation(
    session: Session,
    user_uid: str,
    course_id: str,
    chapter_ref: str,
    mode: str,
    regeneration_focus: str = "",
    *,
    confirm_resume: bool = False,
) -> dict:
    """Gate a chapter generation and, when allowed, take the chapter lock.

    A regeneration is recorded with its focus before any section runs, so a later
    ``generate`` picks up whatever it left unfinished. With ``confirm_resume`` that
    ``generate`` starts nothing and answers `needs_focus` with ``unfinished_focus``,
    so the student can choose between resuming and a new focus.

    Returns a status of `refused` (message), `needs_focus`, `busy` or `ready`.
    """
    lock_student(session, user_uid)
    outline = get_user_course_knowledge_outline(session, user_uid, course_id)
    if not is_current_leaf_course(session, user_uid, course_id):
        return {"status": "refused", "message": "只能为当前课程生成教学内容。"}
    ref = chapter_ref.strip()
    if not ref or ref in {"default", "__default__"}:
        ref = first_generatable_chapter_id(session, user_uid, course_id, outline) or ""
    if not ref or not chapter_generation_is_available(
        session, user_uid, course_id, ref, outline
    ):
        return {"status": "refused", "message": "通过章节测验后会开放下一章内容生成。"}
    if not isinstance(outline, dict):
        return {"status": "refused", "message": "请先生成课程大纲。"}
    try:
        require_student_visible_textbooks(session, outline)
        targets = common_mod._target_sections_for_scope(
            outline, ref, "chapter_sections"
        )
        _require_section_sources(targets)
    except ValueError as exc:
        return {"status": "refused", "message": str(exc)}
    if not targets:
        return {"status": "refused", "message": "这一章没有可生成的小节。"}

    target_ids = [_clean(t.get("section_id")) for t in targets]
    question = (
        _focus_question(outline, ref, target_ids, confirm_resume)
        if mode == "generate"
        else None
    )
    try:
        lease = start_course_generation(user_uid, course_id, ref)
    except ValueError as exc:
        return {"status": "busy", "message": str(exc)}
    if question is not None:
        # 先拿到租约再问：正在运行的重新生成应答“繁忙”，不算没完成。
        finish_course_generation(user_uid, course_id, ref, lease.lease_id)
        return question

    try:
        outline = _record_restarts(
            session, user_uid, outline, target_ids, mode, regeneration_focus.strip()
        )
    except Exception:
        session.rollback()
        finish_course_generation(user_uid, course_id, ref, lease.lease_id)
        raise
    return {
        "status": "ready",
        "course_id": course_id,
        "course_name": _clean(outline.get("course_name")),
        "chapter_section_id": ref,
        "lease_id": lease.lease_id,
        "sections": [_section_info(outline, target) for target in targets],
    }


def markdown_prompt(
    session: Session,
    user_uid: str,
    course_id: str,
    section_id: str,
    issue: str,
    regeneration_focus: str,
) -> dict:
    outline = _load(session, user_uid, course_id)
    section = _source_checked_section(outline, section_id)
    record = section_regeneration(outline, section_id) or {}
    focus = regeneration_focus.strip() or _clean(record.get("focus"))
    query = markdown_mod._markdown_expansion_input(
        _state(session, user_uid, outline),
        outline,
        section,
        issue or "请生成完整 Markdown 教学文档。",
        "",
        "完整文档",
    )
    if focus:
        query += f"\n\n学生希望下一版重点侧重：{focus}"
    return {
        "system_prompt": markdown_system_prompt(section),
        "query": query,
    }


def validate_markdown(
    session: Session,
    user_uid: str,
    course_id: str,
    section_id: str,
    raw_output: str,
    *,
    video_briefs: list[dict] | None = None,
    animation_briefs: list[dict] | None = None,
) -> dict:
    outline = _load(session, user_uid, course_id)
    section = _source_checked_section(outline, section_id)
    headings = common_mod._REQUIRED_MARKDOWN_HEADING_TITLES

    def bodies_of(data: dict) -> dict[str, str]:
        return {
            heading: markdown_mod._markdown_section_body(
                _clean(data.get("markdown")), heading
            )
            for heading in headings
        }

    data = markdown_mod._markdown_data_from_full_document(raw_output, section)
    submitted_briefs = video_briefs is not None or animation_briefs is not None
    if submitted_briefs:
        data["video_briefs"] = video_briefs or []
        data["animation_briefs"] = animation_briefs or []
    data = markdown_mod._normalize_markdown_resources(data, section)
    # Judge what the model actually wrote before composing, so it can repair itself.
    written = _clean(data.get("markdown"))
    raw_issues = [
        issue
        for heading in headings
        if (
            issue := markdown_mod._markdown_section_body_issue(
                heading, markdown_mod._markdown_section_body(written, heading)
            )
        )
    ]
    if submitted_briefs:
        # 规划不完整时，归一化会悄悄换成按标题拼的模板规划，动画和视频检索都会变成
        # 空话：在那之前把问题交还给模型修正。
        raw_issues += markdown_mod._submitted_brief_issues(
            video_briefs or [], animation_briefs or []
        )
    if raw_issues:
        return {"ok": False, "issue": "；".join(raw_issues)}
    data = markdown_mod._compose_llm_section_markdown(data, section, bodies_of(data))
    data = markdown_mod._normalize_markdown_resources(data, section)
    issue = markdown_mod._markdown_quality_issue(
        _clean(data.get("markdown")),
        section,
        data.get("video_briefs"),
        data.get("animation_briefs"),
    )
    if issue:
        return {"ok": False, "issue": issue}
    cleaned, reason = common_mod._extract_recommendation_reason(
        _clean(data.get("markdown"))
    )
    video_briefs = data.get("video_briefs")
    animation_briefs = data.get("animation_briefs")
    return {
        "ok": True,
        "value": {
            "user_id": user_uid,
            "section_id": section_id,
            "parent_section_id": section.get("parent_section_id"),
            "title": _clean(section.get("title")) or _clean(data.get("title")),
            "markdown": cleaned,
            "video_briefs": video_briefs if isinstance(video_briefs, list) else [],
            "animation_briefs": animation_briefs
            if isinstance(animation_briefs, list)
            else [],
            "recommendation_reason": reason,
            "generated_at": common_mod._now_iso(),
        },
    }


def video_context(
    session: Session, user_uid: str, course_id: str, section_id: str
) -> dict:
    """Section + video briefs for the gateway's video agent (it searches by itself)."""
    outline = _working_outline(_load(session, user_uid, course_id), section_id)
    section = _section(outline, section_id)
    stored = (outline.get("section_markdowns") or {}).get(section_id)
    briefs = stored.get("video_briefs") if isinstance(stored, dict) else None
    return video_mod._video_context(briefs, section, outline)


async def verify_video(url: str) -> dict:
    """Is this a real public Bilibili video? Returns metadata for the agent."""
    url = (url or "").strip().removesuffix("/")
    if not bilibili_mod._bilibili_bvid_from_url(url):
        return {
            "ok": False,
            "reason": "不是精确的 Bilibili 视频页地址（需要 /video/BV…）。",
        }
    metadata = await bilibili_mod._verify_bilibili_video_metadata(url)
    if metadata.get("status") != "ok" or not metadata.get("title"):
        return {"ok": False, "reason": metadata.get("reason") or "视频无法校验。"}
    return {
        "ok": True,
        "url": url,
        "title": metadata["title"],
        "text": str(metadata.get("text") or "")[:600],
    }


async def compose_video(
    session: Session,
    user_uid: str,
    course_id: str,
    section_id: str,
    videos: list[dict],
    unavailable_reason: str = "",
) -> dict:
    """Turn the agent's picks into the stored video block, re-verifying every URL.

    ``{"ok": False, "issue": ...}`` lets the agent repair its submission; a finished
    block is ``{"ok": True, "status": "available" | "unavailable", "value": ...}``.
    """
    outline = _working_outline(_load(session, user_uid, course_id), section_id)
    section = _section(outline, section_id)
    stored = (outline.get("section_markdowns") or {}).get(section_id)
    briefs = stored.get("video_briefs") if isinstance(stored, dict) else None
    base = {
        "user_id": user_uid,
        "section_id": section_id,
        "parent_section_id": section.get("parent_section_id"),
        "title": common_mod._section_title(outline, section),
        "query": "",
        "generated_at": common_mod._now_iso(),
    }
    if not videos:
        reason = unavailable_reason.strip() or "视频资源为空或未绑定 brief。"
        return {
            "ok": True,
            "status": "unavailable",
            "value": {
                **base,
                "status": "unavailable",
                "failure_reason": f"未找到合格视频：{reason}",
                "videos": [],
            },
        }
    checked = []
    for video in videos:
        verdict = await verify_video(str(video.get("url") or ""))
        if not verdict["ok"]:
            return {
                "ok": False,
                "issue": f"{video.get('url')}：{verdict['reason']}",
            }
        checked.append(
            {
                "brief_id": video.get("brief_id"),
                "title": verdict["title"],
                "url": verdict["url"],
                "source": "Bilibili",
            }
        )
    normalized = video_mod._normalize_videos(checked, briefs)
    issue = video_mod._native_video_quality_issue(normalized, briefs)
    if issue:
        return {"ok": False, "issue": issue}
    return {
        "ok": True,
        "status": "available",
        "value": {
            **base,
            "status": "available",
            "failure_reason": "",
            "videos": normalized,
        },
    }


def _animation_briefs(outline: dict, section: dict) -> tuple[object, list[dict]]:
    stored = (outline.get("section_markdowns") or {}).get(
        _clean(section.get("section_id"))
    )
    raw = stored.get("animation_briefs") if isinstance(stored, dict) else None
    return raw, markdown_mod._normalize_markdown_animation_briefs(section, raw)


def animation_prompt(
    session: Session,
    user_uid: str,
    course_id: str,
    section_id: str,
    issue: str,
    previous_html: str,
) -> dict:
    outline = _working_outline(_load(session, user_uid, course_id), section_id)
    section = _section(outline, section_id)
    _raw, briefs = _animation_briefs(outline, section)
    if not briefs:
        return {"needed": False}
    state = _state(session, user_uid, outline)
    query = (
        animation_mod._animation_repair_input(
            state, outline, section, issue, previous_html
        )
        if issue
        else animation_mod._animation_input(state, outline, section)
    )
    return {
        "needed": True,
        "system_prompt": SECTION_HTML_ANIMATION_AGENT_SYSTEM_PROMPT,
        "query": query,
    }


def _animation_value(outline: dict, section: dict, animations: list[dict]) -> dict:
    section_id = _clean(section.get("section_id"))
    return {
        "section_id": section_id,
        "parent_section_id": section.get("parent_section_id"),
        "title": common_mod._section_title(outline, section),
        "animations": animations,
        "generated_at": common_mod._now_iso(),
    }


def validate_animations(
    session: Session,
    user_uid: str,
    course_id: str,
    section_id: str,
    raw_animations: list[dict],
    *,
    fallback: bool = False,
) -> dict:
    outline = _working_outline(_load(session, user_uid, course_id), section_id)
    section = _section(outline, section_id)
    raw_briefs, briefs = _animation_briefs(outline, section)
    if not briefs:
        return {"ok": True, "value": _animation_value(outline, section, [])}
    try:
        animations = animation_mod._normalize_animations(
            animation_mod._deterministic_animation_data(briefs, section)
            if fallback
            else raw_animations,
            briefs,
        )
    except Exception as exc:  # noqa: BLE001 - normalisation errors are model-facing issues
        return {"ok": False, "issue": f"动画结构无法解析：{exc}"}
    issue = animation_mod._normalized_animation_quality_issue(
        animations, raw_briefs, section
    )
    if issue or not animations:
        return {"ok": False, "issue": issue or "动画为空。"}
    return {"ok": True, "value": _animation_value(outline, section, animations)}


def _refs(phase: str, outline: dict, section_id: str) -> dict:
    if phase == "markdown":
        return resource_main._section_markdown_output_refs(outline, section_id)
    if phase == "video":
        return resource_main._section_video_output_refs(outline, section_id)
    if phase == "animation":
        return resource_main._section_animation_output_refs(outline, section_id)
    return resource_main._section_compose_output_refs(outline, section_id)


def _store_phase(outline: dict, section_id: str, phase: str, value: dict) -> None:
    """就地写入一个阶段的结果。已有讲解的小节先存成新一版，拼装成功才替换。"""
    composed = outline.get("section_composed_markdowns")
    if (
        phase == "markdown"
        and isinstance(composed, dict)
        and section_id in composed
        and section_regeneration(outline, section_id) is None
    ):
        start_section_regeneration(outline, section_id, "")
    record = section_regeneration(outline, section_id)

    def bucket(key: str) -> tuple[dict, str]:
        if record is not None:
            return record, key
        return outline.setdefault(key, {}), section_id

    target, key = bucket(_STORE_KEYS[phase])
    target[key] = value
    if phase != "markdown":
        return
    # 视频和动画是按正文里的规划做的：正文换了，之前做的都不能再用。
    for stale in ("video", "animation"):
        target, key = bucket(_STORE_KEYS[stale])
        target.pop(key, None)
    checkpoints = (outline.get("section_resource_checkpoints") or {}).get(section_id)
    if isinstance(checkpoints, dict):
        for stale in ("video", "animation", "compose"):
            checkpoints.pop(stale, None)


def _publish_section(outline: dict, section_id: str) -> None:
    """就地拼装这一节，并让正文、视频、动画和拼装结果一起换成同一版。"""
    working = _working_outline(outline, section_id)
    parts = {
        phase: (working.get(key) or {}).get(section_id)
        for phase, key in _STORE_KEYS.items()
    }
    if not isinstance(parts["markdown"], dict):
        raise ResourceRequestError("小节正文尚未生成，无法拼装。")
    value = compose_mod._compose_section_content(
        parts["markdown"], parts["video"] or {}, parts["animation"] or {}
    )
    for key in _STORE_KEYS.values():
        if key in working:
            outline[key] = working[key]
    outline.setdefault("section_composed_markdowns", {})[section_id] = value
    finish_section_regeneration(outline, section_id)
    errors = outline.get("section_resource_errors")
    if isinstance(errors, dict):
        errors.pop(section_id, None)


def save_section_phase(
    session: Session,
    user_uid: str,
    course_id: str,
    section_id: str,
    phase: str,
    value: dict | None,
    failure: str,
) -> dict:
    """Atomically merge one section's phase result under the student lock.

    Only this section's keys are touched, so concurrent sections never overwrite
    each other.
    """
    if phase not in PHASES:
        raise ResourceRequestError("未知的资源阶段。")
    try:
        lock_student(session, user_uid)
        outline = copy.deepcopy(_load(session, user_uid, course_id))
        section = _section(outline, section_id)
        failed = bool(failure)
        if not failed:
            if phase == "compose":
                _publish_section(outline, section_id)
            elif isinstance(value, dict):
                _store_phase(outline, section_id, phase, value)
            else:
                raise ResourceRequestError("缺少阶段结果。")
        else:
            outline.setdefault("section_resource_errors", {})[section_id] = {
                "section_id": section_id,
                "phase": phase,
                "message": failure,
                "retryable": True,
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }
        refs = (
            {}
            if failed
            else _refs(phase, _working_outline(outline, section_id), section_id)
        )
        outline = update_section_phase_checkpoint(
            outline,
            section_id=section_id,
            phase=phase,
            status="failed" if failed else "completed",
            output_refs=refs,
            quality_result=quality_passed().to_dict(),
            failure_reason=failure,
        )
        upsert_user_course_knowledge_outline(session, user_uid, outline, commit=False)
        session.commit()
    except Exception:
        session.rollback()
        raise
    return {
        "section_id": section_id,
        "phase": phase,
        "output_refs": refs,
        "title": _clean(section.get("title")),
    }


def finish_generation(
    session: Session,
    user_uid: str,
    course_id: str,
    chapter_id: str,
    succeeded_section_ids: list[str],
    lease_id: str,
) -> dict:
    """Release this run's chapter lease (always); score what was produced."""
    scored = False
    try:
        if succeeded_section_ids:
            outline = get_user_course_knowledge_outline(session, user_uid, course_id)
            if isinstance(outline, dict):
                markdown_mod._score_generated_resources(user_uid, outline)
                scored = True
                rows = session.exec(
                    select(ChapterWeakness).where(
                        ChapterWeakness.user_uid == user_uid,
                        ChapterWeakness.course_node_id == course_id,
                        ChapterWeakness.consumed.is_(False),
                    )
                ).all()
                for row in rows:
                    row.consumed = True
                    session.add(row)
                session.commit()
    except Exception:  # noqa: BLE001 - scoring is best effort, the lock must still be released
        session.rollback()
        logger.warning(
            "Resource scoring failed for %s/%s", user_uid, course_id, exc_info=True
        )
    finally:
        released = finish_course_generation(user_uid, course_id, chapter_id, lease_id)
    return {"released": released, "scored": scored}


def renew_generation(
    user_uid: str, course_id: str, chapter_id: str, lease_id: str
) -> dict:
    """Keep this run's chapter lease alive; ``renewed`` is false once it was lost."""
    return {
        "renewed": renew_course_generation(user_uid, course_id, chapter_id, lease_id)
    }
