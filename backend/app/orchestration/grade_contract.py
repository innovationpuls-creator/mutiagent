"""年级契约：文字年级到 year_1..year_5 的映射。

网关 `profileContract.ts` 与前端 `lib/profileContract.ts` 是同一套规则，三处共用
`contracts/internal/grade-cases.json` 的用例，改规则时要一起改。
"""

from __future__ import annotations

import re
import unicodedata

YEAR_ORDER = ("year_1", "year_2", "year_3", "year_4", "year_5")
YEAR_INDEX = {grade_year: index for index, grade_year in enumerate(YEAR_ORDER)}
GRADE_NAMES = {
    "year_1": "大一",
    "year_2": "大二",
    "year_3": "大三",
    "year_4": "大四",
    "year_5": "大五",
}
SUPPORTED_GRADES_TEXT = "本科大一到大五、专科一到三年级"

_DIGITS = "一二三四五"
_JUNIOR_YEARS = 3
# 先排除不在范围内的学段，再认年级；否则“研究生一年级”会被当成大一。
_OTHER_STAGES = re.compile(
    r"研究生|硕士|博士|(?:^|[^考])研[一二三1-3]|[硕博高初][一二三四1-4]"
    r"|高中|初中|小学|中专|中职|中技|技校|职高|预科"
)
_JUNIOR = re.compile(r"专科|大专|高职|专[一二三1-3]")
_GRADE_NUMBER = re.compile(
    r"[大专]([一二三四五1-5])(?!\d)|(?:^|[^十\d])([一二三四五1-5])年级"
)


def _parse_grade(current_grade: object) -> tuple[int, bool] | None:
    """(第几年, 是否专科)；不支持或说法前后矛盾时为 None。"""
    text = unicodedata.normalize("NFKC", str(current_grade or ""))
    text = re.sub(r"\s+", "", text).replace("专升本", "")
    if not text or _OTHER_STAGES.search(text):
        return None
    numbers = {
        int(raw) if raw.isdigit() else _DIGITS.index(raw) + 1
        for raw in (a or b for a, b in _GRADE_NUMBER.findall(text))
    }
    if len(numbers) != 1:
        return None
    number = numbers.pop()
    is_junior = _JUNIOR.search(text) is not None
    if is_junior and number > _JUNIOR_YEARS:
        return None
    return number, is_junior


def _grade_label(number: int, is_junior: bool) -> str:
    digit = _DIGITS[number - 1]
    return f"专科{digit}年级" if is_junior else f"大{digit}"


def grade_year_from_current_grade(current_grade: object) -> str:
    parsed = _parse_grade(current_grade)
    return f"year_{parsed[0]}" if parsed else ""


def canonical_grade(current_grade: object) -> str:
    """“我是大2” -> “大二”，“大专二年级” -> “专科二年级”；不支持时为空串。"""
    parsed = _parse_grade(current_grade)
    return _grade_label(*parsed) if parsed else ""


def next_grade(current_grade: object) -> str:
    """下一学年的年级；到了毕业年级返回空串。

    大四之后不自动接大五：是否五年制只有学生自己知道，需要时由学生选择大五。
    """
    parsed = _parse_grade(current_grade)
    if parsed is None:
        return ""
    number, is_junior = parsed
    last = _JUNIOR_YEARS if is_junior else 4
    return _grade_label(number + 1, is_junior) if number < last else ""


def grade_display_name(grade_year: str, current_grade: object = "") -> str:
    """学年的显示名：专科学生显示“专科二年级”，其余按本科称呼。"""
    if grade_year_from_current_grade(current_grade) == grade_year:
        return canonical_grade(current_grade)
    return GRADE_NAMES.get(grade_year, grade_year)


def compare_grade_years(left_grade_year: str, right_grade_year: str) -> int:
    left_index = YEAR_INDEX.get(left_grade_year)
    right_index = YEAR_INDEX.get(right_grade_year)
    if left_index is None or right_index is None:
        return 0
    return (left_index > right_index) - (left_index < right_index)


def is_supported_current_grade(current_grade: object) -> bool:
    return _parse_grade(current_grade) is not None


def unsupported_current_grade_error(current_grade: object) -> str:
    head = f"当前学习路径支持{SUPPORTED_GRADES_TEXT}，暂不支持研究生、高中等其他阶段。"
    grade_text = str(current_grade or "").strip()
    if grade_text:
        return f"{head}你当前提供的年级是「{grade_text}」，请确认你现在的年级。"
    return f"{head}请先确认你现在的年级。"


REQUIRED_CONFIRMED_INFO_KEYS = frozenset(
    {
        "current_grade",
        "major",
        "learning_stage",
        "has_clear_goal",
        "learning_method_preference",
        "learning_pace_preference",
        "content_preference",
        "need_guidance",
        "knowledge_foundation",
        "strengths",
        "weaknesses",
        "experience",
        "short_term_goal",
        "long_term_goal",
        "weekly_available_time",
        "constraints",
    }
)


def is_complete_profile_data(profile: dict | None) -> bool:
    """A finished basic profile: every required field plus a supported grade."""
    if not isinstance(profile, dict) or profile.get("type") != "basic_profile":
        return False
    confirmed_info = profile.get("confirmed_info")
    if not isinstance(confirmed_info, dict):
        return False
    return REQUIRED_CONFIRMED_INFO_KEYS.issubset(
        confirmed_info.keys()
    ) and is_supported_current_grade(confirmed_info.get("current_grade"))
