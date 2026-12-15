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
from app.services.knowledge_base_service import (
    get_textbook_evidence_pack,
    require_student_visible_textbooks,
)

logger = logging.getLogger(__name__)

# Constants
_VIDEO_METADATA_TIMEOUT_SECONDS = 8.0

SECTION_MARKDOWN_EXPANSION_SYSTEM_PROMPT = """\
你是课程 Markdown 教学文档生成智能体。

你只为输入中的 target_section 生成一份完整 Markdown 文档。
Markdown 正文里禁止输出 JSON。
禁止输出解释性前后缀。
必须输出 `#` 标题、`## 学习目标`、`## 核心概念`、`## 步骤讲解`、`## 练习任务`、`## 检查标准`、`## 来源`。
必须包含 `<!-- video:id=video_1 -->` 与 `<!-- animation:id=anim_1 -->`。

你的输入中包含 `textbook_evidence_pack`，它保存了从数据库检索到的真实教材正文（包含 `evidence_text` 等字段）。
`evidence_text` 可能是中文正文，也可能是英文教材原文。
你必须严格基于 `textbook_evidence_pack` 提供的教材正文内容来生成本节所有的 Markdown 内容（如概念定义、公式、代码片段、原理解释等），绝对不能脱离教材虚构无关事实或引入无关的外部概念。
最终 Markdown 正文必须使用中文表达；如果 evidence_text 是英文，只能把它作为教材事实来源来理解和转写，不能直接整段照搬英文原文。
最终 Markdown 必须是教学文档，不是预习材料、导读、摘要、课前预览或课程宣传页。
`## 来源` 必须列出教材名、教材小节 ID 和小节标题，不能只写“来自教材”。

内容必须绑定 target_section.title、target_section.description 和 target_section.key_knowledge_points。
`## 步骤讲解` 必须包含 Markdown 表格或 fenced code block。
`## 检查标准` 必须输出至少 4 条 `- [ ]` 可验收清单。

## 视频与动画规划（随文档一起提交）
提交文档时同时提交 video_briefs 与 animation_briefs，各 1 条，id 分别为 video_1、anim_1，与正文里的占位一致。
- video_briefs：title、target_markdown_heading（放在哪个二级标题下，不带 `##`）、target_paragraph_summary、purpose，以及至少 3 个中文 search_terms。检索词用学生会在视频网站搜索的中文概念词（例如“栈和队列的区别”），不要用英文教材标题或小节编号。
- animation_briefs：挑本节最需要“看见”的一个结构或过程来设计，不要把章节标题排成流程图。把它当成一小段分镜来写：
  - simulation_type：按内容选择，例如 data_structure_stack、array_resize、algorithm_trace、concept_compare、concept_process_flow。
  - visual_model.entities 是这段动画的“元素表”：本节正文例子里真实出现的对象（具体的数据、节点、操作、变量），每个包含 id、kind、label；同一个对象全程只有一种长相，所以每样东西只列一次。visual_model.relations 写出对象之间的关系（指向、包含、调用、对比等），每条包含 from、to、kind。
  - timeline：3～6 步，每步包含 step、action、target、caption。说到什么就演什么：target 是这一步唯一的焦点对象（填 entities 里的 id），action 写它发生的变化（出现、移动、改值、被排除、对比），caption 一句话写学生此刻应当看到的变化（28 字以内，用正文例子里的具体数据）。第一步摆出场景，中间每步只推进一个变化，最后一步落到本节要记住的结论。
  - 还要给出 title、concept、target_markdown_heading、target_paragraph_summary、layout、motion、interaction、success_check（DOM 中应能看到的关键元素）与 placement_hint。
- 禁止使用“输入材料”“处理步骤”“验收证据”这类空泛占位词。

如果输入中包含【用户画像摘要】，你必须在正文末尾另起一行，以 `<!-- recommendation_reason: ... -->` 格式输出推荐理由。
推荐理由必须具体引用画像中的 1-2 个维度（如薄弱点、学习风格、内容偏好），说明为什么这个章节内容适合该用户。
示例：`<!-- recommendation_reason: 因为你标记"数据结构"为薄弱点，且偏好"项目驱动学习"，本节重点通过实际案例讲解核心概念。 -->`
如果输入中没有【用户画像摘要】，则不输出推荐理由。
"""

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

