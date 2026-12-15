# ruff: noqa: C901, E501
from __future__ import annotations

import html
import re

from app.orchestration.agents.course_resources.common import (
    _DISALLOWED_ANIMATION_COLOR_PATTERN,
    _clean_text,
    _contains_chinese,
    _normalize_markdown_animation_briefs,
    _parent_section,
    _resource_context,
    _resource_query_with_prompt_budget,
    _text_items,
)
from app.orchestration.state import OrchestrationState

_ENCODED_COLOR_TEXT_PATTERN = re.compile(
    r"&(?:oklch|rgba?|hsla?)\s*\([^)]*\)", re.IGNORECASE
)
_ANIMATION_COLOR_TOKEN_PATTERN = re.compile(r"(?i)\boklch\s*\(|var\(\s*--")


def _animation_resource_context(
    state: OrchestrationState,
    outline: dict,
    section: dict,
) -> dict:
    try:
        return _resource_context(state, outline, section)
    except ValueError:
        return _resource_context(
            state,
            outline,
            section,
            include_textbook_evidence=False,
        )


def _raw_animation_text(value: object) -> str:
    if value is None:
        return ""
    return str(value).strip()


_TEMPLATE_STAGE_STYLE = (
    "<style>"
    ".section-animation{padding:4px 2px;}"
    ".tpl-stage{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;}"
    ".tpl-entity{border:1.5px solid var(--stage-line);border-radius:12px;padding:14px 12px;"
    "background:var(--stage-paper);text-align:center;line-height:1.5;"
    "transition:transform .45s var(--stage-ease);}"
    ".tpl-entity strong{display:block;font-size:17px;font-weight:600;color:var(--stage-ink);}"
    ".tpl-entity small{display:block;margin-top:4px;color:var(--stage-ink-soft);font-size:13px;}"
    ".tpl-entity.is-focus{border-color:var(--stage-focus);background:var(--stage-focus-fill);transform:translateY(-3px);}"
    ".tpl-entity.is-focus strong{color:var(--stage-focus-text);}"
    ".tpl-relations{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px;padding:0;list-style:none;}"
    ".tpl-relation{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;"
    "background:var(--stage-reason-fill);color:var(--stage-reason);font-size:13px;}"
    ".tpl-relation svg{inline-size:22px;block-size:10px;overflow:visible;}"
    ".tpl-relation line{stroke:var(--stage-reason);stroke-width:1.5;}"
    "@media (prefers-reduced-motion: reduce) {"
    ".section-animation .node,.section-animation .connector,"
    ".section-animation [data-node],.section-animation [data-step]"
    "{opacity: 1 !important;transform: none !important;}}"
    "</style>"
)


def _template_entities(brief: dict | None, elements: list[str]) -> list[dict]:
    visual_model = brief.get("visual_model") if isinstance(brief, dict) else None
    entities = visual_model.get("entities") if isinstance(visual_model, dict) else None
    if isinstance(entities, list) and entities:
        return [dict(entity) for entity in entities if isinstance(entity, dict)]
    return [
        {"id": f"entity_{index}", "kind": "concept", "label": element}
        for index, element in enumerate(elements, start=1)
    ]


def _template_relations(brief: dict | None, entities: list[dict]) -> list[dict]:
    visual_model = brief.get("visual_model") if isinstance(brief, dict) else None
    relations = (
        visual_model.get("relations") if isinstance(visual_model, dict) else None
    )
    if isinstance(relations, list) and relations:
        return [relation for relation in relations if isinstance(relation, dict)]
    return [
        {
            "from": _clean_text(entities[index].get("id")),
            "to": _clean_text(entities[index + 1].get("id")),
            "kind": "接着",
        }
        for index in range(len(entities) - 1)
    ]


def _template_timeline(brief: dict | None, entities: list[dict]) -> list[dict]:
    timeline = brief.get("timeline") if isinstance(brief, dict) else None
    if isinstance(timeline, list) and timeline:
        return [item for item in timeline if isinstance(item, dict)]
    return [
        {
            "target": _clean_text(entity.get("id")),
            "caption": _clean_text(entity.get("label")),
        }
        for entity in entities
    ]


