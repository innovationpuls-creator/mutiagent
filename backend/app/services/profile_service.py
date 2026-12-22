"""学生画像的读写。

已保存的画像在 UserProfile；补充中的草稿存在所属会话的
`session_state.profile_draft`（草稿、起始画像、版本），写满后合并进画像并清除。
"""

from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4

from sqlmodel import Session

from app.models import ConversationSession, UserProfile
from app.orchestration.grade_contract import (
    canonical_grade,
    is_complete_profile_data,
    unsupported_current_grade_error,
)
from app.services.student_lock import lock_student

# 旧数据里按学生只存一份的草稿；现在草稿存在会话里，读取画像时忽略它。
DRAFT_KEY = "pending_draft"
FIELD_CONFLICT = (
    "你的画像刚在别处更新过，这次修改没有保存。请重试，或重新说明要改的内容。"
)


class ProfileNotReadyError(ValueError):
    """还没有完整画像，不能单独改年级。"""


class UnsupportedGradeError(ValueError):
    """年级不在支持范围；说明可以直接给学生看。"""


def public_profile(profile_data: object) -> dict | None:
    if not isinstance(profile_data, dict):
        return None
    return {key: value for key, value in profile_data.items() if key != DRAFT_KEY}


def get_user_profile(session: Session, user_uid: str) -> dict | None:
    row = session.get(UserProfile, user_uid)
    return public_profile(row.profile_data) if row is not None else None


def upsert_user_profile(
    session: Session, user_uid: str, profile_data: dict, *, commit: bool = True
) -> UserProfile:
    now = datetime.now(timezone.utc)
    profile_text = profile_data.get("summary_text", profile_data.get("text", ""))
    row = session.get(UserProfile, user_uid)
    if row is None:
        row = UserProfile(
            user_uid=user_uid,
            profile_data=profile_data,
            profile_text=profile_text,
            created_at=now,
            updated_at=now,
        )
    else:
        row.profile_data = profile_data
        row.profile_text = profile_text
        row.updated_at = now
    session.add(row)
    session.flush()
    if commit:
        session.commit()
        session.refresh(row)
    return row


def _with_grade(profile_data: dict, grade: str) -> dict:
    confirmed = profile_data.get("confirmed_info")
    confirmed = confirmed if isinstance(confirmed, dict) else {}
    return {**profile_data, "confirmed_info": {**confirmed, "current_grade": grade}}


def update_current_grade(session: Session, user_uid: str, current_grade: str) -> str:
    """只改画像里的年级，返回规范写法；其他画像字段和各年级的学习数据都不动。"""
    grade = canonical_grade(current_grade)
    if not grade:
        raise UnsupportedGradeError(unsupported_current_grade_error(current_grade))
    lock_student(session, user_uid)
    row = session.get(UserProfile, user_uid)
    if row is None or not is_complete_profile_data(row.profile_data):
        raise ProfileNotReadyError("请先完成学习画像，再更新年级。")
    row.profile_data = _with_grade(row.profile_data, grade)
    row.updated_at = datetime.now(timezone.utc)
    session.add(row)
    session.commit()
    return grade


class ProfileConflictError(ValueError):
    """这一轮的画像修改和别处的修改冲突；说明可以直接给学生看。"""


class ProfileFieldConflictError(ProfileConflictError):
    """本轮要改的字段已在别处改过，按旧基准写的草稿不能再用。"""


def _field_version(profile: dict, key: str) -> tuple:
    value = profile.get("confirmed_info", {}).get(key)
    if key == "current_grade":
        value = canonical_grade(value) or value
    return value, key in (profile.get("defaulted_fields") or [])


def merge_profile_update(
    current: dict | None, base: dict | None, proposed: dict
) -> dict:
    """只写回本轮改过的字段；同一字段在别处也改过时报冲突。"""
    current, base = current or {}, base or {}
    fields = proposed["confirmed_info"]
    merged = dict(current.get("confirmed_info", {}))
    defaults = set(current.get("defaulted_fields") or [])
    for key in fields:
        previous = _field_version(base, key)
        latest = _field_version(current, key)
        desired = _field_version(proposed, key)
        if desired == previous:
            continue
        if latest != previous and latest != desired:
            raise ProfileFieldConflictError(FIELD_CONFLICT)
        merged[key] = desired[0]
        if desired[1]:
            defaults.add(key)
        else:
            defaults.discard(key)
    result = {
        **proposed,
        "confirmed_info": merged,
        "defaulted_fields": sorted(defaults),
    }
    if not is_complete_profile_data(result):
        raise ProfileFieldConflictError(FIELD_CONFLICT)
    if merged != fields:
        # 总结是按旧快照写的，不再准确；按默认补全的说明仍然有效。
        summary = "学习画像已更新。"
        note = proposed["text"].removeprefix(proposed["summary_text"])
        result.update(text=summary + note, summary_text=summary)
    return result


def save_profile_turn(
    session: Session, row: ConversationSession, update: dict, patch: dict
) -> str | None:
    """在本轮事务里保存会话草稿或完整画像；返回实际保存的回复文字。"""
    draft = (row.session_state or {}).get("profile_draft")
    if update.get("draft_version") != (draft["version"] if draft else None):
        raise ProfileConflictError("这个对话的画像追问已更新，请刷新页面后重试。")
    base = draft["base"] if draft else update.get("base")
    proposed = update["profile"]
    if proposed.get("type") == "collecting":
        patch["profile_draft"] = {
            "version": uuid4().hex,
            "base": base,
            "profile": proposed,
        }
        return None
    if proposed.get("type") != "basic_profile":
        raise ValueError("画像类型无效")
    current = session.get(UserProfile, row.user_uid, populate_existing=True)
    profile = merge_profile_update(
        public_profile(current.profile_data) if current else None, base, proposed
    )
    upsert_user_profile(session, row.user_uid, profile, commit=False)
    patch["profile_draft"] = None
    return profile["text"]
