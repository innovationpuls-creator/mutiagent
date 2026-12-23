# ruff: noqa: C901, E501
from __future__ import annotations

import json
import re

from sqlmodel import Session

from app.database import get_engine
from app.orchestration.agents.course_resources.briefs import (
    _generated_markdown_animation_briefs,
    _generated_markdown_video_briefs,
    _normalize_markdown_animation_briefs,
    _normalize_markdown_video_briefs,
)
from app.orchestration.agents.course_resources.common import (
    _MARKDOWN_HEADING_ALIASES,
    _REQUIRED_MARKDOWN_HEADING_TITLES,
    _RESOURCE_PLACEHOLDER_PATTERN,
    _clean_text,
    _extract_brief_ids_from_markdown,
    _parent_section,
    _plain_markdown_text,
    _profile_summary_for_prompt,
    _resource_context,
    _rewrite_resource_placeholders,
    _text_items,
)
from app.orchestration.agents.course_resources.markdown_headings import (
    SOURCE_HEADING,
    has_code_block,
    has_unclosed_code_block,
    merge_extra_sections,
    normalize_required_headings,
    prose_lines,
    scan_lines,
    section_headings,
    unwrap_document,
)
from app.orchestration.agents.course_resources.markdown_prompts import (
    markdown_instruction,
)
from app.orchestration.agents.course_resources.markdown_steps import (
    STEP_STRUCTURE_ISSUE,
    _normalize_markdown_step_blocks,
    has_followable_steps,
)
from app.orchestration.source_mode import (
    GENERAL,
    GENERAL_SOURCE_NOTE,
    fabricated_citation,
    source_mode_of,
)
from app.orchestration.state import OrchestrationState

UNCLOSED_CODE_BLOCK_ISSUE = (
    "有代码块没有闭合：每个 ``` 或 ~~~ 开头都要有单独一行、同样符号的结尾。"
)
_GENERIC_VIDEO_PURPOSES = {"帮助理解本节内容", "辅助理解本节内容"}
_GENERIC_ANIMATION_TEXTS = {"流程动画", "教学动画", "理解本节内容"}


def _section_source_footer(section: dict) -> str:
    if source_mode_of(section) == GENERAL:
        return f"## 来源\n- {GENERAL_SOURCE_NOTE}"
    textbook_title = _clean_text(section.get("source_textbook_title"))
    section_ids = _text_items(section.get("source_section_ids"))
    section_titles = _text_items(section.get("source_section_titles"))
    if not textbook_title and not section_ids and not section_titles:
        return ""

    source_name = f"《{textbook_title}》" if textbook_title else "绑定教材"
    section_parts: list[str] = []
    for index, section_id in enumerate(section_ids):
        title = section_titles[index] if index < len(section_titles) else ""
        section_parts.append(f"{section_id} {title}".strip())
    if not section_parts:
        section_parts = section_titles
    section_text = "、".join(section_parts) if section_parts else "当前小节绑定内容"
    return f"## 来源\n- {source_name}：{section_text}。"


def _section_needs_source(section: dict) -> bool:
    return source_mode_of(section) == GENERAL or bool(
        _clean_text(section.get("source_textbook_id"))
        or _clean_text(section.get("source_textbook_title"))
        or _text_items(section.get("source_section_ids"))
        or _text_items(section.get("source_section_titles"))
    )


def _source_references_for_section(section: dict) -> list[dict]:
    textbook_id = _clean_text(section.get("source_textbook_id"))
    textbook_title = _clean_text(section.get("source_textbook_title"))
    section_ids = _text_items(section.get("source_section_ids"))
    section_titles = _text_items(section.get("source_section_titles"))
    content_chars = int(section.get("source_content_chars") or 0)
    if not textbook_id and not textbook_title and not section_ids:
        return []

    references: list[dict] = []
    for index, section_id in enumerate(section_ids or [""]):
        section_title = section_titles[index] if index < len(section_titles) else ""
        references.append(
            {
                "textbook_id": textbook_id,
                "textbook_title": textbook_title,
                "section_id": section_id,
                "section_title": section_title,
                "evidence_summary": (
                    f"依据教材《{textbook_title}》中 {section_id} {section_title} 的正文内容生成。"
                ).strip(),
                "content_char_count": content_chars,
            }
        )
    return references


