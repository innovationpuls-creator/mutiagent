"""视频与动画规划（brief）的归一化。

正式流程里规划由文档智能体随正文提交；这里只整理字段，并在缺少规划时按小节自己的
标题和知识点给出一份通用规划，不针对任何学科。
"""

from __future__ import annotations

from app.orchestration.agents.course_resources.common import _clean_text, _text_items

_FALLBACK_ELEMENTS = ("输入材料", "处理步骤", "验收证据")
_VIDEO_TEXT_KEYS = (
    "video_id",
    "title",
    "target_markdown_heading",
    "target_paragraph_summary",
    "purpose",
)
_ANIMATION_TEXT_KEYS = (
    "animation_id",
    "title",
    "target_markdown_heading",
    "target_paragraph_summary",
    "concept",
    "simulation_type",
    "layout",
    "interaction",
)


def _brief_dicts(briefs: object) -> list[dict]:
    if not isinstance(briefs, list):
        return []
    return [
        brief.model_dump() if hasattr(brief, "model_dump") else dict(brief)
        for brief in briefs
        if hasattr(brief, "model_dump") or isinstance(brief, dict)
    ]


def _section_name(section: dict) -> str:
    return (
        _clean_text(section.get("title"))
        or _clean_text(section.get("section_id"))
        or "本节"
    )


def _focus_terms(section: dict) -> list[str]:
    return (
        _text_items(section.get("source_section_titles"))[:3]
        or _text_items(section.get("key_knowledge_points"))[:3]
        or [_section_name(section)]
    )


def _normalize_markdown_video_briefs(section: dict, video_briefs: object) -> list[dict]:
    normalized: list[dict] = []
    for brief in _brief_dicts(video_briefs):
        value: dict = {key: _clean_text(brief.get(key)) for key in _VIDEO_TEXT_KEYS}
        value["search_terms"] = _text_items(brief.get("search_terms"))
        if all(value.values()) and len(value["search_terms"]) >= 3:
            normalized.append(value)
    return normalized or _generated_markdown_video_briefs(section)


def _with_fallback_elements(elements: list[str], title: str) -> list[str]:
    filled = list(elements)
    for element in (title, *_FALLBACK_ELEMENTS):
        if len(filled) >= 3:
            break
        if element and element not in filled:
            filled.append(element)
    return filled


def _process_flow_plan(elements: list[str]) -> dict:
    """按顺序逐个出现的通用画面。"""
    return {
        "simulation_type": "concept_process_flow",
        "visual_elements": elements,
        "visual_model": {
            "entities": [
                {"id": f"entity_{index}", "kind": "concept", "label": element}
                for index, element in enumerate(elements, start=1)
            ],
            "relations": [
                {
                    "from": f"entity_{index}",
                    "to": f"entity_{index + 1}",
                    "kind": "flows_to",
                }
                for index in range(1, len(elements))
            ],
        },
        "timeline": [
            {"step": index, "action": "show", "target": f"entity_{index}"}
            for index in range(1, len(elements) + 1)
        ],
        "layout": "从左到右排列关键状态节点。",
        "motion": "关键节点依次通过 opacity 淡入，并只用 transform 表现轻微位移。",
        "interaction": "点击节点显示对应的正文段落依据。",
        "success_check": [f"DOM 中包含 {element}" for element in elements[:3]],
    }


def _complete_partial_brief(brief: dict) -> dict | None:
    """只有标题和概念的规划：保留它们，其余用通用画面补齐。"""
    animation_id = _clean_text(brief.get("animation_id"))
    title = _clean_text(brief.get("title"))
    concept = _clean_text(brief.get("concept"))
    if not animation_id or not title or not concept:
        return None
    plan = _process_flow_plan(
        _with_fallback_elements(_text_items(brief.get("visual_elements")), title)
    )
    written = {
        key: text
        for key in ("layout", "motion", "interaction")
        if (text := _clean_text(brief.get(key)))
    }
    if checks := _text_items(brief.get("success_check")):
        written["success_check"] = checks
    return {
        "animation_id": animation_id,
        "title": title,
        "target_markdown_heading": "步骤讲解",
        "target_paragraph_summary": f"展示「{title}」服务的正文步骤。",
        "concept": concept,
        **plan,
        **written,
        "placement_hint": _clean_text(brief.get("placement_hint")),
    }


def _normalize_animation_brief(brief: dict) -> dict | None:
    value: dict = {key: _clean_text(brief.get(key)) for key in _ANIMATION_TEXT_KEYS}
    visual_model = brief.get("visual_model")
    timeline = brief.get("timeline")
    success_check = brief.get("success_check")
    complete = (
        all(value.values())
        and isinstance(visual_model, dict)
        and isinstance(timeline, list)
        and timeline
        and success_check
    )
    if not complete:
        return _complete_partial_brief(brief)
    return {
        **value,
        "visual_elements": _text_items(brief.get("visual_elements")),
        "visual_model": visual_model,
        "timeline": timeline,
        "motion": _clean_text(brief.get("motion")),
        "success_check": success_check,
        "placement_hint": _clean_text(brief.get("placement_hint")),
    }


def _normalize_markdown_animation_briefs(
    section: dict, animation_briefs: object
) -> list[dict]:
    normalized = [
        value
        for brief in _brief_dicts(animation_briefs)
        if (value := _normalize_animation_brief(brief))
    ]
    return normalized or _generated_markdown_animation_briefs(section)


def _generated_markdown_video_briefs(section: dict) -> list[dict]:
    title = _section_name(section)
    focus_terms = _focus_terms(section)
    focus = "、".join(focus_terms)
    return [
        {
            "video_id": "video_1",
            "title": f"{focus_terms[0]}专项讲解视频",
            "target_markdown_heading": "核心概念",
            "target_paragraph_summary": (
                f"解释「{title}」中{focus}的关键概念与练习任务关系。"
            ),
            "search_terms": [*focus_terms, title, "教学讲解", "实践任务"][:3],
            "purpose": (
                f"帮助学习者围绕「{title}」理解{focus}，并把本节内容落到可验收任务。"
            ),
        }
    ]


def _generated_markdown_animation_briefs(section: dict) -> list[dict]:
    title = _section_name(section)
    elements = _with_fallback_elements(_focus_terms(section), title)
    return [
        {
            "animation_id": "anim_1",
            "title": f"{elements[0]}流程动画",
            "target_markdown_heading": "步骤讲解",
            "target_paragraph_summary": f"按顺序展示「{title}」的关键内容。",
            "concept": f"展示「{title}」中{'、'.join(elements)}的先后与联系。",
            **_process_flow_plan(elements),
            "placement_hint": "练习任务之前。",
        }
    ]
