"""Finds textbook sections by meaning, or by words when vectors are unavailable."""

from __future__ import annotations

import logging
import re

from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlmodel import Session

from app.models import Textbook
from app.services.embedding_client import EmbeddingClient, EmbeddingUnavailable
from app.services.section_index_service import INDEX_VERSION
from app.services.textbook_reading_service import chapter_label, textbook_chapters

logger = logging.getLogger("app.section_search")

BACK_MATTER_WEIGHT = 0.8
"""Exercises, footnotes and references rank lower. Chosen on the dev split."""
SNIPPET_CHARS = 200
MAX_QUERY_CHARS = 500
_EXTENSION = "vector"
_CHINESE_RUN = re.compile(r"[\u3400-\u9fff]+")

_CANDIDATES = """
    FROM textbooksectionindex i
    JOIN textbook t USING (textbook_id)
    JOIN textbookindexstate s USING (textbook_id)
    WHERE t.student_availability_status = 'published'
      AND s.index_version = :version
"""


def _best_sections(score: str, condition: str) -> str:
    """The best chunk stands for its section."""
    return f"""
        SELECT best.*, c.title AS section_title FROM (
            SELECT DISTINCT ON (textbook_id, section_id)
                   textbook_id, section_id, content, score
            FROM (
                SELECT i.textbook_id, i.section_id, i.content, i.chunk_index,
                       ({score})
                       * CASE WHEN i.back_matter THEN :weight ELSE 1 END AS score
                {_CANDIDATES} AND {condition}
            ) scored
            ORDER BY textbook_id, section_id, score DESC, chunk_index
        ) best
        JOIN textbooksectioncontent c USING (textbook_id, section_id)
        ORDER BY best.score DESC, textbook_id, section_id
        LIMIT :limit
    """


def search_sections(
    session: Session, client: EmbeddingClient | None, query: str, limit: int = 10
) -> dict:
    """Best sections first. ``mode`` tells which route really answered."""
    # PostgreSQL cannot take a NUL character.
    query = query.replace("\x00", "").strip()[:MAX_QUERY_CHARS]
    rows = _by_vector(session, client, query, limit) if client else None
    mode = "vector" if rows is not None else "full_text"
    if rows is None:
        rows = _by_words(session, query, limit)
    model = client.settings.model_id if client and mode == "vector" else None
    published, searchable = _coverage(session, model)
    return {
        "mode": mode,
        "results": _describe(session, rows),
        "published_total": published,
        "searchable_total": searchable,
    }


def _by_vector(
    session: Session, client: EmbeddingClient, query: str, limit: int
) -> list | None:
    """``None`` when this route cannot be used; the reason is logged."""
    schema = session.execute(
        text(
            "SELECT quote_ident(n.nspname) FROM pg_extension e"
            " JOIN pg_namespace n ON n.oid = e.extnamespace WHERE e.extname = :name"
        ),
        {"name": _EXTENSION},
    ).scalar()
    if schema is None:
        logger.warning("section_search_degraded reason=no_vector_extension")
        return None
    model = client.settings.model_id
    if _coverage(session, model)[1] == 0:
        logger.warning("section_search_degraded reason=no_vectors")
        return None
    session.rollback()  # no pooled connection is held while the model works
    try:
        vector = client.embed_query(query)
    except EmbeddingUnavailable as error:
        logger.warning("section_search_degraded reason=embedding_%s", error)
        return None
    kind = f"{schema}.vector({client.settings.dimensions})"
    distance = (
        f"{schema}.cosine_distance(i.embedding::{kind},"
        f" CAST(CAST(:vector AS real[]) AS {kind}))"
    )
    statement = _best_sections(
        f"1 - {distance}", "s.embedding_model = :model AND i.embedding IS NOT NULL"
    )
    parameters = {
        "vector": vector,
        "model": model,
        "version": INDEX_VERSION,
        "weight": BACK_MATTER_WEIGHT,
        "limit": limit,
    }
    try:
        with session.begin_nested():
            return list(session.execute(text(statement), parameters))
    except DBAPIError as error:
        reason = type(error.orig).__name__
        logger.warning("section_search_degraded reason=database_%s", reason)
        return None


def _by_words(session: Session, query: str, limit: int) -> list:
    any_word = (
        "replace(plainto_tsquery('english', :query)::text, ' & ', ' | ')::tsquery"
    )
    score = f"ts_rank(i.search_vector, {any_word})"
    matches = f"i.search_vector @@ {any_word}"
    parameters = {
        "query": query,
        "version": INDEX_VERSION,
        "weight": BACK_MATTER_WEIGHT,
        "limit": limit,
    }
    if pieces := _chinese_pieces(query):
        found = (
            "(SELECT count(*) FROM unnest(CAST(:pieces AS text[])) AS piece"
            " WHERE strpos(i.content, piece) > 0)"
        )
        score = f"{found} + {score}"
        matches = f"({matches} OR {found} > 0)"
        parameters["pieces"] = pieces
    statement = _best_sections(score, matches)
    return list(session.execute(text(statement), parameters))


def _chinese_pieces(query: str) -> list[str]:
    """Overlapping pairs of characters, or the character when it stands alone.

    The ``english`` configuration reads a run of Chinese as one word, which only
    matches a body with the very same run.
    """
    pieces = (
        run[start : start + 2]
        for run in _CHINESE_RUN.findall(query)
        for start in range(max(1, len(run) - 1))
    )
    return list(dict.fromkeys(pieces))


def _coverage(session: Session, model: str | None) -> tuple[int, int]:
    """Published textbooks, and how many of them this route can search."""
    row = session.execute(
        text(
            "SELECT count(*), count(s.textbook_id) FROM textbook t"
            " LEFT JOIN textbookindexstate s ON s.textbook_id = t.textbook_id"
            " AND s.index_version = :version"
            " AND (CAST(:model AS text) IS NULL OR s.embedding_model = :model)"
            " WHERE t.student_availability_status = 'published'"
        ),
        {"version": INDEX_VERSION, "model": model},
    ).one()
    return row[0], row[1]


def _describe(session: Session, rows: list) -> list[dict]:
    books = {}
    for textbook_id in {row.textbook_id for row in rows}:
        textbook = session.get(Textbook, textbook_id)
        chapters = textbook_chapters(textbook)
        books[textbook_id] = (
            textbook.title,
            {sid: chapter for chapter in chapters for sid in chapter.section_ids},
        )
    described = []
    for row in rows:
        title, chapter_of = books[row.textbook_id]
        chapter = chapter_of.get(row.section_id)
        described.append(
            {
                "textbook_id": row.textbook_id,
                "textbook_title": title,
                "chapter": chapter.number if chapter else None,
                "chapter_label": chapter_label(chapter) if chapter else "",
                "section_id": row.section_id,
                "section_title": row.section_title,
                "snippet": " ".join(row.content.split())[:SNIPPET_CHARS],
                "score": round(float(row.score), 4),
            }
        )
    return described