def _ensure_section_source_footer(markdown: str, section: dict) -> str:
    text = _clean_text(markdown)
    if not text or not _section_needs_source(section):
        return text
    if any(heading.title == SOURCE_HEADING for heading in section_headings(text)):
        return text
    footer = _section_source_footer(section)
    if not footer:
        return text
    return f"{text.rstrip()}\n\n{footer}"


def _markdown_teaching_depth_issue(markdown: str, section: dict) -> str | None:
    steps_body = _markdown_section_body(markdown, "步骤讲解")
    check_body = _markdown_section_body(markdown, "检查标准")

    if not has_followable_steps(steps_body):
        return f"Markdown 教学支架不足：{STEP_STRUCTURE_ISSUE}"
    check_items = re.findall(r"^\s*-\s+\[\s*[ xX]?\s*\]", check_body, re.MULTILINE)
    if len(check_items) < 4:
        return "Markdown 教学深度不足：检查标准少于 4 条。"
    return None


def _markdown_quality_issue(
    markdown: str,
    section: dict,
    video_briefs: object,
    animation_briefs: object,
) -> str | None:
    text = _clean_text(markdown)
    if has_unclosed_code_block(text):
        return f"Markdown {UNCLOSED_CODE_BLOCK_ISSUE}"
    if any(re.match(r"#{1,6} .*?#{2,6} ", line) for line in prose_lines(text)):
        return (
            "Markdown 标题与下一级标题粘连在同一行（如“## 步骤讲解### 步骤一”），"
            "请在每个标题后换行再写内容。"
        )
    titles = [heading.title for heading in section_headings(text)]
    missing_headings = [
        f"## {required}"
        for required in _REQUIRED_MARKDOWN_HEADING_TITLES
        if not any(title.startswith(required) for title in titles)
    ]
    if missing_headings:
        return f"Markdown 缺少必备章节：{', '.join(missing_headings)}。"
    teaching_depth_issue = _markdown_teaching_depth_issue(text, section)
    if teaching_depth_issue:
        return teaching_depth_issue
    title = _clean_text(section.get("title"))
    description = _clean_text(section.get("description"))
    knowledge_points = _text_items(section.get("key_knowledge_points"))
    required_terms = [item for item in [title, description, *knowledge_points] if item]
    if required_terms and not any(term in text for term in required_terms):
        return "Markdown 未绑定目标小节内容。"

    video_ids = _extract_brief_ids_from_markdown(text, "video")
    animation_ids = _extract_brief_ids_from_markdown(text, "animation")
    expected_video_ids = {
        _clean_text(brief.get("video_id"))
        for brief in video_briefs
        if isinstance(brief, dict) and _clean_text(brief.get("video_id"))
    }
    expected_animation_ids = {
        _clean_text(brief.get("animation_id"))
        for brief in animation_briefs
        if isinstance(brief, dict) and _clean_text(brief.get("animation_id"))
    }
    if not video_ids or set(video_ids) != expected_video_ids:
        return "Markdown 视频占位符与 brief 不一致。"
    if not animation_ids or set(animation_ids) != expected_animation_ids:
        return "Markdown 动画占位符与 brief 不一致。"
    if _section_needs_source(section) and not _markdown_section_body(text, "来源"):
        return "Markdown 缺少来源说明。"
    if source_mode_of(section) == GENERAL and (citation := fabricated_citation(text)):
        return f"本节没有绑定教材，不能写「{citation}」，请改成直接讲内容。"
    resource_briefs_issue = _markdown_resource_briefs_issue(
        text, video_briefs, animation_briefs
    )
    if resource_briefs_issue:
        return resource_briefs_issue
    return None