def _template_scene(
    entities: list[dict], relations: list[dict], timeline: list[dict]
) -> str:
    """Entities enter on the step that first names them and are the focus on the steps
    that target them; relations enter once both ends are on stage."""
    targets = [_clean_text(item.get("target")) for item in timeline]
    first_step: dict[str, int] = {}
    for index, entity in enumerate(entities, start=1):
        entity_id = _clean_text(entity.get("id")) or f"entity_{index}"
        entity["id"] = entity_id
        steps = [
            step for step, target in enumerate(targets, start=1) if target == entity_id
        ]
        first_step[entity_id] = steps[0] if steps else 1
        entity["_focus"] = ",".join(str(step) for step in steps)
    cards = "".join(
        f'<div class="tpl-entity node" data-node="true" data-entity="{html.escape(entity["id"])}"'
        f' data-show="{first_step[entity["id"]]}-"'
        + (f' data-focus="{entity["_focus"]}"' if entity["_focus"] else "")
        + f"><strong>{html.escape(_clean_text(entity.get('label')) or entity['id'])}</strong>"
        f"<small>{html.escape(_clean_text(entity.get('kind')))}</small></div>"
        for entity in entities
    )
    labels = {
        entity["id"]: _clean_text(entity.get("label")) or entity["id"]
        for entity in entities
    }
    chips = "".join(
        f'<li class="tpl-relation connector" data-from="{html.escape(source)}" data-to="{html.escape(target)}"'
        f' data-show="{max(first_step.get(source, 1), first_step.get(target, 1))}-">'
        f"{html.escape(labels.get(source, source))}"
        '<svg aria-hidden="true" viewBox="0 0 22 10"><line x1="0" y1="5" x2="18" y2="5"/>'
        '<line x1="14" y1="1" x2="18" y2="5"/><line x1="14" y1="9" x2="18" y2="5"/></svg>'
        f"{html.escape(labels.get(target, target))}"
        f"<span>{html.escape(_clean_text(relation.get('kind')))}</span></li>"
        for relation in relations
        for source, target in [
            (_clean_text(relation.get("from")), _clean_text(relation.get("to")))
        ]
    )
    captions = "".join(
        f'<li data-step="{step}">'
        f"{html.escape(_clean_text(item.get('caption')) or _clean_text(item.get('action')) or labels.get(_clean_text(item.get('target')), ''))}"
        "</li>"
        for step, item in enumerate(timeline, start=1)
    )
    return (
        f'<div class="tpl-stage">{cards}</div>'
        f'<ul class="tpl-relations">{chips}</ul>'
        f'<ol class="stage-captions">{captions}</ol>'
    )


def _deterministic_animation_html(
    animation_id: str,
    title: str,
    concept: str,
    visual_elements: list[str],
    brief: dict | None = None,
) -> str:
    """Fallback when the model's animation never passes validation: the brief's own
    objects, relations and steps on the shared stage — plain, but true to the plan."""
    clean_title = _clean_text(title) or "流程动画"
    clean_concept = _clean_text(concept) or f"展示{clean_title}的关键步骤。"
    elements = [_clean_text(item) for item in visual_elements if _clean_text(item)]
    if not elements:
        elements = [clean_title]
    entities = _template_entities(brief, elements)
    relations = _template_relations(brief, entities)
    timeline = _template_timeline(brief, entities)
    linked_list = (
        '<p class="tpl-relation" data-entity="linked-list-contract">'
        "head → data | next → None</p>"
        if isinstance(brief, dict)
        and _clean_text(brief.get("simulation_type")) == "data_structure_linked_list"
        else ""
    )
    return (
        '<!doctype html><html><head><meta charset="utf-8"></head><body>'
        f'<section class="section-animation" data-animation-id="{html.escape(animation_id)}">'
        f"{_TEMPLATE_STAGE_STYLE}"
        '<div class="animation-context">'
        f'<div class="animation-context-title">{html.escape(clean_title)}</div>'
        f'<div class="animation-context-concept">{html.escape(clean_concept)}</div>'
        f'<div class="animation-context-elements">{html.escape("、".join(elements))}</div>'
        "</div>"
        f"{_template_scene(entities, relations, timeline)}{linked_list}"
        "</section></body></html>"
    )


