"""Plain text, chapters and chunks of textbook sections.

Rules work on markup and numbering only, never on a particular textbook.
"""

from __future__ import annotations

import re
from collections.abc import Sequence
from dataclasses import dataclass

CHUNK_CHARS = 1800
"""Upper limit of one chunk; about 450 English tokens."""

_IMAGE = re.compile(r"!\[([^\]]*)\]\([^)]*\)")
_LINK = re.compile(r"\[([^\]]*)\]\([^)]*\)")
_NAVIGATION = re.compile(
    r"^\W*(next|up|previous|contents|index|subsections)\b\W*(:.*)?$", re.IGNORECASE
)
_LATEX_COMMAND = re.compile(
    r"\\(?:ensuremath|mathrm|mathit|mathbf|text\w*|color|black)\b"
)
_LATEX_MARKS = re.compile(r"[${}\\]+")
_HEADING = re.compile(r"^#+\s*", re.MULTILINE)
_NUMBERED = re.compile(r"(\d+)\.(\d+(?:\.\d+)*)\.?\s")
_CHAPTER_TITLE = re.compile(r"(?:chapter\s+)?(\d+)\.?\s+(\D.*)", re.IGNORECASE)
_BACK_MATTER = re.compile(
    r"(?:[\d.]+\s+)?(footnotes?|exercises?|review|references(?: and further reading)?"
    r"|further reading|bibliography|discussion and exercises|index)\W*$",
    re.IGNORECASE,
)


def plain_text(markdown: str) -> str:
    """Prose without image paths, link targets, navigation lines or TeX marks."""
    text = _LINK.sub(r"\1", _IMAGE.sub(r"\1", markdown))
    text = _LATEX_MARKS.sub(" ", _LATEX_COMMAND.sub(" ", text))
    text = _HEADING.sub("", text).replace("**", "")
    lines = (" ".join(line.split()) for line in text.splitlines())
    kept = [line for line in lines if not _NAVIGATION.match(line)]
    return re.sub(r"\n{3,}", "\n\n", "\n".join(kept)).strip()


def is_back_matter(title: str) -> bool:
    """Exercises, footnotes and the like: searchable, but ranked lower."""
    return _BACK_MATTER.match(title.strip()) is not None


@dataclass(frozen=True)
class Chapter:
    number: int
    title: str
    section_ids: tuple[str, ...]
    numbered: bool
    """False when the book has no numbering and this is only a run of sections."""


RUN_LENGTH = 30


def _number(title: str) -> tuple[int, tuple[int, ...]] | None:
    """``3.2.1`` as chapter 3, section (2, 1)."""
    if match := _NUMBERED.match(title):
        return int(match[1]), tuple(map(int, match[2].split(".")))
    return None


def _outline_groups(outline: object) -> list[dict]:
    chapters = outline.get("chapters") if isinstance(outline, dict) else None
    return [chapter for chapter in chapters or [] if isinstance(chapter, dict)]


def _chapter_title(title: object) -> tuple[int, str] | None:
    # Prose fragments start lower-case or end like a sentence.
    if (match := _CHAPTER_TITLE.fullmatch(str(title or "").strip())) and re.match(
        r"[A-Z\u4e00-\u9fff][^.;)]*$", match[2]
    ):
        return int(match[1]), match[2].strip()
    return None


def _group_starts(outline: object) -> dict[str, tuple[int, int | None]]:
    """Outline groups with a chapter title, keyed by their first section.

    Each gives the number in the title and the chapter that the group's first
    numbered section names.
    """
    starts: dict[str, tuple[int, int | None]] = {}
    for group in _outline_groups(outline):
        found = _chapter_title(group.get("title"))
        sections = [s for s in group.get("sections") or [] if isinstance(s, dict)]
        if found and sections:
            numbers = (_number(str(s.get("title"))) for s in sections)
            named = next((number[0] for number in numbers if number), None)
            starts[str(sections[0].get("section_id"))] = (found[0], named)
    return starts


def chapter_numbers(sections: Sequence[dict], outline: object) -> list[int | None]:
    """The chapter each section belongs to, read off numbers like ``3.2``.

    Parsing sometimes mistakes prose ("8.5 seconds, and…") for a heading or a
    chapter, so a later chapter needs evidence: it is the next one and starts at
    ``.1``, the next numbered title goes on in it, or an outline group titled
    with its number starts there and its numbering does not say otherwise. The
    first numbered section may open any chapter. Sections before it have none.
    """
    starts = _group_starts(outline)
    parsed = [_number(section["title"]) for section in sections]
    current: int | None = None
    numbers = []
    for index, section in enumerate(sections):
        if start := starts.get(section["section_id"]):
            chapter, named = start
            reached = current or 0
            if chapter > reached and (
                named == chapter or (named is None and chapter == reached + 1)
            ):
                current = chapter
        if found := parsed[index]:
            chapter, number = found
            if current is None:
                current = chapter
            elif chapter > current:
                following = next(filter(None, parsed[index + 1 :]), None)
                if (chapter == current + 1 and number[0] == 1) or (
                    following and following[0] == chapter and following[1] > number
                ):
                    current = chapter
        numbers.append(current)
    return numbers


def _chapter_titles(outline: object) -> dict[int, str]:
    titles: dict[int, str] = {}
    for group in _outline_groups(outline):
        if found := _chapter_title(group.get("title")):
            titles.setdefault(*found)
    return titles


def build_chapters(sections: Sequence[dict], outline: object) -> list[Chapter]:
    """``sections`` are ``{"section_id", "title"}`` in reading order."""
    numbers = chapter_numbers(sections, outline)
    if not any(numbers):
        return [
            Chapter(
                start // RUN_LENGTH + 1,
                "",
                tuple(s["section_id"] for s in sections[start : start + RUN_LENGTH]),
                numbered=False,
            )
            for start in range(0, len(sections), RUN_LENGTH)
        ]
    members: dict[int, list[str]] = {}
    for section, number in zip(sections, numbers, strict=True):
        members.setdefault(number or 0, []).append(section["section_id"])
    titles = _chapter_titles(outline)
    return [
        Chapter(number, titles.get(number, ""), tuple(ids), numbered=True)
        for number, ids in members.items()
    ]


def split_chunks(text: str, limit: int = CHUNK_CHARS) -> list[tuple[int, int]]:
    """Character ranges covering ``text``, cut at paragraph ends where possible."""
    ranges = []
    start = 0
    while len(text) - start > limit:
        window = text[start : start + limit]
        cut = max(window.rfind("\n\n"), window.rfind(". "), window.rfind("。"))
        end = start + (cut + 1 if cut > limit // 2 else limit)
        ranges.append((start, end))
        start = end
    if text[start:].strip():
        ranges.append((start, len(text)))
    return ranges