def _markdown_resource_briefs_issue(
    markdown: str,
    video_briefs: object,
    animation_briefs: object,
) -> str | None:
    # 多写的二级标题会降为三级并入前一段，规划仍可以指向它。
    headings = {
        match[1]
        for line in prose_lines(markdown)
        if (match := re.match(r"#{2,3}\s+(\S.*?)\s*$", line))
    }
    if not isinstance(video_briefs, list) or not isinstance(animation_briefs, list):
        return "Markdown resource briefs are too generic."
    if _legacy_or_partial_resource_briefs(video_briefs, animation_briefs):
        return None

    for brief in video_briefs:
        if not isinstance(brief, dict):
            return "Markdown resource briefs are too generic."
        target_heading = _clean_text(brief.get("target_markdown_heading"))
        search_terms = _text_items(brief.get("search_terms"))
        purpose = _clean_text(brief.get("purpose"))
        if (
            not target_heading
            or not _brief_heading_matches(headings, target_heading)
            or not _clean_text(brief.get("target_paragraph_summary"))
            or len(search_terms) < 3
            or purpose in _GENERIC_VIDEO_PURPOSES
        ):
            return "Markdown resource briefs are too generic."

    for brief in animation_briefs:
        if not isinstance(brief, dict):
            return "Markdown resource briefs are too generic."
        target_heading = _clean_text(brief.get("target_markdown_heading"))
        visual_model = brief.get("visual_model")
        visual_entities = (
            visual_model.get("entities") if isinstance(visual_model, dict) else None
        )
        timeline = brief.get("timeline")
        if (
            not target_heading
            or not _brief_heading_matches(headings, target_heading)
            or not _clean_text(brief.get("target_paragraph_summary"))
            or _clean_text(brief.get("title")) in _GENERIC_ANIMATION_TEXTS
            or _clean_text(brief.get("concept")) in _GENERIC_ANIMATION_TEXTS
            or not _clean_text(brief.get("simulation_type"))
            or not isinstance(visual_entities, list)
            or len(visual_entities) < 2
            or not isinstance(timeline, list)
            or not timeline
            or not _clean_text(brief.get("success_check"))
        ):
            return "Markdown resource briefs are too generic."
    return None


def _legacy_or_partial_resource_briefs(
    video_briefs: list[object],
    animation_briefs: list[object],
) -> bool:
    if not video_briefs or not animation_briefs:
        return False
    return all(
        isinstance(brief, dict)
        and not _clean_text(brief.get("target_markdown_heading"))
        and not _clean_text(brief.get("target_paragraph_summary"))
        and not _text_items(brief.get("search_terms"))
        and _clean_text(brief.get("purpose")) not in _GENERIC_VIDEO_PURPOSES
        and _clean_text(brief.get("video_id"))
        for brief in video_briefs
    ) and all(
        isinstance(brief, dict)
        and not _clean_text(brief.get("target_markdown_heading"))
        and not _clean_text(brief.get("target_paragraph_summary"))
        and not _clean_text(brief.get("simulation_type"))
        and not isinstance(brief.get("visual_model"), dict)
        and not isinstance(brief.get("timeline"), list)
        and _clean_text(brief.get("title")) not in _GENERIC_ANIMATION_TEXTS
        and _clean_text(brief.get("concept")) not in _GENERIC_ANIMATION_TEXTS
        and _clean_text(brief.get("animation_id"))
        for brief in animation_briefs
    )


def _brief_heading_matches(headings: set[str], target_heading: str) -> bool:
    return any(
        heading == target_heading or heading.startswith(target_heading)
        for heading in headings
    )