def _deterministic_animation_data(
    animation_briefs: object, section: dict
) -> list[dict]:
    if not isinstance(animation_briefs, list):
        return []
    animations: list[dict] = []
    for brief in animation_briefs:
        if not isinstance(brief, dict):
            continue
        animation_id = _clean_text(brief.get("animation_id"))
        if not animation_id:
            continue
        title = (
            _clean_text(brief.get("title"))
            or _clean_text(section.get("title"))
            or "流程动画"
        )
        concept = _clean_text(brief.get("concept")) or f"展示{title}的关键步骤。"
        visual_elements = _text_items(brief.get("visual_elements"))
        animations.append(
            {
                "animation_id": animation_id,
                "title": title,
                "html": _deterministic_animation_html(
                    animation_id, title, concept, visual_elements, brief
                ),
            }
        )
    return animations


_ANIMATION_TIMER_PATTERN = re.compile(r"\bsetInterval\s*\(")
_ANIMATION_VIEWPORT_HEIGHT_PATTERN = re.compile(
    r"(?:height|min-height|block-size|min-block-size)\s*:\s*[^;{}]*\b\d+(?:\.\d+)?(?:vh|dvh|svh|lvh)\b",
    re.IGNORECASE,
)


def _html_contains_visual_entity(html_text: str, entity: dict) -> bool:
    entity_id = _raw_animation_text(entity.get("id"))
    label = _raw_animation_text(entity.get("label"))
    if entity_id and any(
        f"{attribute}={quote}{entity_id}{quote}" in html_text
        for attribute in ("data-entity-id", "data-entity", "id")
        for quote in ('"', "'")
    ):
        return True
    return bool(label and label in html_text)


def _html_contains_visual_relation(html_text: str, relation: dict) -> bool:
    source = _raw_animation_text(relation.get("from"))
    target = _raw_animation_text(relation.get("to"))
    has_connector = (
        "<line" in html_text or "connector" in html_text or "arrow" in html_text
    )
    return bool(
        source
        and target
        and source in html_text
        and target in html_text
        and has_connector
    )


def _animation_simulation_issue(html_text: str, brief: dict) -> str | None:
    visual_model = brief.get("visual_model")
    if not isinstance(visual_model, dict):
        return "动画 brief 缺少 visual_model。"
    entities = visual_model.get("entities")
    if not isinstance(entities, list) or not entities:
        return "动画 brief 缺少 visual_model.entities。"
    if not all(
        isinstance(entity, dict) and _html_contains_visual_entity(html_text, entity)
        for entity in entities
    ):
        return "动画 HTML 未实现 visual_model.entities。"
    relations = visual_model.get("relations")
    if isinstance(relations, list) and relations:
        if not all(
            isinstance(relation, dict)
            and _html_contains_visual_relation(html_text, relation)
            for relation in relations
        ):
            return "动画 HTML 未实现 visual_model.relations。"
    timeline = brief.get("timeline")
    if not isinstance(timeline, list) or not timeline:
        return "动画 brief 缺少 timeline。"
    if "stage-captions" not in html_text:
        return '动画 HTML 缺少 <ol class="stage-captions"> 步骤说明，舞台无法切换步骤。'

    for index, item in enumerate(timeline, start=1):
        if not isinstance(item, dict):
            return "动画 HTML 未实现 timeline 或步骤状态。"
        step = _clean_text(item.get("step")) or str(index)
        if not (
            f'data-step="{step}"' in html_text
            or f"data-step='{step}'" in html_text
            or f'data-timeline="{step}"' in html_text
            or f"data-timeline='{step}'" in html_text
        ):
            return "动画 HTML 未实现 timeline 或步骤状态。"
    if _clean_text(brief.get("simulation_type")) == "data_structure_linked_list":
        required_terms = ("head", "data", "next", "None")
        if not all(
            term in html_text or (term == "head" and "头指针" in html_text)
            for term in required_terms
        ):
            return "链表动画缺少头指针、data、next 或 None。"
        if (
            "line" not in html_text
            and "connector" not in html_text
            and "arrow" not in html_text
        ):
            return "链表动画缺少指针连线。"
    return None


