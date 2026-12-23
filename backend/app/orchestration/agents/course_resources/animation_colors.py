"""动画 HTML 的颜色规则：只看真正决定样式的位置。

样式位置是 <style> 里的声明值、style 属性，以及 fill、stroke 等颜色属性。正文文字、
字符实体（&#8594;）、选择器、#id 引用和脚本都不是样式，既不替换也不判为违规。
"""

from __future__ import annotations

import re
from collections.abc import Callable
from html.parser import HTMLParser

_FOCUS = "oklch(72% 0.08 240)"
_SHADOW = "oklch(0% 0 0 / 0.12)"
_NAMED = {"white": "oklch(98% 0.01 90)", "black": "oklch(18% 0.01 240)"}
_COLOR_ATTRIBUTES = {
    "fill",
    "stroke",
    "color",
    "bgcolor",
    "stop-color",
    "flood-color",
    "lighting-color",
}
# <animate attributeName="fill" values="…"> 的取值也是颜色。
_ANIMATED_VALUES = {"from", "to", "by", "values"}

_ARGUMENTS = r"\s*\((?:[^()]|\([^()]*\))*\)"
_COLOR = re.compile(
    # url(...) 与引号里的内容不是颜色，先整段跳过。
    r"(?P<skip>url\([^)]*\)|\"[^\"]*\"|'[^']*')"
    r"|(?P<hex>(?<!&)#[0-9a-f]{3,8}\b)"
    rf"|(?P<rgb>\brgba?{_ARGUMENTS})"
    rf"|(?P<hsl>\bhsla?{_ARGUMENTS})",
    re.IGNORECASE,
)
_CSS_TOKEN = re.compile(
    r"/\*.*?\*/|\"(?:\\.|[^\"\\])*\"|'(?:\\.|[^'\\])*'|[(){};]", re.DOTALL
)
_ATTRIBUTE = re.compile(
    r"(?<=[\s\"'/])(?P<name>[A-Za-z_:][\w:.-]*)\s*=\s*"
    r"(?P<value>\"[^\"]*\"|'[^']*'|[^\s\"'>]+)"
)

Span = tuple[int, int]


def _replace_colors(value: str) -> str:
    def convert(match: re.Match[str]) -> str:
        if match["skip"]:
            return match[0]
        return _SHADOW if match["rgb"] else _FOCUS

    return _COLOR.sub(convert, value)


def _has_disallowed_color(value: str) -> bool:
    return any(not match["skip"] for match in _COLOR.finditer(value))


def _declaration_spans(css: str, *, inside_block: bool) -> list[tuple[str, Span]]:
    """(属性名, 值的区间)。以 { 结尾的片段是选择器或 @ 规则，不是声明。"""
    spans: list[tuple[str, Span]] = []
    depth = 1 if inside_block else 0
    parens = 0
    start = 0

    def close(end: int) -> None:
        name, colon, _ = css[start:end].partition(":")
        if depth > 0 and colon:
            plain_name = re.sub(r"/\*.*?\*/", "", name, flags=re.DOTALL)
            spans.append((plain_name.strip().lower(), (start + len(name) + 1, end)))

    for token in _CSS_TOKEN.finditer(css):
        mark = token[0]
        if mark == "(":
            parens += 1
        elif mark == ")":
            parens = max(0, parens - 1)
        elif mark in {"{", "}", ";"} and (parens == 0 or mark != ";"):
            if mark != "{":
                close(token.start())
            depth = max(0, depth + {"{": 1, "}": -1, ";": 0}[mark])
            parens = 0
            start = token.end()
    close(len(css))
    return spans


def _normalize_css_value(name: str, value: str) -> str:
    replaced = _replace_colors(value)
    if name in {"background", "background-color"} or name.endswith("color"):
        replaced = re.sub(
            r"^(\s*)(white|black)\b",
            lambda match: match[1] + _NAMED[match[2].lower()],
            replaced,
            flags=re.IGNORECASE,
        )
    return replaced


class _StyleLocator(HTMLParser):
    """收集样式位置在原文中的区间，原文其余部分一个字符都不动。"""

    def __init__(self, text: str) -> None:
        super().__init__(convert_charrefs=False)
        self._line_starts = [0]
        self._line_starts += [m.end() for m in re.finditer("\n", text)]
        self._in_style = False
        # (属性名, 区间)；没有引号的属性记作 unquoted，改写后要补上引号。
        self.places: list[tuple[str, Span]] = []
        self.feed(text)
        self.close()

    def _offset(self) -> int:
        line, column = self.getpos()
        return self._line_starts[line - 1] + column

    def _add_css(self, css: str, offset: int, *, inside_block: bool) -> None:
        for name, (start, end) in _declaration_spans(css, inside_block=inside_block):
            self.places.append((name, (offset + start, offset + end)))

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self._in_style = tag == "style"
        self._read_attributes(attrs)

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self._read_attributes(attrs)

    def handle_endtag(self, tag: str) -> None:
        if tag == "style":
            self._in_style = False

    def handle_data(self, data: str) -> None:
        if self._in_style:
            self._add_css(data, self._offset(), inside_block=False)

    def _read_attributes(self, attrs: list[tuple[str, str | None]]) -> None:
        animated = (dict(attrs).get("attributename") or "").lower()
        names = _COLOR_ATTRIBUTES | (
            _ANIMATED_VALUES if animated in _COLOR_ATTRIBUTES else set()
        )
        tag_start = self._offset()
        for match in _ATTRIBUTE.finditer(self.get_starttag_text() or ""):
            name = match["name"].lower()
            quoted = match["value"][0] in "\"'"
            start = tag_start + match.start("value") + quoted
            end = tag_start + match.end("value") - quoted
            if name == "style" and quoted:
                self._add_css(match["value"][1:-1], start, inside_block=True)
            elif name == "style" or name in names:
                self.places.append(("" if quoted else "unquoted", (start, end)))


def _rewrite_places(text: str, rewrite: Callable[[str, str], str]) -> str:
    result = text
    places = _StyleLocator(text).places
    for name, (start, end) in sorted(places, key=lambda item: item[1], reverse=True):
        old = text[start:end]
        new = rewrite(name, old)
        if new != old and name == "unquoted":
            new = f'"{new}"'
        result = result[:start] + new + result[end:]
    return result


def normalize_animation_colors(html_text: str) -> str:
    """把样式位置上的 HEX/RGB/HSL 换成 OKLCH。"""
    return _rewrite_places(html_text, _normalize_css_value)


def has_disallowed_style_color(html_text: str) -> bool:
    return any(
        _has_disallowed_color(html_text[start:end])
        for _, (start, end) in _StyleLocator(html_text).places
    )
