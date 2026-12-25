"""Opens a published textbook step by step: chapters, sections, excerpts."""

from __future__ import annotations

from sqlmodel import Session, select

from app.models import Textbook, TextbookSectionContent
from app.services.knowledge_base_service import outline_summary
from app.services.section_index_text import (
    Chapter,
    build_chapters,
    is_back_matter,
    plain_text,
)

CHAPTER_PAGE = 60
EXCERPT_CHARS = 2000


def textbook_chapters(textbook: Textbook) -> list[Chapter]:
    return build_chapters(outline_summary(textbook.outline), textbook.outline)


def chapter_label(chapter: Chapter) -> str:
    """Runs of a book without chapter numbers are named as what they are."""
    if not chapter.numbered:
        return f"第 {chapter.number} 段"
    if chapter.number == 0:
        return "正文前"
    return f"第 {chapter.number} 章 {chapter.title}".rstrip()


def _published(session: Session, textbook_id: str) -> Textbook:
    textbook = session.get(Textbook, textbook_id)
    if textbook is None or textbook.student_availability_status != "published":
        raise ValueError("教材不存在或未发布。")
    return textbook


def open_textbook(session: Session, textbook_id: str) -> dict:
    textbook = _published(session, textbook_id)
    titles = {s["section_id"]: s["title"] for s in outline_summary(textbook.outline)}
    chapters = textbook_chapters(textbook)
    return {
        "textbook_id": textbook.textbook_id,
        "title": textbook.title,
        "numbered": all(chapter.numbered for chapter in chapters),
        "chapters": [
            {
                "chapter": chapter.number,
                "label": chapter_label(chapter),
                "has_title": bool(chapter.title),
                "first_section_title": titles[chapter.section_ids[0]],
                "section_count": len(chapter.section_ids),
            }
            for chapter in chapters
        ],
    }


def open_chapter(
    session: Session,
    textbook_id: str,
    number: int,
    offset: int = 0,
    limit: int = CHAPTER_PAGE,
) -> dict:
    textbook = _published(session, textbook_id)
    chapters = textbook_chapters(textbook)
    chapter = next((c for c in chapters if c.number == number), None)
    if chapter is None:
        raise ValueError("章不存在。")
    titles = {s["section_id"]: s["title"] for s in outline_summary(textbook.outline)}
    start = max(0, offset)
    return {
        "textbook_id": textbook.textbook_id,
        "title": textbook.title,
        "chapter": chapter.number,
        "label": chapter_label(chapter),
        "sections": [
            {
                "section_id": section_id,
                "title": titles[section_id],
                "back_matter": is_back_matter(titles[section_id]),
            }
            for section_id in chapter.section_ids[start : start + max(1, limit)]
        ],
        "total": len(chapter.section_ids),
        "offset": start,
    }


def read_section(
    session: Session, textbook_id: str, section_id: str, offset: int = 0
) -> dict:
    textbook = _published(session, textbook_id)
    section = session.exec(
        select(TextbookSectionContent).where(
            TextbookSectionContent.textbook_id == textbook_id,
            TextbookSectionContent.section_id == section_id,
        )
    ).first()
    if section is None:
        raise ValueError("教材小节不存在。")
    body = plain_text(section.content_zh or section.content_original)
    start = max(0, offset)
    chapter = next(
        (c for c in textbook_chapters(textbook) if section_id in c.section_ids), None
    )
    return {
        "textbook_id": textbook_id,
        "textbook_title": textbook.title,
        "section_id": section_id,
        "title": section.title,
        "chapter": chapter.number if chapter else None,
        "text": body[start : start + EXCERPT_CHARS],
        "total_chars": len(body),
        "offset": start,
    }
