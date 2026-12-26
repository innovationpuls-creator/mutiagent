"""Read-only access to the published textbooks."""

from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy.engine import Engine
from sqlmodel import Session, create_engine, select

from app.models import Textbook, TextbookSectionContent
from benchmarks.section_retrieval.dataset import (
    SectionKey,
    load_manifest,
    section_digest,
)


@dataclass(frozen=True)
class Section:
    title: str
    content: str


class CorpusChangedError(RuntimeError):
    """The published textbooks are not the ones the labels were written for."""


def read_only_engine(database_url: str) -> Engine:
    """Every transaction is read-only, enforced by PostgreSQL itself."""
    return create_engine(
        database_url,
        connect_args={"options": "-c default_transaction_read_only=on"},
    )


def load_sections(session: Session) -> dict[SectionKey, Section]:
    rows = session.exec(
        select(TextbookSectionContent)
        .join(Textbook, Textbook.textbook_id == TextbookSectionContent.textbook_id)
        .where(Textbook.student_availability_status == "published")
    ).all()
    return {
        (row.textbook_id, row.section_id): Section(row.title, row.content_original)
        for row in rows
    }


def verify_corpus(
    sections: dict[SectionKey, Section], manifest: dict[SectionKey, str] | None = None
) -> None:
    expected = load_manifest() if manifest is None else manifest
    actual = {
        key: section_digest(section.title, section.content)
        for key, section in sections.items()
    }
    if actual == expected:
        return
    missing = len(expected.keys() - actual.keys())
    added = len(actual.keys() - expected.keys())
    changed = sum(
        actual[key] != expected[key] for key in actual.keys() & expected.keys()
    )
    raise CorpusChangedError(
        "已发布教材与标注时的语料不一致："
        f"缺少 {missing} 个小节，多出 {added} 个，内容变化 {changed} 个。"
        "请先复核标注并更新 manifest.json，再重跑所有方法。"
    )
