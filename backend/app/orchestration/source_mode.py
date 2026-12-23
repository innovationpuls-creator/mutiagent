"""课程内容的来源模式：textbook（绑定已发布教材）或 general（没有合适教材，AI 编写）。

模式是唯一判断依据：下游只看 source_mode，不用“教材字段为空”推断。旧数据没有这个
字段，一律按 textbook 处理，所以教材课丢了绑定会报错，而不是悄悄变成通用课。
"""

from __future__ import annotations

import re

TEXTBOOK = "textbook"
GENERAL = "general"
# 学生可见的统一说明，只由程序写入。
GENERAL_SOURCE_NOTE = "AI 编写，未引用教材"

_NUMBER = r"[\d一二三四五六七八九十百]+"
_FABRICATED_CITATION = re.compile(
    r"(?:教材|课本|教科书)\s*《[^》\n]+》"
    r"|《[^》\n]+》\s*(?:教材|课本|教科书)"
    rf"|(?:教材|课本|教科书)[^。；\n]{{0,12}}第\s*{_NUMBER}\s*[章节页]"
    rf"|《[^》\n]+》[^。；\n]{{0,12}}第\s*{_NUMBER}\s*页"
)


def source_mode_of(value: dict) -> str:
    return GENERAL if value.get("source_mode") == GENERAL else TEXTBOOK


def clean_text(value: object) -> str:
    """None 和字符串 'None' / 'null' 都当作没有填写。"""
    text = "" if value is None else str(value).strip()
    return "" if text.lower() in {"none", "null"} else text


def clean_list(value: object) -> list[str]:
    if not isinstance(value, list):
        return []
    return [text for item in value if (text := clean_text(item))]


def course_source_of(course: dict) -> dict:
    """课程节点或草案课程上的来源字段，归一化后的唯一写法。"""
    return {
        "source_mode": source_mode_of(course),
        "source_textbook_id": clean_text(course.get("source_textbook_id")),
        "source_textbook_title": clean_text(course.get("source_textbook_title")),
        "source_outline_section_ids": clean_list(
            course.get("source_outline_section_ids")
        ),
    }


def _source_issue(mode: str, filled: dict[str, bool]) -> str:
    if mode == GENERAL:
        extra = [name for name, present in filled.items() if present]
        return f"是无教材课程，不能填写{'、'.join(extra)}" if extra else ""
    missing = [name for name, present in filled.items() if not present]
    return f"没有绑定教材小节（缺少{'、'.join(missing)}）" if missing else ""


def course_source_issue(course: dict) -> str:
    """textbook 三项来源必须齐全，general 必须全空；没有问题时返回空串。"""
    source = course_source_of(course)
    return _source_issue(
        source["source_mode"],
        {
            "教材 ID": bool(source["source_textbook_id"]),
            "教材名": bool(source["source_textbook_title"]),
            "教材小节 ID": bool(source["source_outline_section_ids"]),
        },
    )


def section_source_issue(section: dict) -> str:
    """大纲章节的来源规则，与课程一致。"""
    return _source_issue(
        source_mode_of(section),
        {
            "教材 ID": bool(clean_text(section.get("source_textbook_id"))),
            "教材名": bool(clean_text(section.get("source_textbook_title"))),
            "教材小节 ID": bool(clean_list(section.get("source_section_ids"))),
            "教材小节标题": bool(clean_list(section.get("source_section_titles"))),
        },
    )


def fabricated_citation(text: str) -> str:
    """general 内容里指向某本教材、页码或章节的写法；没有则返回空串。"""
    match = _FABRICATED_CITATION.search(text)
    return match.group(0) if match else ""