def _normalized_animation_quality_issue(
    animations: list[dict],
    animation_briefs: object,
    section: dict,
) -> str | None:
    if not animations:
        return "动画资源为空。"
    normalized_briefs = _normalize_markdown_animation_briefs(section, animation_briefs)
    original_briefs_by_id = {}
    if isinstance(animation_briefs, list):
        original_briefs_by_id = {
            _clean_text(brief.get("animation_id")): brief
            for brief in animation_briefs
            if isinstance(brief, dict) and _clean_text(brief.get("animation_id"))
        }
    expected_ids = {
        _clean_text(brief.get("animation_id"))
        for brief in normalized_briefs
        if isinstance(brief, dict) and _clean_text(brief.get("animation_id"))
    }
    animation_ids = {
        _clean_text(animation.get("animation_id"))
        or _clean_text(animation.get("brief_id"))
        for animation in animations
        if _clean_text(animation.get("animation_id"))
        or _clean_text(animation.get("brief_id"))
    }
    if expected_ids and animation_ids != expected_ids:
        return "动画资源未完整绑定 brief。"
    briefs_by_id = {
        _clean_text(brief.get("animation_id")): brief
        for brief in normalized_briefs
        if isinstance(brief, dict) and _clean_text(brief.get("animation_id"))
    }

    brief_terms: list[str] = [_clean_text(section.get("title"))]
    for brief in normalized_briefs:
        if not isinstance(brief, dict):
            continue
        brief_terms.append(_clean_text(brief.get("title")))
        brief_terms.append(_clean_text(brief.get("concept")))
        brief_terms.extend(_text_items(brief.get("visual_elements")))
    brief_terms = [term for term in brief_terms if term]
    for animation in animations:
        html_text = _clean_text(animation.get("html"))
        if '<meta charset="utf-8"' not in html_text.lower():
            return "动画 HTML 缺少 UTF-8 声明。"
        if "section-animation" not in html_text:
            return "动画 HTML 缺少 section-animation 根节点。"
        if "animation-context" not in html_text or not _contains_chinese(html_text):
            return "动画 HTML 缺少中文上下文。"
        if _ENCODED_COLOR_TEXT_PATTERN.search(html_text):
            return "动画 HTML 包含编码颜色文本。"
        if _DISALLOWED_ANIMATION_COLOR_PATTERN.search(html_text):
            return "动画 HTML 使用了 HEX/RGB/HSL 硬编码颜色。"
        if (
            "opacity: 1 !important" not in html_text
            or "transform: none !important" not in html_text
        ):
            return "动画 HTML 缺少可见兜底样式。"
        if "prefers-reduced-motion" not in html_text:
            return "动画 HTML 缺少 prefers-reduced-motion 降级。"
        if _ANIMATION_TIMER_PATTERN.search(html_text):
            return "动画 HTML 使用了 setInterval；步骤推进由舞台负责，请改用 data-show / data-focus 或 OneTreeStage.onStep。"
        if _ANIMATION_VIEWPORT_HEIGHT_PATTERN.search(html_text):
            return "动画 HTML 用视口单位（vh/vw）定高；画框高度由舞台按内容自适应，请改用内容自身的高度。"
        if brief_terms and not any(term in html_text for term in brief_terms):
            return "动画 HTML 未体现 brief 内容。"
        brief = briefs_by_id.get(
            _clean_text(animation.get("animation_id"))
            or _clean_text(animation.get("brief_id"))
        )
        if isinstance(brief, dict):
            original_brief = original_briefs_by_id.get(
                _clean_text(animation.get("animation_id"))
                or _clean_text(animation.get("brief_id"))
            )
            if isinstance(original_brief, dict) and isinstance(
                original_brief.get("visual_model"), dict
            ):
                simulation_issue = _animation_simulation_issue(html_text, brief)
                if simulation_issue:
                    return simulation_issue
        if not _ANIMATION_COLOR_TOKEN_PATTERN.search(html_text):
            return "动画 HTML 缺少 OKLCH/CSS 变量颜色。"
    return None