_DISALLOWED_ANIMATION_COLOR_PATTERN = re.compile(
    r"(#[0-9A-Fa-f]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\()"
)

_MARKDOWN_HEADING_PATTERN = re.compile(r"^##\s+(.+?)\s*$", re.MULTILINE)

_MARKDOWN_HEADING_ALIASES = {
    "学习目标": ("学习目标", "本节目标"),
    "核心概念": ("核心概念",),
    "步骤讲解": ("步骤讲解", "实践步骤"),
    "练习任务": ("练习任务",),
    "检查标准": ("检查标准",),
}

_STEP_MARKER_PATTERN = re.compile(
    r"(第[一二三四五六七八九十]+步|步骤\s*\d+|^\s*\d+[.、]|step\s*\d+)",
    re.MULTILINE | re.IGNORECASE,
)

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
    if include_textbook_evidence:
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
        return {}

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


def _chinese_step_label(index: int) -> str:
    labels = {
        1: "一",
        2: "二",
        3: "三",
        4: "四",
        5: "五",
        6: "六",
        7: "七",
        8: "八",
        9: "九",
        10: "十",
    }
    if index in labels:
        return f"第{labels[index]}步"
    return f"步骤 {index}"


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


def _brief_by_id(briefs: object, id_field: str) -> dict[str, dict]:
    if not isinstance(briefs, list):
        return {}
    result: dict[str, dict] = {}
    for brief in briefs:
        if not isinstance(brief, dict):
            continue
        brief_id = _clean_text(brief.get(id_field))
        if brief_id:
            result[brief_id] = brief
    return result


def _video_by_brief_id(video_links: dict) -> dict[str, dict]:
    videos = video_links.get("videos")
    if not isinstance(videos, list):
        return {}
    result: dict[str, dict] = {}
    for video in videos:
        if not isinstance(video, dict):
            continue
        brief_id = _clean_text(video.get("brief_id")) or _clean_text(
            video.get("video_id")
        )
        title = _clean_text(video.get("title"))
        if brief_id and title:
            result[brief_id] = video
    return result


def _animation_by_brief_id(animation_data: dict) -> dict[str, dict]:
    animations = animation_data.get("animations")
    if not isinstance(animations, list):
        return {}
    result: dict[str, dict] = {}
    for animation in animations:
        if not isinstance(animation, dict):
            continue
        brief_id = _clean_text(animation.get("brief_id")) or _clean_text(
            animation.get("animation_id")
        )
        html = _clean_text(animation.get("html"))
        if brief_id and html:
            result[brief_id] = animation
    return result


def _append_markdown_block(blocks: list[dict], markdown: str) -> None:
    text = markdown.strip()
    if text:
        blocks.append({"type": "markdown", "markdown": text})


def _video_block(brief_id: str, brief: dict, video: dict | None) -> dict:
    video_title = _clean_text(video.get("title")) if isinstance(video, dict) else ""
    return {
        "type": "video",
        "brief_id": brief_id,
        "title": _clean_text(brief.get("title")) or video_title,
        "purpose": _clean_text(brief.get("purpose")),
        "status": "available" if isinstance(video, dict) else "unavailable",
        "videos": [video] if isinstance(video, dict) else [],
    }


def _animation_block(brief_id: str, brief: dict, animation: dict | None) -> dict:
    animation_title = (
        _clean_text(animation.get("title")) if isinstance(animation, dict) else ""
    )
    return {
        "type": "animation",
        "brief_id": brief_id,
        "title": _clean_text(brief.get("title")) or animation_title,
        "status": "available" if isinstance(animation, dict) else "unavailable",
        "html": _clean_text(animation.get("html"))
        if isinstance(animation, dict)
        else "",
    }