def _markdown_section_body(markdown: str, heading: str) -> str:
    found = section_headings(markdown)
    for index, item in enumerate(found):
        if item.title.startswith(heading):
            start = item.end
            end = found[index + 1].start if index + 1 < len(found) else len(markdown)
            body = markdown[start:end].strip()
            # 剥离内容开头可能与当前小节标题同名的冗余行
            while True:
                lines = body.splitlines()
                if not lines:
                    break
                first_line = lines[0].strip()
                # 去除 #、*、_、空格等标记符号
                cleaned_line = re.sub(
                    r"^(?:#{1,6}\s+|\*+|_+)\s*", "", first_line
                ).strip()
                # 去除尾部可能存在的 :、：、*、_ 等
                cleaned_line = re.sub(
                    r"\s*(?:\*+|_+|：|:).*$", "", cleaned_line
                ).strip()
                if cleaned_line == heading:
                    body = "\n".join(lines[1:]).strip()
                else:
                    break
            return body
    return ""


def _compose_llm_section_markdown(
    markdown_data: dict,
    section: dict,
    section_bodies: dict[str, str],
) -> dict:
    normalized = dict(markdown_data)
    video_briefs = _normalize_markdown_video_briefs(
        section, normalized.get("video_briefs")
    )
    animation_briefs = _normalize_markdown_animation_briefs(
        section, normalized.get("animation_briefs")
    )
    if not video_briefs or not animation_briefs:
        return normalized

    section_id = _clean_text(section.get("section_id"))
    title = _clean_text(section.get("title")) or _clean_text(normalized.get("title"))
    blocks = [f"# {section_id} {title}"]
    for heading in ("学习目标", "核心概念", "步骤讲解"):
        blocks.append(f"## {heading}\n{_clean_text(section_bodies.get(heading))}")
    for brief in video_briefs:
        blocks.append(f"<!-- video:id={brief['video_id']} -->")
    blocks.append(f"## 练习任务\n{_clean_text(section_bodies.get('练习任务'))}")
    for brief in animation_briefs:
        blocks.append(f"<!-- animation:id={brief['animation_id']} -->")
    blocks.append(
        f"## 检查标准\n{_normalize_checklist_body(section_bodies.get('检查标准'))}"
    )
    source_footer = _section_source_footer(section)
    if source_footer:
        blocks.append(source_footer)

    normalized.update(
        {
            "section_id": section_id,
            "parent_section_id": section.get("parent_section_id"),
            "title": title,
            "markdown": "\n\n".join(block for block in blocks if block.strip()),
            "video_briefs": video_briefs,
            "animation_briefs": animation_briefs,
        }
    )
    return normalized


def _markdown_data_from_full_document(raw_output: object, section: dict) -> dict:
    markdown_data = _generated_markdown_seed_data(section)
    text = _clean_text(
        raw_output.content if hasattr(raw_output, "content") else raw_output
    )
    if not text:
        return markdown_data

    from app.orchestration.agents.course_resources.common import (
        _extract_json_object_text,
    )

    json_text = _extract_json_object_text(text)
    if json_text:
        try:
            payload = json.loads(json_text)
        except json.JSONDecodeError:
            payload = {}
        if isinstance(payload, dict):
            markdown_text = _clean_text(payload.get("markdown"))
            if markdown_text:
                markdown_data["markdown"] = markdown_text
                if "video_briefs" in payload:
                    markdown_data["video_briefs"] = payload.get("video_briefs")
                if "animation_briefs" in payload:
                    markdown_data["animation_briefs"] = payload.get("animation_briefs")
                return markdown_data
    elif text.startswith("{") and text.endswith("}"):
        return markdown_data

    markdown_data["markdown"] = _clean_text(unwrap_document(_plain_markdown_text(text)))
    return markdown_data


def _normalize_checklist_body(body: object) -> str:
    text = _clean_text(_plain_markdown_text(_clean_text(body)))
    if not text:
        return ""
    if re.search(r"^\s*-\s+\[\s*[ xX]?\s*\]", text, re.MULTILINE):
        return text
    # 清单没写勾选框时只改写清单本身；后面的小标题和并入的内容原样保留。
    split = next(
        (
            line.start
            for line in scan_lines(text)
            if line.start and not line.fenced and re.match(r"#{3,6}\s", line.text)
        ),
        None,
    )
    if split is not None:
        checklist = _checklist_items(text[:split])
        if len(checklist) >= 4:
            return "\n".join(checklist) + f"\n\n{text[split:]}"
    # 代码块不能逐行改成清单，原样留给质量检查退回。
    if has_code_block(text):
        return text
    return "\n".join(_checklist_items(text))