def _animation_input(state: OrchestrationState, outline: dict, section: dict) -> str:
    section_id = _clean_text(section.get("section_id"))
    section_markdowns = outline.get("section_markdowns")
    section_markdown = {}
    if isinstance(section_markdowns, dict):
        value = section_markdowns.get(section_id)
        if isinstance(value, dict):
            section_markdown = value

    animation_briefs = _normalize_markdown_animation_briefs(
        section, section_markdown.get("animation_briefs")
    )
    context = _animation_resource_context(state, outline, section)
    payload = {
        **context,
        "parent_section": _parent_section(outline, section),
        "target_section": section,
        "section_markdown": section_markdown,
        "animation_briefs": animation_briefs,
    }
    instruction = (
        "请为输入小节的 animation_briefs 生成在课程舞台上播放的 HTML 动画。\n"
        "每个 timeline 步骤写一条 stage-captions 说明，并用 data-show / data-focus"
        " 描述这一步出场与焦点的对象；实现 visual_model 的全部对象与关系。\n"
        "道具用 section_markdown 正文例子里的真实数据；不要自己写播放控件和定时器。"
    )
    return _resource_query_with_prompt_budget(
        instruction,
        payload,
        phase="animation",
        protected_fragments=[
            _clean_text(section.get("source_textbook_id")),
            "、".join(_text_items(section.get("source_section_ids"))),
        ],
    )


def _animation_repair_input(
    state: OrchestrationState,
    outline: dict,
    section: dict,
    quality_issue: str,
    previous_html: str,
) -> str:
    section_id = _clean_text(section.get("section_id"))
    section_markdowns = outline.get("section_markdowns")
    section_markdown = {}
    if isinstance(section_markdowns, dict):
        value = section_markdowns.get(section_id)
        if isinstance(value, dict):
            section_markdown = value

    animation_briefs = _normalize_markdown_animation_briefs(
        section, section_markdown.get("animation_briefs")
    )
    context = _animation_resource_context(state, outline, section)
    payload = {
        **context,
        "parent_section": _parent_section(outline, section),
        "target_section": section,
        "section_markdown": section_markdown,
        "animation_briefs": animation_briefs,
        "animation_quality_issue": quality_issue,
        "previous_html": previous_html[:2500],
    }
    instruction = (
        "上一版 HTML 动画未通过质量检查。请只基于同一个小节和 animation_briefs 重新生成 HTML 动画。\n\n"
        '硬性要求：根节点必须包含 class="section-animation"；必须包含 <meta charset="utf-8">；'
        "必须包含中文 animation-context；颜色只能使用 OKLCH 或 CSS 变量，禁止 HEX/RGB/HSL；"
        "可见性兜底必须包含 opacity: 1 !important 和 transform: none !important；"
        "动效只能改变 transform 与 opacity，并提供 prefers-reduced-motion 降级。\n\n"
        "你必须实现 animation_briefs 中的 visual_model.entities、visual_model.relations 和 timeline。"
        "禁止做成文字卡片轮播、PPT 式说明、只有中文解释段落的动画。"
        "链表必须画出 head、节点 data/next 字段、next 指针连线、None 终点和步骤状态。"
    )
    return _resource_query_with_prompt_budget(
        instruction,
        payload,
        phase="animation",
        protected_fragments=[
            _clean_text(section.get("source_textbook_id")),
            "、".join(_text_items(section.get("source_section_ids"))),
        ],
    )


def _animation_context_html(brief: dict | None) -> str:
    if not isinstance(brief, dict):
        return ""
    title = _clean_text(brief.get("title"))
    concept = _clean_text(brief.get("concept"))
    visual_elements = "、".join(_text_items(brief.get("visual_elements")))
    if not title and not concept and not visual_elements:
        return ""
    return (
        '<div class="animation-context">'
        f'<div class="animation-context-title">{html.escape(title or "动画说明")}</div>'
        f'<div class="animation-context-concept">{html.escape(concept)}</div>'
        f'<div class="animation-context-elements">{html.escape(visual_elements)}</div>'
        "</div>"
    )


def _inject_animation_context(normalized: str, brief: dict | None) -> str:
    context_html = _animation_context_html(brief)
    if not context_html or "animation-context" in normalized:
        return normalized
    root_match = re.search(
        r"<(?P<tag>[a-zA-Z][\w:-]*)(?P<attrs>[^>]*class=[\"'][^\"']*\bsection-animation\b[^\"']*[\"'][^>]*)>",
        normalized,
    )
    if not root_match:
        return f"{context_html}\n{normalized}"
    return f"{normalized[: root_match.end()]}\n{context_html}{normalized[root_match.end() :]}"


