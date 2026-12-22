"""无教材课程的大纲：章节小节由大纲智能体提交，这里只校验结构并编排成正式章节。

章参考课程节点的 course_stage_plan；数量、编号、父子关系必须完全合规，一次把所有
问题都告诉模型，不替它补章补节。
"""

from __future__ import annotations

import re

from app.orchestration.source_mode import (
    GENERAL,
    clean_list,
    clean_text,
    fabricated_citation,
)

MIN_CHAPTERS = 3
MAX_CHAPTERS = 10
MAX_SECTIONS_PER_CHAPTER = 8
_SECTION_ID = re.compile(r"[1-9]\d*(?:\.[1-9]\d*)?")
_NO_SOURCE = {
    "source_mode": GENERAL,
    "source_textbook_id": "",
    "source_textbook_title": "",
    "source_section_ids": [],
    "source_section_titles": [],
    "source_content_chars": 0,
}


def _numbering_issues(ids: list[str], expected: list[str], label: str) -> list[str]:
    if ids == expected:
        return []
    return [f"{label}编号必须依次为 {'、'.join(expected)}，当前是 {'、'.join(ids)}"]


def _identity_issues(items: list[dict]) -> list[str]:
    """编号格式、重复，以及编号与父章节是否一致。"""
    issues: list[str] = []
    seen: set[str] = set()
    for item in items:
        section_id = clean_text(item.get("section_id"))
        if not _SECTION_ID.fullmatch(section_id):
            issues.append(f"编号「{section_id}」不合规，章用 1、2，节用 1.1、1.2")
            continue
        if section_id in seen:
            issues.append(f"编号 {section_id} 重复")
        seen.add(section_id)
        parent = clean_text(item.get("parent_section_id"))
        expected = section_id.rpartition(".")[0]
        if parent != expected:
            wanted = expected or "空"
            issues.append(
                f"{section_id} 的 parent_section_id 应为{wanted}，当前是「{parent}」"
            )
    return issues


def _structure_issues(ids: list[str]) -> list[str]:
    chapters = [section_id for section_id in ids if "." not in section_id]
    if not MIN_CHAPTERS <= len(chapters) <= MAX_CHAPTERS:
        return [
            f"章的数量必须在 {MIN_CHAPTERS} 到 {MAX_CHAPTERS} 之间，"
            f"当前是 {len(chapters)} 章"
        ]
    issues = _numbering_issues(
        chapters, [str(index) for index in range(1, len(chapters) + 1)], "章"
    )
    for section_id in ids:
        parent = section_id.rpartition(".")[0]
        if parent and parent not in chapters:
            issues.append(f"{section_id} 所属的第 {parent} 章不存在")
    for chapter in chapters:
        children = [item for item in ids if item.rpartition(".")[0] == chapter]
        if not children:
            issues.append(f"第 {chapter} 章至少要有一个小节")
        elif len(children) > MAX_SECTIONS_PER_CHAPTER:
            issues.append(f"第 {chapter} 章最多 {MAX_SECTIONS_PER_CHAPTER} 个小节")
        else:
            issues += _numbering_issues(
                children,
                [f"{chapter}.{index}" for index in range(1, len(children) + 1)],
                f"第 {chapter} 章的小节",
            )
    return issues


def _text_issues(item: dict) -> list[str]:
    section_id = clean_text(item.get("section_id"))
    title = clean_text(item.get("title"))
    description = clean_text(item.get("description"))
    points = clean_list(item.get("key_knowledge_points"))
    if not title or not description or not points:
        return [f"{section_id} 缺少标题、说明或知识点"]
    citation = fabricated_citation("\n".join([title, description, *points]))
    if citation:
        return [f"{section_id} 引用了不存在的教材「{citation}」，请改成直接讲内容"]
    return []


def build_general_sections(raw_sections: object) -> tuple[list[dict], dict[str, dict]]:
    """返回（章节骨架，各章节文案）；不合规时抛 ValueError，信息供模型修正。"""
    items = raw_sections if isinstance(raw_sections, list) else []
    items = [item for item in items if isinstance(item, dict)]
    if not items:
        raise ValueError("缺少 sections：请提交这门课的全部章和小节")
    # 编号本身有问题时，数量和父子关系的结论不可靠，先只报编号。
    issues = _identity_issues(items) or _structure_issues(
        [clean_text(item.get("section_id")) for item in items]
    )
    for item in items:
        issues += _text_issues(item)
    if issues:
        raise ValueError("；".join(issues) + "。")
    by_id = {clean_text(item["section_id"]): item for item in items}
    ordered = sorted(by_id, key=lambda key: [int(part) for part in key.split(".")])
    sections = [
        {
            "section_id": section_id,
            "parent_section_id": section_id.rpartition(".")[0] or None,
            "depth": section_id.count(".") + 1,
            "order_index": index,
            **_NO_SOURCE,
        }
        for index, section_id in enumerate(ordered, start=1)
    ]
    texts = {
        section_id: {
            "title": clean_text(item["title"]),
            "description": clean_text(item["description"]),
            "key_knowledge_points": clean_list(item["key_knowledge_points"]),
        }
        for section_id, item in by_id.items()
    }
    return sections, texts
