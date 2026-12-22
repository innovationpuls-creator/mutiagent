# ruff: noqa: C901, E501
from __future__ import annotations

import copy
import json
import logging
import re
from datetime import datetime, timezone
from typing import Any

from sqlmodel import Session

from app.database import get_engine
from app.orchestration.prompt_budget import apply_prompt_budget
from app.orchestration.source_mode import TEXTBOOK, source_mode_of
from app.services.knowledge_base_service import (
    get_textbook_evidence_pack,
    require_student_visible_textbooks,
)

logger = logging.getLogger(__name__)

# Constants
_VIDEO_METADATA_TIMEOUT_SECONDS = 8.0

_RESOURCE_PLACEHOLDER_PATTERN = re.compile(
    r"<!--\s*(?P<kind>video|animation):id=(?P<id>[A-Za-z0-9_.:-]+)\s*-->"
)
_MARKDOWN_CODE_BLOCK_PATTERN = re.compile(
    r"^```(?:markdown|md)?\s*(?P<body>.*?)```\s*$", re.DOTALL | re.IGNORECASE
)
_RECOMMENDATION_REASON_PATTERN = re.compile(
    r"<!--\s*recommendation_reason:\s*(?P<reason>.*?)\s*-->"
)

_REQUIRED_MARKDOWN_HEADING_TITLES = (
    "学习目标",
    "核心概念",
    "步骤讲解",
    "练习任务",
    "检查标准",
)

_MARKDOWN_HEADING_PATTERN = re.compile(r"^##\s+(.+?)\s*$", re.MULTILINE)

_MARKDOWN_HEADING_ALIASES = {
    "学习目标": ("学习目标", "本节目标"),
    "核心概念": ("核心概念",),
    "步骤讲解": ("步骤讲解", "实践步骤"),
    "练习任务": ("练习任务",),
    "检查标准": ("检查标准",),
}

_CHINESE_CHAPTER_NUMBERS = {
    "一": 1,
    "二": 2,
    "三": 3,
    "四": 4,
    "五": 5,
    "六": 6,
    "七": 7,
    "八": 8,
    "九": 9,
    "十": 10,
}
_CHINESE_CHAPTER_PATTERN = re.compile(r"第\s*([一二三四五六七八九十\d]+)\s*章")
_ENGLISH_CHAPTER_PATTERN = re.compile(r"\bchapter\s*(\d+)\b", re.IGNORECASE)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _clean_text(value: object) -> str:
    text = str(value).strip()
    if not text or text.lower() in {"none", "null"}:
        return ""
    return text


def _profile_summary_for_prompt(profile: dict | None) -> str:
    """Build a concise profile summary string for LLM prompt injection."""
    if not profile or not isinstance(profile, dict):
        return ""

    parts: list[str] = []

    weaknesses = profile.get("weaknesses", "")
    if isinstance(weaknesses, str) and weaknesses.strip():
        parts.append(f"薄弱方向：{weaknesses.strip()}")

    strengths = profile.get("strengths", "")
    if isinstance(strengths, str) and strengths.strip():
        parts.append(f"擅长方向：{strengths.strip()}")

    method = profile.get("learning_method_preference", "")
    if isinstance(method, str) and method.strip():
        parts.append(f"学习方式偏好：{method.strip()}")

    content_pref = profile.get("content_preference", [])
    if isinstance(content_pref, list) and content_pref:
        parts.append(f"内容形式偏好：{'、'.join(str(p) for p in content_pref if p)}")

    foundation = profile.get("knowledge_foundation", "")
    if isinstance(foundation, str) and foundation.strip():
        parts.append(f"知识基础：{foundation.strip()}")

    pace = profile.get("learning_pace_preference", "")
    if isinstance(pace, str) and pace.strip():
        parts.append(f"学习节奏偏好：{pace.strip()}")

    goal = profile.get("short_term_goal", "")
    if isinstance(goal, str) and goal.strip():
        parts.append(f"近期目标：{goal.strip()}")

    if not parts:
        return ""

    return "【用户画像摘要】\n" + "\n".join(f"- {p}" for p in parts)


def _extract_brief_ids_from_markdown(markdown: str, kind: str) -> list[str]:
    ids: list[str] = []
    for match in _RESOURCE_PLACEHOLDER_PATTERN.finditer(markdown):
        if match.group("kind") != kind:
            continue
        ids.append(match.group("id"))
    return ids