def _normalize_animation_colors(html_text: str) -> str:
    normalized = re.sub(
        r"#[0-9A-Fa-f]{3,8}\b",
        "oklch(72% 0.08 240)",
        html_text,
    )
    normalized = re.sub(
        r"\brgba?\s*\([^)]*\)",
        "oklch(0% 0 0 / 0.12)",
        normalized,
        flags=re.IGNORECASE,
    )
    normalized = re.sub(
        r"\bhsla?\s*\([^)]*\)",
        "oklch(72% 0.08 240)",
        normalized,
        flags=re.IGNORECASE,
    )
    normalized = re.sub(
        r"(?i)(background(?:-color)?\s*:\s*)white\b",
        r"\1oklch(98% 0.01 90)",
        normalized,
    )
    normalized = re.sub(
        r"(?i)(color\s*:\s*)white\b", r"\1oklch(98% 0.01 90)", normalized
    )
    normalized = re.sub(
        r"(?i)(background(?:-color)?\s*:\s*)black\b",
        r"\1oklch(18% 0.01 240)",
        normalized,
    )
    normalized = re.sub(
        r"(?i)(color\s*:\s*)black\b", r"\1oklch(18% 0.01 240)", normalized
    )
    return normalized


def _normalize_animation_html(html_str: str, brief: dict | None = None) -> str:
    normalized = _clean_text(html_str)
    if not normalized:
        return ""
    if _ENCODED_COLOR_TEXT_PATTERN.search(normalized):
        return ""
    normalized = _normalize_animation_colors(normalized)
    visible_fallback = (
        "<style>"
        "@media (prefers-reduced-motion: reduce) {"
        "  .section-animation .node,.section-animation .connector,"
        "  .section-animation [data-node],.section-animation [data-step]{"
        "    opacity: 1 !important;"
        "    transform: none !important;"
        "  }"
        "}"
        ".section-animation .animation-context{"
        "width:100%;"
        "box-sizing:border-box;"
        "margin:0 0 var(--space-md,16px);"
        "padding:var(--space-md,16px);"
        "border-radius:12px;"
        "background:oklch(96% 0.02 90);"
        "color:oklch(28% 0.04 240);"
        "box-shadow:var(--shadow-sm,0 2px 4px oklch(0% 0 0 / 0.05));"
        "}"
        ".section-animation .animation-context-title{font-weight:500;margin-bottom:6px;}"
        ".section-animation .animation-context-concept,"
        ".section-animation .animation-context-elements{font-size:13px;line-height:1.6;}"
        "</style>"
    )
    normalized = _inject_animation_context(normalized, brief)
    if visible_fallback not in normalized:
        normalized = f"{visible_fallback}\n{normalized}"
    if "<meta charset=" not in normalized.lower():
        normalized = f'<!doctype html><html><head><meta charset="utf-8"></head><body>{normalized}</body></html>'
    return normalized


def _normalize_animations(animations: object, animation_briefs: object) -> list[dict]:
    if not isinstance(animations, list) or not isinstance(animation_briefs, list):
        return []

    brief_titles = {}
    animation_briefs_by_id = {}
    for brief in animation_briefs:
        if not isinstance(brief, dict):
            continue
        animation_id = _clean_text(brief.get("animation_id"))
        if animation_id:
            brief_titles[animation_id] = _clean_text(brief.get("title"))
            animation_briefs_by_id[animation_id] = brief

    normalized = []
    for animation in animations:
        if hasattr(animation, "model_dump"):
            animation_data = animation.model_dump()
        elif isinstance(animation, dict):
            animation_data = dict(animation)
        else:
            continue

        animation_id = _clean_text(animation_data.get("animation_id"))
        brief = animation_briefs_by_id.get(animation_id)
        html_val = _normalize_animation_html(
            _clean_text(animation_data.get("html")), brief
        )
        if not animation_id or animation_id not in brief_titles or not html_val:
            continue

        normalized.append(
            {
                "brief_id": animation_id,
                "animation_id": animation_id,
                "title": _clean_text(animation_data.get("title"))
                or brief_titles[animation_id],
                "html": html_val,
            }
        )
    return normalized