def _checklist_items(text: str) -> list[str]:
    lines = [
        line.strip()
        for line in text.splitlines()
        if line.strip() and not line.strip().startswith("##")
    ]
    if len(lines) < 4:
        lines = [
            part.strip()
            for part in re.split(r"[。；;]\s*", text)
            if part.strip() and not part.strip().startswith("##")
        ]
    cleaned_items: list[str] = []
    for line in lines:
        item = re.sub(
            r"^\s*(?:[-*+]\s+|\d+[.、]\s*|[（(]?\d+[）)]\s*)", "", line
        ).strip()
        item = re.sub(r"^\[\s*[ xX]?\]\s*", "", item).strip()
        if item:
            cleaned_items.append(item)
    return [f"- [ ] {item}" for item in cleaned_items]


def _markdown_section_body_issue(heading: str, body: str) -> str | None:
    body = _RESOURCE_PLACEHOLDER_PATTERN.sub("", _clean_text(body))
    text = (
        _normalize_checklist_body(body) if heading == "检查标准" else _clean_text(body)
    )
    if not text:
        return f"{heading}正文为空。"
    if has_unclosed_code_block(text):
        return f"{heading}{UNCLOSED_CODE_BLOCK_ISSUE}"
    if heading == "步骤讲解" and not has_followable_steps(text):
        return STEP_STRUCTURE_ISSUE
    if heading == "检查标准":
        check_items = re.findall(r"^\s*-\s+\[\s*[ xX]?\s*\]", text, re.MULTILINE)
        if len(check_items) < 4:
            return "检查标准少于 4 条。"
    return None


def _submitted_video_brief_issue(brief: dict) -> str:
    missing = [
        key
        for key in (
            "video_id",
            "title",
            "target_markdown_heading",
            "target_paragraph_summary",
            "purpose",
        )
        if not _clean_text(brief.get(key))
    ]
    if len(_text_items(brief.get("search_terms"))) < 3:
        missing.append("search_terms（至少 3 个中文检索词）")
    return f"video_briefs 缺少 {'、'.join(missing)}" if missing else ""


def _submitted_animation_brief_issue(brief: dict) -> str:
    missing = [
        key
        for key in (
            "animation_id",
            "title",
            "concept",
            "target_markdown_heading",
            "target_paragraph_summary",
            "simulation_type",
            "layout",
            "interaction",
        )
        if not _clean_text(brief.get(key))
    ]
    model = brief.get("visual_model")
    entities = model.get("entities") if isinstance(model, dict) else None
    relations = model.get("relations") if isinstance(model, dict) else None
    if not isinstance(entities, list) or len(entities) < 2:
        missing.append("visual_model.entities（至少 2 个本节真实出现的对象）")
    if not isinstance(relations, list) or not relations:
        missing.append("visual_model.relations")
    timeline = brief.get("timeline")
    if not isinstance(timeline, list) or len(timeline) < 2:
        missing.append("timeline（至少 2 步状态变化）")
    if not _text_items(brief.get("success_check")):
        missing.append("success_check")
    return f"animation_briefs 缺少 {'、'.join(missing)}" if missing else ""


def _submitted_brief_issues(video_briefs: list, animation_briefs: list) -> list[str]:
    """模型提交的视频 / 动画规划是否可用；不可用时由模型修正，而不是换成模板。"""
    issues: list[str] = []
    videos = [brief for brief in video_briefs if isinstance(brief, dict)]
    animations = [brief for brief in animation_briefs if isinstance(brief, dict)]
    if not videos:
        issues.append("缺少 video_briefs：请规划 1 个讲解视频（含中文检索词）")
    if not animations:
        issues.append("缺少 animation_briefs：请规划 1 个展示本节结构或状态变化的动画")
    issues += [
        issue for brief in videos if (issue := _submitted_video_brief_issue(brief))
    ]
    issues += [
        issue
        for brief in animations
        if (issue := _submitted_animation_brief_issue(brief))
    ]
    return issues


