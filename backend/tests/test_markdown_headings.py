"""讲解正文按二级标题切段：代码块里的“## ”不是标题，多写的小节并入前一段。"""

from __future__ import annotations

import pytest

from app.orchestration.agents.course_resources import markdown as markdown_mod
from app.services import resource_service

SECTION = {
    "section_id": "1.1",
    "parent_section_id": "1",
    "depth": 2,
    "title": "描述统计",
    "source_mode": "general",
}
CHECKS = "\n".join(f"- [ ] 能说明第 {i} 个指标" for i in range(1, 5))
STEPS = "1. 读入数据\n2. 计算均值\n3. 解释结果"


def _document(steps: str = STEPS, *, checks: str = CHECKS, tail: str = "") -> str:
    return (
        "# 1.1 描述统计\n\n## 学习目标\n看懂均值。\n\n## 核心概念\n均值是平均水平。\n\n"
        f"## 步骤讲解\n{steps}\n\n## 练习任务\n计算一组均值。\n\n"
        f"## 检查标准\n{checks}\n{tail}"
    )


@pytest.fixture
def validate(monkeypatch):
    monkeypatch.setattr(
        resource_service, "_load", lambda *_: {"sections": [SECTION], "course_id": "c"}
    )
    return lambda text: resource_service.validate_markdown(None, "u", "c", "1.1", text)


@pytest.mark.parametrize(
    ("opening", "closing"),
    [("```r", "```"), ("~~~python", "~~~"), ("````bash", "````"), ("- ```r", "  ```")],
)
def test_comments_in_code_blocks_are_not_headings(validate, opening, closing) -> None:
    code = (
        f"{opening}\nx <- c(1, 2, 3)\n## 计算均值\n## 练习任务\n# 甲 ## 乙\n"
        f"mean(x)\n{closing}"
    )
    result = validate(_document(f"{STEPS}\n\n{code}\n\n围栏后的重要解释。"))
    assert result["ok"] is True, result
    markdown = result["value"]["markdown"]
    assert f"{code}\n\n围栏后的重要解释。" in markdown
    steps = markdown_mod._markdown_section_body(markdown, "步骤讲解")
    assert "mean(x)" in steps and "围栏后的重要解释" in steps
    assert markdown_mod._markdown_section_body(markdown, "练习任务").startswith(
        "计算一组均值。"
    )


def test_a_shorter_fence_inside_a_longer_one_does_not_close_it(validate) -> None:
    code = "````text\n```r\n## 注释\n```\n````"
    result = validate(_document(f"{STEPS}\n\n{code}\n\n后续解释。"))
    assert result["ok"] is True, result
    assert f"{code}\n\n后续解释。" in result["value"]["markdown"]


def test_extra_sections_join_the_previous_required_section(validate) -> None:
    extra = "## 常见错误\n先别删空值。\n\n### 错误一\n忘记单位。\n\n```r\n## 注释\n```"
    text = _document(f"{STEPS}\n\n{extra}", tail="\n## 来源与流变\n补充说明。\n")
    text = text.replace("## 学习目标", "## 导入\n先看一个例子。\n\n## 学习目标")
    result = validate(text)
    assert result["ok"] is True, result
    markdown = result["value"]["markdown"]

    def body(heading: str) -> str:
        return markdown_mod._markdown_section_body(markdown, heading)

    assert "### 导入\n先看一个例子。" in body("学习目标")
    assert "### 常见错误\n先别删空值。\n\n#### 错误一\n忘记单位。" in body("步骤讲解")
    assert "```r\n## 注释\n```" in body("步骤讲解")
    assert "### 来源与流变\n补充说明。" in body("检查标准")


def test_a_section_written_after_the_source_is_kept(validate) -> None:
    tail = "\n## 来源\n- 模型写的来源\n\n## 拓展阅读\n看看方差。\n"
    result = validate(_document(tail=tail))
    assert result["ok"] is True, result
    markdown = result["value"]["markdown"]
    assert "### 拓展阅读\n看看方差。" in markdown
    assert "模型写的来源" not in markdown
    assert markdown.count("## 来源") == 1


def test_a_required_section_written_twice_keeps_both_parts(validate) -> None:
    result = validate(_document(tail="\n## 练习任务\n再算一次中位数。\n"))
    assert result["ok"] is True, result
    markdown = result["value"]["markdown"]
    exercise = markdown_mod._markdown_section_body(markdown, "练习任务")
    assert "计算一组均值。" in exercise and "再算一次中位数。" in exercise


def test_unticked_checklist_leaves_the_joined_section_alone(validate) -> None:
    checks = "1. 会算均值\n2. 会读图\n3. 会解释\n4. 会比较"
    tail = "\n## 常见错误\n先别删空值。\n\n```r\n## 注释\nmean(x)\n```\n"
    result = validate(_document(checks=checks, tail=tail))
    assert result["ok"] is True, result
    markdown = result["value"]["markdown"]
    assert "- [ ] 会比较" in markdown
    assert "### 常见错误\n先别删空值。\n\n```r\n## 注释\nmean(x)\n```" in markdown


