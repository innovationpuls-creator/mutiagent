import pytest

from app.orchestration.agents.course_resources.markdown_steps import (
    _normalize_markdown_step_blocks,
    has_followable_steps,
)


def test_step_heading_stays_on_its_own_line_when_steps_are_marked() -> None:
    markdown = "## 步骤讲解\n**步骤 1：读接口。** 先看操作。\n\n## 练习任务\n- 练习"
    result = _normalize_markdown_step_blocks(markdown)
    assert "## 步骤讲解\n\n**步骤 1" in result
    assert "\n\n## 练习任务" in result


def test_plain_paragraphs_are_left_for_the_quality_check() -> None:
    """程序不再给普通段落硬加“第一步”：那会让没有步骤的正文也通过检查。"""
    markdown = "## 步骤讲解\n先看操作。\n\n再看实现。\n\n## 练习任务\n- 练习"
    result = _normalize_markdown_step_blocks(markdown)
    assert "## 步骤讲解\n\n先看操作。\n\n再看实现。" in result
    assert "第一步" not in result


def test_step_subheadings_keep_their_markup() -> None:
    markdown = "## 步骤讲解\n### 步骤一\n甲\n\n### 步骤二\n乙\n\n## 练习任务\n- 练习"
    assert "### 步骤一\n甲\n\n### 步骤二" in _normalize_markdown_step_blocks(markdown)


_PROSE = "先看材料的作者和年代，再比较不同记载，最后写出自己的判断。"


@pytest.mark.parametrize(
    ("body", "followable"),
    [
        ("1. 核对身份\n2. 测量\n3. 记录", True),
        ("### 辨认史料\n甲\n\n### 比对记载\n乙\n\n### 得出判断\n丙", True),
        ("**步骤一：** 读题\n\n**步骤二：** 列式\n\n**步骤三：** 验算", True),
        ("第一步：读条文\n\n第二步：找要件\n\n第三步：下结论", True),
        ("| 步骤 | 做法 |\n| --- | --- |\n| 1 | 读题 |", True),
        ("```python\nprint(1)\n```", True),
        ("1. 只有两步\n2. 不够", False),
        (_PROSE, False),
        (f"{_PROSE}\n\n{_PROSE}\n\n{_PROSE}", False),
    ],
)
def test_any_followable_structure_is_accepted(body: str, followable: bool) -> None:
    assert has_followable_steps(body) is followable