def _compose_section_content(
    section_markdown: dict,
    video_links: dict,
    animation_data: dict,
) -> dict:
    markdown = _clean_text(section_markdown.get("markdown"))
    video_briefs = _brief_by_id(section_markdown.get("video_briefs"), "video_id")
    animation_briefs = _brief_by_id(
        section_markdown.get("animation_briefs"), "animation_id"
    )
    videos = _video_by_brief_id(video_links)
    animations = _animation_by_brief_id(animation_data)

    blocks: list[dict] = []
    cursor = 0
    for match in _RESOURCE_PLACEHOLDER_PATTERN.finditer(markdown):
        _append_markdown_block(blocks, markdown[cursor : match.start()])
        brief_id = match.group("id")
        if match.group("kind") == "video":
            blocks.append(
                _video_block(
                    brief_id, video_briefs.get(brief_id, {}), videos.get(brief_id)
                )
            )
        else:
            blocks.append(
                _animation_block(
                    brief_id,
                    animation_briefs.get(brief_id, {}),
                    animations.get(brief_id),
                )
            )
        cursor = match.end()
    _append_markdown_block(blocks, markdown[cursor:])

    return {
        "section_id": _clean_text(section_markdown.get("section_id")),
        "parent_section_id": section_markdown.get("parent_section_id"),
        "title": _clean_text(section_markdown.get("title")),
        "markdown": markdown,
        "blocks": blocks,
        "generated_at": _now_iso(),
    }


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


def _normalize_markdown_step_blocks(markdown: str) -> str:
    def ensure_table_header(body: str) -> str:
        lines = body.splitlines()
        for index, line in enumerate(lines):
            stripped = line.strip()
            if not stripped:
                continue
            if re.match(r"^\|\s*-{3,}", stripped):
                lines.insert(
                    index, "| 步骤 | 输入材料 | 具体动作 | 产出物 | 验收方式 |"
                )
            break
        return "\n".join(lines)

    heading_pattern = re.compile(r"^##\s+(.+?)\s*$", re.MULTILINE)
    matches = list(heading_pattern.finditer(markdown))
    for index, match in enumerate(matches):
        if not match.group(1).strip().startswith("步骤讲解"):
            continue
        start = match.end()
        end = matches[index + 1].start() if index + 1 < len(matches) else len(markdown)
        body = markdown[start:end].strip()
        if not body:
            return markdown

        cleaned_body = re.sub(
            r"^#{1,6}\s*(?=" + _STEP_MARKER_PATTERN.pattern + ")",
            "",
            body,
            flags=re.MULTILINE | re.IGNORECASE,
        )

        if _STEP_MARKER_PATTERN.search(cleaned_body):
            cleaned_body = ensure_table_header(cleaned_body)
            # 标题行之后要换行：正文已 strip，直接拼接会把第一步并进 "## 步骤讲解" 标题。
            return f"{markdown[:start]}\n\n{cleaned_body}\n\n{markdown[end:].lstrip()}"

        blocks = [
            block.strip()
            for block in re.split(r"\n\s*\n", cleaned_body)
            if block.strip()
        ]
        if not blocks:
            return markdown

        normalized_blocks: list[str] = []
        step_index = 1
        for block in blocks:
            if (
                block.startswith("```")
                or block.startswith("|")
                or block.startswith("<!--")
            ):
                normalized_blocks.append(block)
                continue
            cleaned_block = re.sub(r"^#{1,6}\s*", "", block).strip()
            normalized_blocks.append(
                f"{_chinese_step_label(step_index)}：{cleaned_block}"
            )
            step_index += 1

        normalized_body = ensure_table_header("\n\n".join(normalized_blocks))
        return f"{markdown[:start]}\n\n{normalized_body}\n\n{markdown[end:].lstrip()}"
    return markdown


