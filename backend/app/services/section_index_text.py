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
_NUMBERED = re.compile(r"(\d+)\.(\d+)(?:\.\d+)*\s")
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


def chapter_numbers(titles: Sequence[str]) -> list[int | None]:
    """The chapter each section belongs to, read off numbers like ``3.2``.

    Accepts only the current chapter, or the next one starting at ``.1``, since
    parsing sometimes mistakes prose ("8.5 seconds, and…") for a heading. The
    first numbered section may open any chapter. Sections before it have none.
    """
    current: int | None = None
    numbers = []
    for title in titles:
        if match := _NUMBERED.match(title):
            chapter, section = int(match[1]), int(match[2])
            if current is None or (chapter == current + 1 and section == 1):
                current = chapter
        numbers.append(current)
    return numbers


def _chapter_titles(outline: object) -> dict[int, str]:
    chapters = outline.get("chapters") if isinstance(outline, dict) else None
    titles: dict[int, str] = {}
    for chapter in chapters or []:
        title = str(chapter.get("title") or "") if isinstance(chapter, dict) else ""
        # Prose fragments start lower-case or end like a sentence.
        if (match := _CHAPTER_TITLE.fullmatch(title.strip())) and re.match(
            r"[A-Z\u4e00-\u9fff][^.;)]*$", match[2]
        ):
            titles.setdefault(int(match[1]), match[2].strip())
    return titles


def build_chapters(sections: Sequence[dict], outline: object) -> list[Chapter]:
    """``sections`` are ``{"section_id", "title"}`` in reading order."""
    numbers = chapter_numbers([section["title"] for section in sections])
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
