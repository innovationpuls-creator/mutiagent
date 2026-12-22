from __future__ import annotations

import json
from pathlib import Path

import pytest

from app.orchestration.grade_contract import (
    canonical_grade,
    grade_display_name,
    grade_year_from_current_grade,
    is_supported_current_grade,
    next_grade,
    unsupported_current_grade_error,
)

CASES = json.loads(
    (
        Path(__file__).resolve().parents[2] / "contracts/internal/grade-cases.json"
    ).read_text("utf8")
)["cases"]


@pytest.mark.parametrize("case", CASES, ids=lambda case: case["text"] or "空")
def test_shared_grade_cases(case: dict) -> None:
    assert grade_year_from_current_grade(case["text"]) == case["grade_year"]
    assert is_supported_current_grade(case["text"]) is bool(case["grade_year"])


def test_canonical_and_next_grade() -> None:
    assert canonical_grade("我是大2") == "大二"
    assert canonical_grade("大专二年级") == "专科二年级"
    assert canonical_grade("研一") == ""
    assert next_grade("大一") == "大二"
    assert next_grade("专科二年级") == "专科三年级"
    assert next_grade("专科三年级") == ""
    assert next_grade("大四") == ""
    assert next_grade("大五") == ""


def test_display_name_follows_the_students_own_track() -> None:
    assert grade_display_name("year_2", "大专二年级") == "专科二年级"
    assert grade_display_name("year_5") == "大五"
    # 画像已经升到别的年级时，旧学年仍按学年本身称呼。
    assert grade_display_name("year_1", "大二") == "大一"


def test_unsupported_message_names_the_grade_and_the_range() -> None:
    message = unsupported_current_grade_error("研一")
    assert "「研一」" in message
    assert "本科大一到大五、专科一到三年级" in message
    assert "暂不支持研究生" in message