def _normalize_markdown_animation_briefs(
    section: dict, animation_briefs: object
) -> list[dict]:
    normalized: list[dict] = []
    if isinstance(animation_briefs, list):
        for brief in animation_briefs:
            if hasattr(brief, "model_dump"):
                brief_data = brief.model_dump()
            elif isinstance(brief, dict):
                brief_data = dict(brief)
            else:
                continue
            animation_id = _clean_text(brief_data.get("animation_id"))
            title = _clean_text(brief_data.get("title"))
            concept = _clean_text(brief_data.get("concept"))
            target_markdown_heading = _clean_text(
                brief_data.get("target_markdown_heading")
            )
            target_paragraph_summary = _clean_text(
                brief_data.get("target_paragraph_summary")
            )
            simulation_type = _clean_text(brief_data.get("simulation_type"))
            visual_model = brief_data.get("visual_model")
            timeline = brief_data.get("timeline")
            layout = _clean_text(brief_data.get("layout"))
            interaction = _clean_text(brief_data.get("interaction"))
            success_check = brief_data.get("success_check")
            if (
                not animation_id
                or not title
                or not target_markdown_heading
                or not target_paragraph_summary
                or not concept
                or not simulation_type
                or not isinstance(visual_model, dict)
                or not isinstance(timeline, list)
                or not timeline
                or not layout
                or not interaction
                or not success_check
            ):
                if animation_id and title and concept:
                    visual_elements = _text_items(brief_data.get("visual_elements"))
                    if not visual_elements:
                        visual_elements = [title, "输入材料", "验收证据"]
                    for fallback_element in (title, "输入材料", "处理步骤", "验收证据"):
                        if len(visual_elements) >= 3:
                            break
                        if fallback_element and fallback_element not in visual_elements:
                            visual_elements.append(fallback_element)
                    normalized.append(
                        {
                            "animation_id": animation_id,
                            "title": title,
                            "target_markdown_heading": "步骤讲解",
                            "target_paragraph_summary": f"展示「{title}」服务的正文步骤。",
                            "concept": concept,
                            "simulation_type": "concept_process_flow",
                            "visual_elements": visual_elements,
                            "visual_model": {
                                "entities": [
                                    {
                                        "id": f"entity_{index}",
                                        "kind": "concept",
                                        "label": element,
                                    }
                                    for index, element in enumerate(
                                        visual_elements, start=1
                                    )
                                ],
                                "relations": [
                                    {
                                        "from": f"entity_{index}",
                                        "to": f"entity_{index + 1}",
                                        "kind": "flows_to",
                                    }
                                    for index in range(1, len(visual_elements))
                                ],
                            },
                            "timeline": [
                                {
                                    "step": index,
                                    "action": "show",
                                    "target": f"entity_{index}",
                                }
                                for index, _element in enumerate(
                                    visual_elements, start=1
                                )
                            ],
                            "layout": _clean_text(brief_data.get("layout"))
                            or "从左到右排列关键状态节点。",
                            "motion": _clean_text(brief_data.get("motion"))
                            or "关键节点依次通过 opacity 淡入，并只用 transform 表现轻微位移。",
                            "interaction": _clean_text(brief_data.get("interaction"))
                            or "点击节点显示对应的正文段落依据。",
                            "success_check": _text_items(success_check)
                            or [f"DOM 中包含 {item}" for item in visual_elements[:3]],
                            "placement_hint": _clean_text(
                                brief_data.get("placement_hint")
                            ),
                        }
                    )
                continue
            visual_elements = _text_items(brief_data.get("visual_elements"))
            normalized.append(
                {
                    "animation_id": animation_id,
                    "title": title,
                    "target_markdown_heading": target_markdown_heading,
                    "target_paragraph_summary": target_paragraph_summary,
                    "concept": concept,
                    "simulation_type": simulation_type,
                    "visual_elements": visual_elements,
                    "visual_model": visual_model,
                    "timeline": timeline,
                    "layout": layout,
                    "motion": _clean_text(brief_data.get("motion")),
                    "interaction": interaction,
                    "success_check": success_check,
                    "placement_hint": _clean_text(brief_data.get("placement_hint")),
                }
            )

    if normalized:
        return normalized

    return _generated_markdown_animation_briefs(section)


