"""「步骤讲解」的结构规则：判断能不能跟着做，以及整理标题与表头的排版。"""

from __future__ import annotations

import re

MIN_STEPS = 3
STEP_STRUCTURE_ISSUE = (
    "步骤讲解缺少可以跟着做的分步结构：请写成至少 3 步的编号步骤、"
    "至少 3 个分步小标题（### ）、表格或代码块之一。"
)
_NUMBER = r"[\d一二三四五六七八九十]+"
_TABLE_ROW = re.compile(r"^\s*\|.*\|\s*$", re.MULTILINE)
_STEP_FORMS = (
    re.compile(r"^\s*(?:\*\*)?\d+[.、)）]\s*\S", re.MULTILINE),
    re.compile(r"^#{3,6}\s+\S", re.MULTILINE),
    re.compile(
        rf"^\s*(?:[-*]\s+)?(?:\*\*)?(?:第{_NUMBER}步|步骤\s*{_NUMBER}|step\s*\d+)",
        re.MULTILINE | re.IGNORECASE,
    ),
)
_HEADING = re.compile(r"^##\s+(.+?)\s*$", re.MULTILINE)


def has_followable_steps(body: str) -> bool:
    if _TABLE_ROW.search(body) or "```" in body:
        return True
    return any(len(form.findall(body)) >= MIN_STEPS for form in _STEP_FORMS)


def _with_table_header(body: str) -> str:
    """表格漏写表头、直接从分隔行开始时补上表头，否则无法渲染。"""
    if re.match(r"\|\s*-{3,}", body):
        return f"| 步骤 | 输入材料 | 具体动作 | 产出物 | 验收方式 |\n{body}"
    return body


def _normalize_markdown_step_blocks(markdown: str) -> str:
    """只整理排版，不改写内容；结构不合格的正文原样留给质量检查退回。"""
    matches = list(_HEADING.finditer(markdown))
    for index, match in enumerate(matches):
        if not match.group(1).strip().startswith("步骤讲解"):
            continue
        end = matches[index + 1].start() if index + 1 < len(matches) else len(markdown)
        body = markdown[match.end() : end].strip()
        if not body:
            return markdown
        # 标题行之后要换行：正文已 strip，直接拼接会并进 "## 步骤讲解" 标题。
        return (
            f"{markdown[: match.end()]}\n\n{_with_table_header(body)}"
            f"\n\n{markdown[end:].lstrip()}"
        )
    return markdown