def _generated_markdown_seed_data(section: dict) -> dict:
    section_id = _clean_text(section.get("section_id"))
    title = _clean_text(section.get("title")) or section_id
    return {
        "section_id": section_id,
        "parent_section_id": section.get("parent_section_id"),
        "title": title,
        "markdown": "",
        "source_references": _source_references_for_section(section),
        "video_briefs": _generated_markdown_video_briefs(section),
        "animation_briefs": _generated_markdown_animation_briefs(section),
    }


def _normalize_markdown_resources(markdown_data: dict, section: dict) -> dict:
    normalized = dict(markdown_data)
    markdown = _clean_text(normalized.get("markdown"))
    if not markdown:
        return normalized

    video_briefs = _normalize_markdown_video_briefs(
        section, normalized.get("video_briefs")
    )
    animation_briefs = _normalize_markdown_animation_briefs(
        section, normalized.get("animation_briefs")
    )
    markdown = normalize_required_headings(markdown, _MARKDOWN_HEADING_ALIASES)
    markdown = merge_extra_sections(markdown, _REQUIRED_MARKDOWN_HEADING_TITLES)
    markdown = _normalize_markdown_step_blocks(markdown)
    markdown = _ensure_section_source_footer(markdown, section)
    markdown = _rewrite_resource_placeholders(
        markdown,
        "video",
        [brief["video_id"] for brief in video_briefs],
    )
    markdown = _rewrite_resource_placeholders(
        markdown,
        "animation",
        [brief["animation_id"] for brief in animation_briefs],
    )

    normalized["markdown"] = markdown
    source_references = normalized.get("source_references")
    if not isinstance(source_references, list) or not source_references:
        source_references = _source_references_for_section(section)
    normalized["source_references"] = source_references
    normalized["video_briefs"] = video_briefs
    normalized["animation_briefs"] = animation_briefs
    return normalized


def _markdown_expansion_input(
    state: OrchestrationState,
    outline: dict,
    section: dict,
    quality_issue: str,
    previous_markdown: str,
    expansion_section: str,
) -> str:
    context = _resource_context(state, outline, section)
    existing_section_lengths = {
        heading: len(_markdown_section_body(previous_markdown, heading))
        for heading in _REQUIRED_MARKDOWN_HEADING_TITLES
    }
    video_ids = _extract_brief_ids_from_markdown(previous_markdown, "video")
    animation_ids = _extract_brief_ids_from_markdown(previous_markdown, "animation")
    payload = {
        **context,
        "parent_section": _parent_section(outline, section),
        "target_section": section,
        "markdown_quality_issue": quality_issue,
        "markdown_expansion_section": expansion_section,
        "existing_section_lengths": existing_section_lengths,
        "existing_video_placeholder_ids": video_ids,
        "existing_animation_placeholder_ids": animation_ids,
    }
    query = (
        f"{markdown_instruction(section)}\n\n"
        f"输入：{json.dumps(payload, ensure_ascii=False, indent=2)}"
    )

    profile = state.get("profile")
    profile_summary = _profile_summary_for_prompt(profile)
    if profile_summary:
        query = f"{query}\n\n{profile_summary}"

    return query


def _score_generated_resources(user_id: str, outline: dict) -> None:
    from app.models import UserProfile
    from app.services.resource_quality_service import score_course_resources

    with Session(get_engine()) as quality_session:
        profile_row = quality_session.get(UserProfile, user_id)
        profile_data = (
            profile_row.profile_data
            if profile_row and isinstance(profile_row.profile_data, dict)
            else None
        )
        score_course_resources(
            quality_session,
            user_id,
            outline.get("course_id", ""),
            outline,
            profile_data,
        )
