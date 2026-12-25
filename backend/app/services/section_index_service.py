"""Builds the section search index of published textbooks."""

from __future__ import annotations

import logging
from collections.abc import Callable, Sequence
from datetime import datetime, timezone
from typing import Literal

from sqlalchemy import delete, func, not_, or_
from sqlmodel import Session, select

from app.models import (
    Textbook,
    TextbookIndexState,
    TextbookSectionContent,
    TextbookSectionIndex,
)
from app.services.embedding_client import EmbeddingClient, EmbeddingUnavailable
from app.services.section_index_text import is_back_matter, plain_text, split_chunks

logger = logging.getLogger("app.section_index")

INDEX_VERSION = 1
"""Raise it when the index text changes; every textbook is then rebuilt."""
FAILED = 0
"""Version of a textbook whose text could not be indexed; it is not searched."""

Outcome = Literal["indexed", "idle", "retry"]


def invalidate_section_index(session: Session, textbook_id: str) -> None:
    """The caller commits. The worker rebuilds the index of a published textbook.

    Takes the lock that ``_build`` holds while it stores an index. A DELETE alone
    does not see a state row that is still being committed, and that outdated
    index would stay marked as current.
    """
    _lock_textbook(session, textbook_id)
    session.execute(
        delete(TextbookIndexState).where(TextbookIndexState.textbook_id == textbook_id)
    )


def _lock_textbook(session: Session, textbook_id: str) -> None:
    """Lock order for every writer: ingestion job, textbook, index state."""
    session.exec(
        select(Textbook.textbook_id)
        .where(Textbook.textbook_id == textbook_id)
        .with_for_update()
    ).first()


def delete_section_index(session: Session, textbook_id: str) -> None:
    invalidate_section_index(session, textbook_id)
    session.execute(
        delete(TextbookSectionIndex).where(
            TextbookSectionIndex.textbook_id == textbook_id
        )
    )


def refresh_next_textbook(
    session: Session,
    client: EmbeddingClient | None,
    on_batch: Callable[[], None] = lambda: None,
) -> Outcome:
    """Do the next step for one published textbook.

    A textbook first gets its text, which can be searched by words and does not need
    the embedding server; vectors follow in a later step. ``retry`` means that this
    textbook failed: it is now last in the queue, and the caller should wait a little.
    """
    model = client.settings.model_id if client else ""
    pending = _next_pending(session, model)
    session.rollback()  # no open transaction while the model works
    if pending is None:
        return "idle"
    textbook_id, has_text = pending
    try:
        _build(session, textbook_id, client if has_text else None, on_batch)
    except EmbeddingUnavailable as error:
        logger.warning(
            "section_index_embedding_unavailable textbook=%s reason=%s",
            textbook_id,
            error,
        )
    except Exception:
        logger.exception("section_index_build_failed textbook=%s", textbook_id)
    else:
        return "indexed"
    session.rollback()
    _move_to_end(session, textbook_id)
    return "retry"


def _build(
    session: Session,
    textbook_id: str,
    client: EmbeddingClient | None,
    on_batch: Callable[[], None],
) -> None:
    """Without ``client`` only the text is stored."""
    source = _source(session, textbook_id)
    session.rollback()
    chunks = _chunks(source)
    if client:
        texts = [chunk.content for chunk in chunks]

        def after_batch() -> None:
            on_batch()
            session.rollback()  # ``on_batch`` may have opened a transaction again

        vectors = client.embed_passages(texts, after_batch)
        for chunk, vector in zip(chunks, vectors, strict=True):
            chunk.embedding = vector

    # Publishing, and replacing the content of a published textbook, invalidate
    # under this lock: neither can slip in between the check and the commit.
    _lock_textbook(session, textbook_id)
    if _source(session, textbook_id) != source:
        session.rollback()
        return  # changed meanwhile: still pending, take it up again
    delete_section_index(session, textbook_id)
    session.add_all(chunks)
    session.add(
        TextbookIndexState(
            textbook_id=textbook_id,
            index_version=INDEX_VERSION,
            embedding_model=client.settings.model_id if client else "",
            attempted_at=_now(),
        )
    )
    session.commit()
    logger.info("section_index_built textbook=%s chunks=%s", textbook_id, len(chunks))


def _next_pending(session: Session, model: str) -> tuple[str, bool] | None:
    """The textbook to work on, and whether its text is already searchable.

    Textbooks that were never tried in this index version come first, so that all
    of them can be searched before any waits for vectors. The rest take turns,
    longest untried first: one that keeps failing cannot hold up the others.
    """
    state = TextbookIndexState
    has_text = func.coalesce(state.index_version == INDEX_VERSION, False)
    tried = func.coalesce(state.index_version.in_([INDEX_VERSION, FAILED]), False)
    pending = not_(has_text)
    if model:
        pending = or_(pending, state.embedding_model != model)
    row = session.exec(
        select(Textbook.textbook_id, has_text)
        .join(state, state.textbook_id == Textbook.textbook_id, isouter=True)
        .where(Textbook.student_availability_status == "published", pending)
        .order_by(tried, state.attempted_at.nulls_first(), Textbook.textbook_id)
        .limit(1)
    ).first()
    return (row[0], row[1]) if row else None


def _move_to_end(session: Session, textbook_id: str) -> None:
    """Keeps what can be searched already; only the turn of the textbook changes."""
    state = session.get(TextbookIndexState, textbook_id, with_for_update=True)
    if state is None:
        state = TextbookIndexState(textbook_id=textbook_id, index_version=FAILED)
    elif state.index_version != INDEX_VERSION:
        state.index_version = FAILED
    state.attempted_at = _now()
    session.add(state)
    session.commit()


def _now() -> datetime:
    return datetime.now(timezone.utc)


Source = list[tuple[str, str, str, str]]


def _source(session: Session, textbook_id: str) -> Source:
    rows = session.exec(
        select(
            TextbookSectionContent.section_id,
            TextbookSectionContent.title,
            TextbookSectionContent.content_original,
            TextbookSectionContent.content_zh,
        )
        .where(TextbookSectionContent.textbook_id == textbook_id)
        .order_by(TextbookSectionContent.order_index)
    ).all()
    return [(textbook_id, *_row(row)) for row in rows]


def _row(row: Sequence[str]) -> tuple[str, str, str]:
    section_id, title, original, translated = row
    return section_id, title, original or translated


def _chunks(source: Source) -> list[TextbookSectionIndex]:
    chunks = []
    for textbook_id, section_id, title, content in source:
        body = plain_text(content) or title
        for index, (start, end) in enumerate(split_chunks(body)):
            chunks.append(
                TextbookSectionIndex(
                    textbook_id=textbook_id,
                    section_id=section_id,
                    chunk_index=index,
                    back_matter=is_back_matter(title),
                    content=body[start:end].replace("\x00", ""),
                )
            )
    return chunks
