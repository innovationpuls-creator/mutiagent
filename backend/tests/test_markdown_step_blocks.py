from app.orchestration.agents.course_resources.common import (
    _normalize_markdown_step_blocks,
)


def test_step_heading_stays_on_its_own_line_when_steps_are_marked() -> None:
    markdown = "## 步骤讲解\n**步骤 1：读接口。** 先看操作。\n\n## 练习任务\n- 练习"
    result = _normalize_markdown_step_blocks(markdown)
    assert "## 步骤讲解\n\n**步骤 1" in result
    assert "\n\n## 练习任务" in result


def test_step_heading_stays_on_its_own_line_when_steps_are_numbered_for_it() -> None:
    markdown = "## 步骤讲解\n先看操作。\n\n再看实现。\n\n## 练习任务\n- 练习"
    result = _normalize_markdown_step_blocks(markdown)
    first_line_after_heading = result.split("## 步骤讲解", 1)[1].lstrip("\n")
    assert result.split("## 步骤讲解", 1)[1].startswith("\n\n")
    assert first_line_after_heading.startswith("第一步：先看操作")
