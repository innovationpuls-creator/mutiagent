from __future__ import annotations

from copy import deepcopy
from datetime import datetime, timezone

from app.orchestration.contracts import PhaseName

#: 正在重新生成的小节：``{section_id: {"focus", "started_at", 各阶段的新结果}}``。
#: 新一版拼装成功才替换正式内容，在那之前页面、测验、助教和报告读到的都是旧版。
SECTION_REGENERATIONS_KEY = "section_regenerations"


def update_section_phase_checkpoint(
    outline: dict,
    *,
    section_id: str,
    phase: PhaseName,
    status: str,
    output_refs: dict[str, object] | None = None,
    quality_result: dict[str, object] | None = None,
    failure_reason: str = "",
    updated_at: str | None = None,
) -> dict:
    updated = deepcopy(outline)
    checkpoints = updated.setdefault("section_resource_checkpoints", {})
    if not isinstance(checkpoints, dict):
        checkpoints = {}
        updated["section_resource_checkpoints"] = checkpoints
    section_checkpoints = checkpoints.setdefault(section_id, {})
    if not isinstance(section_checkpoints, dict):
        section_checkpoints = {}
        checkpoints[section_id] = section_checkpoints

    checkpoint = {
        "status": status,
        "updated_at": updated_at or datetime.now(timezone.utc).isoformat(),
        "output_refs": output_refs or {},
        "quality_result": quality_result or {},
    }
    if failure_reason:
        checkpoint["failure_reason"] = failure_reason
    section_checkpoints[phase] = checkpoint
    return updated


def section_regeneration(outline: dict, section_id: str) -> dict | None:
    """这一节还没拼装完的重新生成；没有则为 None。"""
    records = outline.get(SECTION_REGENERATIONS_KEY)
    record = records.get(section_id) if isinstance(records, dict) else None
    return record if isinstance(record, dict) else None


def start_section_regeneration(outline: dict, section_id: str, focus: str) -> None:
    """就地改写 ``outline``：这一节从头重做，正式内容不动。"""
    records = outline.get(SECTION_REGENERATIONS_KEY)
    if not isinstance(records, dict):
        records = outline[SECTION_REGENERATIONS_KEY] = {}
    records[section_id] = {
        "focus": focus,
        "started_at": datetime.now(timezone.utc).isoformat(),
    }
    for key in ("section_resource_checkpoints", "section_resource_errors"):
        stored = outline.get(key)
        if isinstance(stored, dict):
            stored.pop(section_id, None)


def finish_section_regeneration(outline: dict, section_id: str) -> None:
    """就地改写 ``outline``：新一版已经替换正式内容，清掉这一节的记录。"""
    records = outline.get(SECTION_REGENERATIONS_KEY)
    if isinstance(records, dict):
        records.pop(section_id, None)
        if not records:
            outline.pop(SECTION_REGENERATIONS_KEY)


def _left_behind(outline: dict, section_id: str) -> bool:
    """旧数据没有重新生成记录：已有讲解却带着失败，或正文比拼装结果更新。"""
    errors = outline.get("section_resource_errors")
    if isinstance(errors, dict) and section_id in errors:
        return True
    checkpoints = outline.get("section_resource_checkpoints")
    phases = checkpoints.get(section_id) if isinstance(checkpoints, dict) else None
    if not isinstance(phases, dict):
        return False
    markdown, compose = (
        str((phases.get(phase) or {}).get("updated_at") or "")
        for phase in ("markdown", "compose")
    )
    return bool(compose) and markdown > compose


def regenerating_section_ids(outline: object) -> list[str]:
    """重新生成没有完成的小节，按大纲顺序；没有讲解的首次生成不算。"""
    if not isinstance(outline, dict):
        return []
    composed = outline.get("section_composed_markdowns")
    composed = composed if isinstance(composed, dict) else {}
    sections = outline.get("sections")
    ids = [
        str(section.get("section_id") or "").strip()
        for section in (sections if isinstance(sections, list) else [])
        if isinstance(section, dict)
    ]
    return [
        section_id
        for section_id in ids
        if section_regeneration(outline, section_id) is not None
        or (section_id in composed and _left_behind(outline, section_id))
    ]
