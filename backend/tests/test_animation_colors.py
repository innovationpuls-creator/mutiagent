from __future__ import annotations

import pytest

from app.orchestration.agents.course_resources.animation_colors import (
    has_disallowed_style_color,
    normalize_animation_colors,
)


@pytest.mark.parametrize(
    "html_text",
    [
        "<p>品红是 #FF00FF，即 rgb(255,0,255)，也写作 hsl(300 100% 50%)</p>",
        "<p>甲 &#8594; 乙 &#x2192; 丙</p>",
        '<rect fill="url(#fade)"/><use href="#face"/><a href="#add">跳转</a>',
        "<style>#add{opacity:1} a#fade:hover{opacity:0}</style>",
        '<style>.a::after{content:"#fff"} .b{background:url(#abc)}</style>',
        "<style>/* 原来是 color:#fff; */.a{opacity:1}</style>",
        '<p title="color:#fff" data-note="fill=#fff">文字</p>',
        "<script>const label = '#ffffff';</script>",
        '<i data-swatch style="background:oklch(70% 0.3 330)"></i>',
    ],
)
def test_text_entities_selectors_and_references_are_not_colors(html_text) -> None:
    assert normalize_animation_colors(html_text) == html_text
    assert has_disallowed_style_color(html_text) is False


@pytest.mark.parametrize(
    "html_text",
    [
        "<style>.a{color:#fff}</style>",
        "<style>@media (min-width:1px){.a:hover{border:1px solid #123456;}}</style>",
        "<style>\n.a{\n  --ink: #abc;\n  box-shadow:0 1px rgba(0,0,0,.2)\n}</style>",
        "<style>.a{color:rgb(var(--r) 0 0)}</style>",
        '<p style="background:url(#a);color:hsl(1 2% 3%)">字</p>',
        "<circle stroke='#f00'/>",
        "<circle fill=#f00 r=3></circle>",
        "<p style=color:#f00>字</p>",
        '<animate attributeName="fill" values="#f00;#0f0"/>',
    ],
)
def test_real_style_positions_are_detected_and_converted(html_text) -> None:
    assert has_disallowed_style_color(html_text) is True
    converted = normalize_animation_colors(html_text)
    assert has_disallowed_style_color(converted) is False
    assert "oklch(" in converted
    assert normalize_animation_colors(converted) == converted


def test_only_the_color_itself_changes() -> None:
    html_text = (
        '<p>第一行 #fff</p>\n<p style="color: #fff; top:0">第二行 &#8594;</p>\n'
        "<circle fill=#f00 r=3></circle>"
    )
    assert normalize_animation_colors(html_text) == (
        '<p>第一行 #fff</p>\n<p style="color: oklch(72% 0.08 240); top:0">'
        "第二行 &#8594;</p>\n"
        '<circle fill="oklch(72% 0.08 240)" r=3></circle>'
    )


def test_named_white_and_black_backgrounds_follow_the_palette() -> None:
    converted = normalize_animation_colors(
        "<style>.a{background:white;color:black;white-space:nowrap}</style>"
    )
    assert converted == (
        "<style>.a{background:oklch(98% 0.01 90);color:oklch(18% 0.01 240);"
        "white-space:nowrap}</style>"
    )
