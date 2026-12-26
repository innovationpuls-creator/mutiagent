"""Frozen queries and labels, plus the corpus fingerprint they were written for."""

from __future__ import annotations

import json
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path

HERE = Path(__file__).resolve().parent
QUERIES_PATH = HERE / "queries.json"
MANIFEST_PATH = HERE / "manifest.json"
NO_ANSWER = "no_answer"
ANSWERABLE_TYPES = ("colloquial", "concept", "mixed", "goal", "cross_section")

SectionKey = tuple[str, str]
"""(textbook_id, section_id); section ids repeat across textbooks."""


@dataclass(frozen=True)
class Label:
    key: SectionKey
    quote: str
    """A few words of the section, at most 14; the licence of one book is ND."""
    evidence: tuple[int, int]
    """Character range of ``quote`` in ``content_original``."""


@dataclass(frozen=True)
class Query:
    id: str
    type: str
    text: str
    reason: str
    labels: tuple[Label, ...]

    @property
    def relevant(self) -> frozenset[SectionKey]:
        return frozenset(label.key for label in self.labels)


def section_digest(title: str, content: str) -> str:
    return sha256(f"{title}\n{content}".encode()).hexdigest()


def load_manifest() -> dict[SectionKey, str]:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    return {
        (book["textbook_id"], section["section_id"]): section["sha256"]
        for book in manifest.values()
        for section in book["sections"]
    }


def load_queries() -> list[Query]:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    rows = json.loads(QUERIES_PATH.read_text(encoding="utf-8"))
    return [
        Query(
            id=row["id"],
            type=row["type"],
            text=row["query"],
            reason=row["reason"],
            labels=tuple(
                Label(
                    key=(
                        manifest[label["textbook"]]["textbook_id"],
                        label["section_id"],
                    ),
                    quote=label["quote"],
                    evidence=tuple(label["evidence"]),
                )
                for label in row["relevant"]
            ),
        )
        for row in rows
    ]


def queries_digest() -> str:
    return sha256(QUERIES_PATH.read_bytes()).hexdigest()