def _extract_recommendation_reason(markdown: str) -> tuple[str, str]:
    """Extract recommendation_reason from markdown comment, return (cleaned_markdown, reason)."""
    match = _RECOMMENDATION_REASON_PATTERN.search(markdown)
    if not match:
        return markdown, ""
    reason = match.group("reason").strip()
    cleaned = markdown[: match.start()].rstrip() + markdown[match.end() :]
    return cleaned.strip(), reason


def _extract_json_object_text(text: str) -> str:
    clean_text = text.strip()
    if not clean_text:
        return ""
    code_block_match = re.search(
        r"```json\s*(?P<body>.*?)```", clean_text, re.DOTALL | re.IGNORECASE
    )
    if code_block_match:
        body = code_block_match.group("body").strip()
        if body.startswith("{") and body.endswith("}"):
            return body
    start = clean_text.find("{")
    end = clean_text.rfind("}")
    if start == 0 and end > start:
        return clean_text[start : end + 1]
    if start > 0 and end > start and "<" not in clean_text[:start]:
        return clean_text[start : end + 1]
    return ""


def _plain_markdown_text(text: str) -> str:
    clean_text = text.strip()
    match = _MARKDOWN_CODE_BLOCK_PATTERN.match(clean_text)
    if match:
        return match.group("body").strip()
    return clean_text


def _section_title(outline: dict, section: dict) -> str:
    title = _clean_text(section.get("title"))
    if title:
        return title
    section_id = _clean_text(section.get("section_id"))
    orig = _section_by_id(outline, section_id) if section_id else None
    if isinstance(orig, dict):
        return _clean_text(orig.get("title")) or "未命名小节"
    return "未命名小节"


def _sections(outline: dict) -> list[dict]:
    value = outline.get("sections")
    if not isinstance(value, list):
        return []
    return [section for section in value if isinstance(section, dict)]


def _section_by_id(outline: dict, section_id: str) -> dict | None:
    for s in _sections(outline):
        if _clean_text(s.get("section_id")) == section_id:
            return s
    return None


def _parent_section(outline: dict, section: dict) -> dict | None:
    parent_id = _clean_text(section.get("parent_section_id"))
    if not parent_id:
        return None
    return _section_by_id(outline, parent_id)


def _text_items(value: object) -> list[str]:
    if not isinstance(value, list):
        return []
    return [_clean_text(item) for item in value if _clean_text(item)]


def _ensure_resource_placeholder(markdown: str, kind: str, brief_id: str) -> str:
    placeholder = f"<!-- {kind}:id={brief_id} -->"
    if placeholder in markdown:
        return markdown
    exercise_heading = "## 练习任务"
    if exercise_heading in markdown:
        return markdown.replace(
            exercise_heading, f"{placeholder}\n\n{exercise_heading}", 1
        )
    return f"{markdown.rstrip()}\n\n{placeholder}"


def _rewrite_resource_placeholders(
    markdown: str, kind: str, brief_ids: list[str]
) -> str:
    if not brief_ids:
        return markdown

    index = 0

    def replace(match: re.Match[str]) -> str:
        nonlocal index
        if match.group("kind") != kind:
            return match.group(0)
        if index >= len(brief_ids):
            return ""
        brief_id = brief_ids[index]
        index += 1
        return f"<!-- {kind}:id={brief_id} -->"

    rewritten = _RESOURCE_PLACEHOLDER_PATTERN.sub(replace, markdown)
    for brief_id in brief_ids[index:]:
        rewritten = _ensure_resource_placeholder(rewritten, kind, brief_id)
    return rewritten


def _resource_context(
    state: dict[str, Any],
    outline: dict,
    section: dict,
    *,
    include_textbook_evidence: bool = True,
) -> dict:
    profile = state.get("profile")
    if isinstance(profile, dict):
        confirmed = profile.get("confirmed_info")
        slim_profile = dict(confirmed) if isinstance(confirmed, dict) else {}
        summary = profile.get("summary_text")
        if isinstance(summary, str) and summary.strip():
            slim_profile["summary_text"] = summary.strip()
    else:
        slim_profile = {}
    context = {
        "profile": slim_profile,
        "year_learning_paths": _year_learning_paths_context(state, outline, section),
        "course_knowledge": _chapter_course_knowledge_context(outline, section),
    }
    # 无教材小节没有证据包这个字段，提示词也不会提到它。
    if include_textbook_evidence and source_mode_of(section) == TEXTBOOK:
        context["textbook_evidence_pack"] = _textbook_evidence_pack(outline, section)
    return context


