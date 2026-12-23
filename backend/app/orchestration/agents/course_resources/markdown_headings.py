"""讲解正文的标题扫描：认得 ``` / ~~~ 代码块，代码里的“## ”不当标题。"""

from __future__ import annotations

import re
from collections.abc import Iterator, Mapping
from dataclasses import dataclass

SOURCE_HEADING = "来源"

# 代码块可以写在列表项或引用里，所以允许行首有缩进、列表符号和引用符号。
_FENCE_OPEN = re.compile(
    r"^(?:[ \t>]|[-*+][ \t]|\d+[.)、][ \t])*"
    r"(?P<mark>`{3,}(?=[^`]*$)|~{3,})(?P<info>.*)$"
)
_FENCE_CLOSE = re.compile(r"^[ \t>]*(?P<mark>`{3,}|~{3,})\s*$")
_SECTION_HEADING = re.compile(r"^##\s+(\S.*?)\s*$")
_ANY_HEADING = re.compile(r"^#{1,6}\s+\S")
_WRAPPER_OPEN = re.compile(r"^```(?:markdown|md)\s*$", re.IGNORECASE)
_COMMENT = re.compile(r"<!--.*?-->", re.DOTALL)
_SOURCE_TITLE = re.compile(rf"^{SOURCE_HEADING}(?:\s*[：:].*|说明)?$")

_NUMERAL = r"[\d一二三四五六七八九十]+"
_LEADING_MARKS = re.compile(r"^[^\w\u4e00-\u9fff]+")
_TITLE_NUMBER = re.compile(
    rf"^(?:第\s*{_NUMERAL}\s*(?:部分|章|节)|{_NUMERAL}(?:\.\d+)*(?=[\s、.．)）]))"
    r"[\s、.．)）:：]*"
)
_STEP_TITLE = re.compile(
    rf"^(?:第\s*{_NUMERAL}\s*步|步骤\s*{_NUMERAL}|step\s*\d+)", re.IGNORECASE
)
_HEADING_LINE = re.compile(r"^(?P<marks>#{2,6})\s+(?P<title>\S.*)$")
_BOLD_TITLE = re.compile(r"^\*\*.+\*\*\s*(?:[：:].*)?$")


@dataclass(frozen=True)
class Line:
    text: str
    start: int
    fenced: bool


@dataclass(frozen=True)
class Heading:
    """一个二级标题；start / end 是标题行在全文里的起止位置。"""

    title: str
    start: int
    end: int


def _fence_ranges(lines: list[str]) -> tuple[list[tuple[int, int]], bool]:
    """成对代码块的起止行，以及是否有没闭合的代码块。"""
    ranges: list[tuple[int, int]] = []
    unclosed = False
    opened: tuple[int, str] | None = None
    for index, text in enumerate(lines):
        if opened is not None:
            start, mark = opened
            closing = _FENCE_CLOSE.match(text)
            if closing and _covers(closing["mark"], mark):
                ranges.append((start, index))
                opened = None
                continue
        opening = _FENCE_OPEN.match(text)
        if opening is None:
            continue
        if opened is None:
            opened = (index, opening["mark"])
        elif opening["info"].strip() and _covers(opening["mark"], opened[1]):
            # 还没闭合又开了一个带语言标签的代码块：前一个漏写了结尾。
            unclosed = True
            opened = (index, opening["mark"])
    return ranges, unclosed or opened is not None


def _covers(mark: str, opened: str) -> bool:
    return mark[0] == opened[0] and len(mark) >= len(opened)


def scan_lines(markdown: str) -> list[Line]:
    """逐行标出是否在代码块内（含围栏行）；没闭合的代码块按普通正文处理。"""
    texts = markdown.split("\n")
    fenced = {
        index
        for start, end in _fence_ranges(texts)[0]
        for index in range(start, end + 1)
    }
    lines: list[Line] = []
    position = 0
    for index, text in enumerate(texts):
        lines.append(Line(text, position, index in fenced))
        position += len(text) + 1
    return lines


def prose_lines(markdown: str) -> Iterator[str]:
    return (line.text for line in scan_lines(markdown) if not line.fenced)


def has_code_block(markdown: str) -> bool:
    return any(line.fenced for line in scan_lines(markdown))


def has_unclosed_code_block(markdown: str) -> bool:
    return _fence_ranges(markdown.split("\n"))[1]


def section_headings(markdown: str) -> list[Heading]:
    return [
        Heading(match[1], line.start, line.start + len(line.text))
        for line in scan_lines(markdown)
        if not line.fenced and (match := _SECTION_HEADING.match(line.text))
    ]