@pytest.mark.parametrize(
    "steps",
    [
        f"{STEPS}\n\n```r\nmean(x)",
        f"{STEPS}\n\n~~~r\nmean(x)\n```",
        # 前一个没有闭合，后面又开了一个。
        f"{STEPS}\n\n```r\nmean(x)\n\n接着看：\n\n```python\nprint(1)\n```",
    ],
)
def test_an_unclosed_code_block_goes_back_to_the_model(validate, steps) -> None:
    result = validate(_document(steps))
    assert result["ok"] is False
    assert "没有闭合" in result["issue"] and "步骤讲解" in result["issue"]
    # 围栏没闭合时其余各段照常识别，不会连带报“正文为空”。
    assert "为空" not in result["issue"]


def test_missing_placeholders_are_not_inserted_into_a_code_block() -> None:
    code = "```md\n## 练习任务\n```"
    data = markdown_mod._normalize_markdown_resources(
        {"markdown": _document(f"{STEPS}\n\n{code}")}, SECTION
    )
    assert code in data["markdown"]


def test_a_plan_may_point_at_a_joined_section(validate) -> None:
    from tests.test_internal_resources_api import _ANIMATION_BRIEF, _VIDEO_BRIEF

    result = resource_service.validate_markdown(
        None,
        "u",
        "c",
        "1.1",
        _document(f"{STEPS}\n\n## 常见错误\n先别删空值。"),
        video_briefs=[{**_VIDEO_BRIEF, "target_markdown_heading": "常见错误"}],
        animation_briefs=[_ANIMATION_BRIEF],
    )
    assert result["ok"] is True, result


@pytest.mark.parametrize(
    "extra", ["", "\n\n```r\n## 注释\nmean(x)\n```\n\n围栏后的解释。"]
)
def test_a_document_wrapped_in_a_markdown_block_is_unwrapped(validate, extra) -> None:
    wrapped = f"```markdown\n{_document(STEPS + extra)}\n```"
    for text in (wrapped, f"正文如下：\n{wrapped}\n\n<!-- 备注 -->"):
        result = validate(text)
        assert result["ok"] is True, result
        assert f"{STEPS}{extra}" in result["value"]["markdown"]


def _step_sections(marker: str, *titles: str) -> str:
    return "\n\n".join(
        f"{marker.format(f'步骤 {index} {title}')}\n做第 {index} 件事。"
        for index, title in enumerate(titles, 1)
    )


@pytest.mark.parametrize("marker", ["### {}", "#### {}", "**{}**", "## {}"])
@pytest.mark.parametrize(
    "title", ["回顾核心概念", "对照检查标准自查", "完成练习任务", "重看本节目标"]
)
def test_a_step_that_mentions_a_section_name_stays_in_place(
    validate, marker, title
) -> None:
    steps = _step_sections(marker, "读入", "计算", "解释", title, "写出结论")
    result = validate(_document(f"按顺序做。\n\n{steps}\n\n1. 甲\n2. 乙\n3. 丙"))
    assert result["ok"] is True, result
    body = markdown_mod._markdown_section_body(result["value"]["markdown"], "步骤讲解")
    positions = [body.find(f"做第 {index} 件事。") for index in range(1, 6)]
    assert -1 not in positions and positions == sorted(positions)
    assert title in body


@pytest.mark.parametrize(
    "line", ["### 4. 核心概念", "**检查标准**：结果等于 3", "练习任务：先做第一题"]
)
def test_a_minor_title_equal_to_an_existing_section_is_not_promoted(
    validate, line
) -> None:
    result = validate(_document(f"{STEPS}\n\n{line}\n\n接着写结论。"))
    assert result["ok"] is True, result
    body = markdown_mod._markdown_section_body(result["value"]["markdown"], "步骤讲解")
    assert f"{line}\n\n接着写结论。" in body


@pytest.mark.parametrize(
    ("standard", "written"),
    [
        ("## 学习目标", "## 🎯 本节目标"),
        ("## 学习目标", "## 一、学习目标"),
        ("## 核心概念", "## 1.2 核心概念"),
        ("## 核心概念", "## 理解核心概念"),
        ("## 核心概念", "### 💡 核心概念：为什么需要均值"),
        ("## 步骤讲解", "## 🛠️ 实践步骤：三步拆解法"),
        ("## 练习任务", "## **练习任务**"),
        ("## 练习任务", "### 4. 练习任务"),
        ("## 练习任务", "**练习任务**"),
        ("## 检查标准", "## 第五部分 检查标准与交付物"),
        ("## 检查标准", "检查标准："),
    ],
)
def test_section_title_variants_are_still_recognised(
    validate, standard, written
) -> None:
    result = validate(_document().replace(standard, written))
    assert result["ok"] is True, result
    assert f"{standard}\n" in result["value"]["markdown"]


def test_text_written_on_the_section_title_line_is_kept(validate) -> None:
    text = _document(f"{STEPS}\n4. 复查").replace(
        "## 步骤讲解\n", "## 步骤讲解**步骤 1：读入与清洗**\n"
    )
    result = validate(text)
    assert result["ok"] is True, result
    assert "**步骤 1：读入与清洗**" in result["value"]["markdown"]