def _generated_markdown_animation_briefs(section: dict) -> list[dict]:
    title = (
        _clean_text(section.get("title"))
        or _clean_text(section.get("section_id"))
        or "本节"
    )
    source_titles = _text_items(section.get("source_section_titles"))
    knowledge_points = _text_items(section.get("key_knowledge_points"))
    joined_terms = "".join([title, *source_titles, *knowledge_points])
    if "链表" in joined_terms:
        return [
            {
                "animation_id": "anim_1",
                "title": f"{title}节点指针串联动画",
                "target_markdown_heading": "核心概念",
                "target_paragraph_summary": "解释单链表节点由 data 和 next 组成，next 指向下一个节点。",
                "concept": f"展示「{title}」中节点通过 next 指针串联，头指针指向首节点，尾节点 next 指向 None 的结构。",
                "simulation_type": "data_structure_linked_list",
                "visual_elements": [
                    "头指针",
                    "节点(data,next)",
                    "next 指针",
                    "尾节点 None",
                ],
                "visual_model": {
                    "entities": [
                        {"id": "head", "kind": "pointer", "label": "head"},
                        {"id": "node_1", "kind": "node", "fields": ["data", "next"]},
                        {"id": "node_2", "kind": "node", "fields": ["data", "next"]},
                        {"id": "none", "kind": "terminal", "label": "None"},
                    ],
                    "relations": [
                        {"from": "head", "to": "node_1", "kind": "points_to"},
                        {
                            "from": "node_1.next",
                            "to": "node_2",
                            "kind": "points_to",
                        },
                        {
                            "from": "node_2.next",
                            "to": "none",
                            "kind": "points_to",
                        },
                    ],
                },
                "timeline": [
                    {"step": 1, "action": "show", "target": "head"},
                    {"step": 2, "action": "show", "target": "node_1"},
                    {"step": 3, "action": "show", "target": "node_2"},
                    {"step": 4, "action": "connect", "from": "head", "to": "node_1"},
                    {
                        "step": 5,
                        "action": "connect",
                        "from": "node_1.next",
                        "to": "node_2",
                    },
                    {
                        "step": 6,
                        "action": "connect",
                        "from": "node_2.next",
                        "to": "none",
                    },
                ],
                "layout": "横向链式结构，head 在左侧，两个节点居中，None 在右侧。",
                "motion": "头指针先出现，节点依次通过 transform 从左到右进入，next 指针连线按顺序绘制，尾节点 None 最后淡入。",
                "interaction": "点击步骤按钮依次高亮 head、节点和 next 指针连线。",
                "success_check": [
                    "DOM 中包含 head",
                    "DOM 中包含 data",
                    "DOM 中包含 next",
                    "DOM 中包含 None",
                ],
                "placement_hint": "步骤讲解中第一次解释节点指针关系之后。",
            }
        ]
    visual_elements = source_titles[:3] or knowledge_points[:3] or [title]
    for fallback_element in (title, "输入材料", "处理步骤", "验收证据"):
        if len(visual_elements) >= 3:
            break
        if fallback_element and fallback_element not in visual_elements:
            visual_elements.append(fallback_element)
    primary = visual_elements[0] if visual_elements else title
    visual_text = "、".join(visual_elements)
    return [
        {
            "animation_id": "anim_1",
            "title": f"{primary}流程动画",
            "target_markdown_heading": "步骤讲解",
            "target_paragraph_summary": f"展示「{title}」如何从输入材料推进到验收证据。",
            "concept": f"展示「{title}」如何围绕{visual_text}从输入材料、处理步骤推进到验收证据。",
            "simulation_type": "concept_process_flow",
            "visual_elements": visual_elements,
            "visual_model": {
                "entities": [
                    {"id": f"entity_{index}", "kind": "concept", "label": element}
                    for index, element in enumerate(visual_elements, start=1)
                ],
                "relations": [
                    {
                        "from": f"entity_{index}",
                        "to": f"entity_{index + 1}",
                        "kind": "flows_to",
                    }
                    for index in range(1, len(visual_elements))
                ],
            },
            "timeline": [
                {"step": index, "action": "show", "target": f"entity_{index}"}
                for index, _element in enumerate(visual_elements, start=1)
            ],
            "layout": "从左到右排列关键状态节点。",
            "motion": "关键节点依次通过 opacity 淡入，并只用 transform 表现轻微位移。",
            "interaction": "点击节点显示对应的正文段落依据。",
            "success_check": [
                f"DOM 中包含 {element}" for element in visual_elements[:3]
            ]
            or [f"DOM 中包含 {title}"],
            "placement_hint": "练习任务之前。",
        }
    ]