def _title_text(line: str) -> str:
    """去掉井号、整体加粗、行首符号和编号后的标题文字。"""
    heading = _HEADING_LINE.match(line)
    text = heading["title"] if heading else line
    if text.startswith("**") and text.endswith("**"):
        text = text[2:-2]
    return _TITLE_NUMBER.sub("", _LEADING_MARKS.sub("", text)).strip()


def _title_match(line: str, names: tuple[str, ...]) -> tuple[int, str] | None:
    """这一行有多像某个必备段落的标题（0 最像），以及标题行上剩下的文字。

    二级标题可以带少量修饰；更低级的标题、加粗行和普通行必须整个等于段落名，
    它们大多是段落内部的小标题。
    """
    text = _title_text(line)
    name = next((name for name in names if name in text), "")
    if not name:
        return None
    title = re.split("[：:]", text, maxsplit=1)[0]
    exact = re.sub(r"\W+$", "", title) == name
    heading = _HEADING_LINE.match(line)
    level = len(heading["marks"]) if heading else 0
    if level == 2:
        if _STEP_TITLE.match(text) or name not in title:
            return None
        rank = 0 if exact else 1 if title.startswith(name) else 2
    elif exact and (level or _BOLD_TITLE.match(line) or text == line):
        rank = level or 7
    else:
        return None
    rest = text.split(name, 1)[1]
    if rest.count("**") % 2:
        rest = rest.removeprefix("**")
    return rank, rest.strip(" ：:-—、")


def normalize_required_headings(
    markdown: str, aliases: Mapping[str, tuple[str, ...]]
) -> str:
    """把必备段落标题的各种写法统一成标准二级标题。

    每个段落只认最像的那一行：已有标准写法时，正文里提到段落名的小标题保持原样。
    标准写法重复出现时全部保留，由 merge_extra_sections 合并。
    """
    lines = scan_lines(markdown)
    chosen: dict[int, str] = {}
    for canonical, names in aliases.items():
        matches = [
            (match[0], index, match[1])
            for index, line in enumerate(lines)
            if not line.fenced
            and index not in chosen
            and (match := _title_match(line.text.strip(), names))
        ]
        if not matches:
            continue
        best = min(matches)
        for rank, index, rest in matches:
            if index == best[1] or rank == best[0] == 0:
                chosen[index] = f"## {canonical}" + (f"\n{rest}" if rest else "")
    return "\n".join(chosen.get(index, line.text) for index, line in enumerate(lines))


def unwrap_document(markdown: str) -> str:
    """整篇被包进 ```markdown 代码块、前后又带了说明或注释时，去掉这层包装。"""
    lines = markdown.split("\n")
    opener = next(
        (i for i, text in enumerate(lines) if _WRAPPER_OPEN.match(text)), None
    )
    if opener is None or section_headings("\n".join(lines[:opener])):
        return markdown
    closer = max(i for i, text in enumerate(lines) if text.startswith("```"))
    tail = "\n".join(lines[closer + 1 :])
    if closer == opener or _COMMENT.sub("", tail).strip():
        return markdown
    return "\n".join(lines[:opener] + lines[opener + 1 : closer] + lines[closer + 1 :])


def is_source_title(title: str) -> bool:
    return bool(_SOURCE_TITLE.match(title))


def _demoted(section: str) -> str:
    """整段标题各降一级，最多到六级。"""
    return "\n".join(
        f"#{line.text}"
        if not line.fenced
        and _ANY_HEADING.match(line.text)
        and not line.text.startswith("######")
        else line.text
        for line in scan_lines(section)
    )


def merge_extra_sections(markdown: str, required: tuple[str, ...]) -> str:
    """正文只留必备段落和来源：多写的段落降为三级标题并入前一个必备段落，
    重复的必备段落接到第一次出现的那段后面。排在最前的多余段落并入第一个必备段落。
    """
    headings = section_headings(markdown)
    titles = [heading.title for heading in headings]
    known = [title for title in titles if title in required]
    if not known or (
        len(set(known)) == len(known)
        and all(title in required or is_source_title(title) for title in titles)
    ):
        return markdown

    preamble = markdown[: headings[0].start].strip()
    sections: dict[str, list[str]] = {}
    target = known[0]
    leading: list[str] = []
    ends = [heading.start for heading in headings[1:]] + [len(markdown)]
    for heading, end in zip(headings, ends, strict=True):
        block = markdown[heading.start : end].strip()
        if is_source_title(heading.title):
            sections.setdefault(SOURCE_HEADING, []).append(block)
        elif heading.title not in required:
            (sections[target] if target in sections else leading).append(
                _demoted(block)
            )
        else:
            target = heading.title
            if target in sections:
                sections[target].append(markdown[heading.end : end].strip())
            else:
                sections[target] = [block, *leading]
                leading = []
    blocks = [preamble, *(part for parts in sections.values() for part in parts)]
    return "\n\n".join(block for block in blocks if block)