def _build_resource_query(instruction: str, payload: dict, extra_text: str = "") -> str:
    query = (
        f"{instruction}\n\n输入：{json.dumps(payload, ensure_ascii=False, indent=2)}"
    )
    if extra_text:
        query = f"{query}\n\n{extra_text}"
    return query


def _trim_text_for_budget(value: object, limit: int) -> object:
    if not isinstance(value, str) or len(value) <= limit:
        return value
    head_len = max(0, limit // 2)
    tail_len = max(0, limit - head_len)
    return f"{value[:head_len]}\n...[已按 prompt budget 精简]...\n{value[-tail_len:]}"


def _slim_resource_payload_for_budget(payload: dict, phase: str) -> dict:
    slim = copy.deepcopy(payload)
    if phase == "markdown":
        evidence_pack = slim.get("textbook_evidence_pack")
        if isinstance(evidence_pack, dict):
            evidence_pack["evidence_text"] = _trim_text_for_budget(
                evidence_pack.get("evidence_text"), 12000
            )
            sections = evidence_pack.get("sections")
            if isinstance(sections, list):
                for item in sections:
                    if not isinstance(item, dict):
                        continue
                    for key in (
                        "evidence_text",
                        "content",
                        "content_zh",
                        "content_original",
                    ):
                        item[key] = _trim_text_for_budget(item.get(key), 2500)
    if phase in {"video", "animation"}:
        section_markdowns = slim.get("section_markdowns")
        if isinstance(section_markdowns, dict):
            for value in section_markdowns.values():
                if isinstance(value, dict):
                    value["markdown"] = _trim_text_for_budget(
                        value.get("markdown"), 2500
                    )
        section_markdown = slim.get("section_markdown")
        if isinstance(section_markdown, dict):
            section_markdown["markdown"] = _trim_text_for_budget(
                section_markdown.get("markdown"), 2500
            )
    previous_html = slim.get("previous_html")
    if isinstance(previous_html, str):
        slim["previous_html"] = _trim_text_for_budget(previous_html, 1800)
    return slim


def _resource_query_with_prompt_budget(
    instruction: str,
    payload: dict,
    *,
    phase: str,
    protected_fragments: list[str] | None = None,
    extra_text: str = "",
) -> str:
    raw_query = _build_resource_query(instruction, payload, extra_text)
    first_budget = apply_prompt_budget(
        raw_query,
        phase=phase,
        protected_fragments=protected_fragments,
    )
    if not first_budget.prompt_budget_applied:
        final_payload = dict(payload)
        final_payload["prompt_budget_applied"] = False
        return _build_resource_query(instruction, final_payload, extra_text)

    final_payload = _slim_resource_payload_for_budget(payload, phase)
    final_payload["prompt_budget_applied"] = True
    final_query = _build_resource_query(instruction, final_payload, extra_text)
    final_budget = apply_prompt_budget(
        final_query,
        phase=phase,
        protected_fragments=protected_fragments,
    )
    if not final_budget.prompt_budget_applied:
        return final_query

    final_payload = _slim_resource_payload_for_budget(final_payload, phase)
    evidence_pack = final_payload.get("textbook_evidence_pack")
    if isinstance(evidence_pack, dict):
        evidence_pack["evidence_text"] = _trim_text_for_budget(
            evidence_pack.get("evidence_text"), 6000
        )
    return _build_resource_query(instruction, final_payload, extra_text)


def _textbook_evidence_pack(outline: dict, section: dict) -> dict:
    source_textbook_id = _clean_text(section.get("source_textbook_id"))
    if not source_textbook_id:
        source_textbook_id = _clean_text(outline.get("source_textbook_id"))

    section_ids = _text_items(section.get("source_section_ids"))
    if not section_ids:
        section_ids = _text_items(outline.get("source_outline_section_ids"))
    if not section_ids:
        section_ids = _text_items(outline.get("source_section_ids"))

    source_textbook_title = _clean_text(section.get("source_textbook_title"))
    if not source_textbook_title:
        source_textbook_title = _clean_text(outline.get("source_textbook_title"))

    if not source_textbook_id or not section_ids:
        raise ValueError(
            f"小节「{_clean_text(section.get('title'))}」没有绑定教材小节，"
            "请重新生成课程大纲。"
        )

    with Session(get_engine()) as db_session:
        try:
            require_student_visible_textbooks(
                db_session,
                {
                    "source_textbook_id": source_textbook_id,
                },
            )
            char_range = section.get("source_char_range")
            evidence_pack = get_textbook_evidence_pack(
                db_session,
                source_textbook_id,
                section_ids,
                (int(char_range[0]), int(char_range[1]))
                if section.get("source_chunk_total")
                and isinstance(char_range, list)
                and len(char_range) == 2
                else None,
            )
        except Exception as exc:
            logger.warning(
                "Failed to load textbook evidence pack for textbook %s: %s",
                source_textbook_id,
                exc,
            )
            raise

    evidence_sections = evidence_pack.get("sections")
    if not isinstance(evidence_sections, list):
        evidence_sections = []
    evidence_text = _clean_text(evidence_pack.get("evidence_text"))
    if not evidence_text:
        raise ValueError("证据包为空。")

    return {
        "textbook_id": evidence_pack.get("textbook_id", source_textbook_id),
        "title": evidence_pack.get("title", source_textbook_title),
        "sections": evidence_sections,
        "total_chars": evidence_pack.get("total_chars", 0),
        "evidence_text": evidence_text,
    }


def _chapter_learning_sequence(outline: dict, root_section: dict | None) -> list[str]:
    if not isinstance(root_section, dict):
        return []
    root_title = _clean_text(root_section.get("title"))
    learning_sequence = _text_items(outline.get("learning_sequence"))
    filtered = [item for item in learning_sequence if root_title and root_title in item]
    if filtered:
        return filtered[:1]
    if root_title:
        return [root_title]
    return []


def _chapter_course_knowledge_context(outline: dict, section: dict) -> dict:
    chapter_sections = _chapter_sections_for_section(outline, section)
    chapter_ids = {
        section_id
        for section_id in (
            _clean_text(item.get("section_id")) for item in chapter_sections
        )
        if section_id
    }
    root_section = next(
        (
            item
            for item in chapter_sections
            if isinstance(item, dict) and item.get("parent_section_id") is None
        ),
        chapter_sections[0] if chapter_sections else None,
    )
    root_title = (
        _clean_text(root_section.get("title")) if isinstance(root_section, dict) else ""
    )
    root_description = (
        _clean_text(root_section.get("description"))
        if isinstance(root_section, dict)
        else ""
    )
    target_id = _clean_text(section.get("section_id"))
    slim_sections = []
    for s in chapter_sections:
        sid = _clean_text(s.get("section_id"))
        if sid == target_id:
            continue
        slim_sections.append(
            {
                "section_id": sid,
                "title": s.get("title"),
                "depth": s.get("depth"),
                "parent_section_id": s.get("parent_section_id"),
            }
        )
    context: dict = {
        "course_name": outline.get("course_name", ""),
        "personalization_summary": (
            f"当前只生成「{root_title}」这一章的具体教学内容。{root_description}"
            if root_title
            else "当前只生成指定章节的具体教学内容。"
        ),
        "sections": slim_sections,
        "learning_sequence": _chapter_learning_sequence(outline, root_section),
    }
    for field_name in (
        "section_markdowns",
        "section_video_links",
        "section_html_animations",
        "section_composed_markdowns",
    ):
        values = outline.get(field_name)
        if not isinstance(values, dict):
            continue
        existing_ids = [sid for sid in values if sid in chapter_ids]
        if existing_ids:
            context[f"existing_{field_name}_ids"] = existing_ids
    return context


def _year_learning_paths_context(
    state: dict[str, Any], outline: dict, section: dict
) -> dict:
    year_learning_paths = state.get("year_learning_paths")
    if not isinstance(year_learning_paths, dict):
        return {}
    grade_year = _clean_text(outline.get("grade_year"))
    course_id = _clean_text(outline.get("course_id"))
    path = year_learning_paths.get(grade_year)
    if not isinstance(path, dict):
        return {}

    current = path.get("current_learning_course")
    current_course: dict = {}
    if isinstance(current, dict) and current.get("course_node_id") == course_id:
        current_course = {
            "course_or_chapter_theme": current.get(
                "course_or_chapter_theme", outline.get("course_name", "")
            ),
            "course_goal": current.get("course_goal", ""),
            "current_focus": "",
            "next_action": "",
        }

    root_id = _root_section_id_for_section(outline, section)
    root_section = _section_by_id(outline, root_id) if root_id else None
    root_title = (
        _clean_text(root_section.get("title")) if isinstance(root_section, dict) else ""
    )
    root_description = (
        _clean_text(root_section.get("description"))
        if isinstance(root_section, dict)
        else ""
    )
    if current_course:
        current_course["current_focus"] = (
            root_description or f"围绕「{root_title}」完成当前章内容。"
        )
        current_course["next_action"] = (
            f"生成并验收「{root_title}」这一章的叶子小节教学内容。"
            if root_title
            else "生成并验收当前章叶子小节教学内容。"
        )

    resource_contract = {}
    contract = path.get("resource_generation_contract")
    if isinstance(contract, dict):
        resource_contract = dict(contract)
        directions = contract.get("resource_directions")
        if isinstance(directions, list):
            resource_contract["resource_directions"] = [
                direction
                for direction in directions
                if isinstance(direction, dict)
                and course_id in _text_items(direction.get("target_node_ids"))
            ]

    return {
        "current_learning_course": current_course,
        "resource_generation_contract": resource_contract,
    }


def _strip_markdown_heading_marker(line: str) -> str:
    text = line.strip()
    markdown_heading = re.match(r"^#{2,6}\s+(?P<title>.+)$", text)
    if markdown_heading:
        return markdown_heading.group("title").strip()
    return text


def _strip_markdown_title_decoration(text: str) -> str:
    value = text.strip()
    if value.startswith("**") and value.endswith("**"):
        value = value[2:-2].strip()
    return re.sub(r"^[^\w\u4e00-\u9fff]+", "", value).strip()


def _normalize_markdown_heading_line(line: str) -> str:
    heading_text = _strip_markdown_heading_marker(line)
    heading_text = _strip_markdown_title_decoration(heading_text)
    if not heading_text:
        return ""

    heading_title, separator, suffix = heading_text.partition("：")
    if not separator:
        heading_title, separator, suffix = heading_text.partition(":")
    heading_title = heading_title.strip()
    suffix = suffix.strip() if separator else ""

    for canonical_title, aliases in _MARKDOWN_HEADING_ALIASES.items():
        matched_alias = next((alias for alias in aliases if alias in heading_title), "")
        if not matched_alias:
            continue
        if not suffix:
            suffix = heading_title.split(matched_alias, 1)[1].strip(" ：:-—、")
        replacement = f"## {canonical_title}"
        return replacement + (f"\n{suffix}" if suffix else "")

    return ""


def _resolve_root_section_for_reference(outline: dict, reference: str) -> dict | None:
    reference_text = _clean_text(reference)
    if not reference_text:
        return None

    direct_section = _section_by_id(outline, reference_text)
    if isinstance(direct_section, dict):
        if int(direct_section.get("depth", 1)) == 1:
            return direct_section
        root_id = _root_section_id_for_section(outline, direct_section)
        return _section_by_id(outline, root_id)

    roots = _root_sections(outline)
    chapter_index = _chapter_index_from_reference(reference_text)
    if chapter_index is not None and 1 <= chapter_index <= len(roots):
        return roots[chapter_index - 1]

    normalized_reference = _normalized_section_text(reference_text)
    if not normalized_reference:
        return None

    for root in roots:
        root_id = _clean_text(root.get("section_id"))
        root_title = _clean_text(root.get("title"))
        title_key = _normalized_section_text(root_title)
        labeled_key = _normalized_section_text(f"{root_id} {root_title}")
        if title_key and title_key in normalized_reference:
            return root
        if labeled_key and labeled_key in normalized_reference:
            return root

    return None


def _root_sections(outline: dict) -> list[dict]:
    return sorted(
        [
            section
            for section in _sections(outline)
            if int(section.get("depth", 1)) == 1
        ],
        key=lambda item: int(item.get("order_index", 0)),
    )


def _normalized_section_text(value: object) -> str:
    return re.sub(r"[^0-9a-z\u4e00-\u9fff]+", "", _clean_text(value).lower())


def _chapter_index_from_reference(reference: str) -> int | None:
    chinese_match = _CHINESE_CHAPTER_PATTERN.search(reference)
    if chinese_match:
        raw = chinese_match.group(1).strip()
        if raw.isdigit():
            return int(raw)
        return _CHINESE_CHAPTER_NUMBERS.get(raw)

    english_match = _ENGLISH_CHAPTER_PATTERN.search(reference)
    if english_match:
        return int(english_match.group(1))

    return None


def _root_section_id_for_section(outline: dict, section: dict) -> str:
    current = section
    visited: set[str] = set()
    while isinstance(current, dict):
        current_id = _clean_text(current.get("section_id"))
        parent_id = current.get("parent_section_id")
        if not isinstance(parent_id, str) or not parent_id.strip():
            return current_id
        parent_key = parent_id.strip()
        if parent_key in visited:
            return current_id
        visited.add(parent_key)
        parent = _section_by_id(outline, parent_key)
        if parent is None:
            return parent_key
        current = parent
    return ""


def _chapter_sections_for_section(outline: dict, section: dict) -> list[dict]:
    root_id = _root_section_id_for_section(outline, section)
    if not root_id:
        return [section]
    sections = sorted(
        _sections(outline), key=lambda item: int(item.get("order_index", 0))
    )
    included_ids = {root_id}
    changed = True
    while changed:
        changed = False
        for item in sections:
            section_id = _clean_text(item.get("section_id"))
            parent_id = item.get("parent_section_id")
            if not section_id or not isinstance(parent_id, str):
                continue
            if parent_id in included_ids and section_id not in included_ids:
                included_ids.add(section_id)
                changed = True
    return [
        item for item in sections if _clean_text(item.get("section_id")) in included_ids
    ]


def _target_sections_for_scope(
    outline: dict, section_id: str, scope: str
) -> list[dict]:
    sections = sorted(
        _sections(outline), key=lambda item: int(item.get("order_index", 0))
    )
    if scope == "single_section":
        section = _section_by_id(outline, section_id)
        if not section or int(section.get("depth", 1)) <= 1:
            raise ValueError("指定小节无法定位。")
        return [section]
    if scope == "chapter_sections":
        parent = _resolve_root_section_for_reference(outline, section_id)
        if not parent or int(parent.get("depth", 1)) != 1:
            raise ValueError("指定章节无法定位。")
        parent_id = _clean_text(parent.get("section_id"))
        return [
            section
            for section in sections
            if section.get("parent_section_id") == parent_id
            and int(section.get("depth", 1)) > 1
        ]
    if scope == "course_sections":
        raise ValueError("系统一次只能生成一章的具体内容。")

    root_sections = [
        section for section in sections if int(section.get("depth", 1)) == 1
    ]
    if not root_sections:
        raise ValueError("课程大纲缺少一级章节。")
    first_root_id = _clean_text(root_sections[0].get("section_id"))
    return [
        section
        for section in sections
        if section.get("parent_section_id") == first_root_id
        and int(section.get("depth", 1)) > 1
    ]


def _contains_chinese(text: str) -> bool:
    return bool(re.search(r"[\u4e00-\u9fff]", text))


def _normalize_markdown_heading_variants(markdown: str) -> str:
    normalized_lines: list[str] = []
    for line in markdown.splitlines():
        stripped = line.strip()
        replacement = ""
        is_heading = bool(re.match(r"^#{2,6}\s+", stripped))
        is_bold_title = bool(re.match(r"^\*\*.+\*\*\s*(?:[：:].*)?$", stripped))
        is_plain_required_title = any(
            stripped == title
            or stripped.startswith(f"{title}：")
            or stripped.startswith(f"{title}:")
            for title in _REQUIRED_MARKDOWN_HEADING_TITLES
        )
        if is_heading or is_bold_title or is_plain_required_title:
            replacement = _normalize_markdown_heading_line(stripped)
        normalized_lines.append(replacement or line)
    return "\n".join(normalized_lines)
