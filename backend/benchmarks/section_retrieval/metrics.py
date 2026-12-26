"""Ranking metrics with binary relevance. Every function takes one query."""

from __future__ import annotations

from collections.abc import Collection, Sequence
from typing import TypeVar

Key = TypeVar("Key")


def _check(ranked: Sequence[Key], relevant: Collection[Key]) -> None:
    if not relevant:
        raise ValueError("queries without an answer must be scored separately")
    if len(set(ranked)) != len(ranked):
        raise ValueError("ranked results must not contain duplicates")


def hit_at(ranked: Sequence[Key], relevant: Collection[Key], k: int) -> float:
    """1 if any of the first k results is relevant."""
    _check(ranked, relevant)
    return float(any(key in relevant for key in ranked[:k]))


def reciprocal_rank(ranked: Sequence[Key], relevant: Collection[Key]) -> float:
    """1 / rank of the first relevant result, 0 if none was returned."""
    _check(ranked, relevant)
    for rank, key in enumerate(ranked, start=1):
        if key in relevant:
            return 1 / rank
    return 0.0
