"""学生画像的读写。

已完成的画像和“正在补充信息”的草稿分开：草稿放在 profile_data 的
`pending_draft` 键下，读取画像时会去掉它；草稿写满并保存为 basic_profile 后清除。
还没有完整画像时，collecting 记录本身就是画像行。
"""

from __future__ import annotations

from datetime import datetime, timezone

from sqlmodel import Session

from app.models import UserProfile
from app.orchestration.grade_contract import (
    canonical_grade,
    is_complete_profile_data,
    unsupported_current_grade_error,
)
from app.services.student_lock import lock_student

DRAFT_KEY = "pending_draft"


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


def get_profile_draft(session: Session, user_uid: str) -> dict | None:
    """已有完整画像时，尚未写回的补充草稿。"""
    row = session.get(UserProfile, user_uid)
    if row is None or not isinstance(row.profile_data, dict):
        return None
    draft = row.profile_data.get(DRAFT_KEY)
    return draft if isinstance(draft, dict) else None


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


def save_student_profile(session: Session, user_uid: str, profile_data: dict) -> dict:
    """保存画像或草稿。画像变化不影响已生成的大纲、讲解和进度。"""
    lock_student(session, user_uid)
    row = session.get(UserProfile, user_uid)
    is_draft = (
        profile_data.get("type") == "collecting"
        and row is not None
        and is_complete_profile_data(row.profile_data)
    )
    if is_draft:
        row.profile_data = {**row.profile_data, DRAFT_KEY: profile_data}
        row.updated_at = datetime.now(timezone.utc)
        session.add(row)
    else:
        upsert_user_profile(
            session, user_uid, public_profile(profile_data) or {}, commit=False
        )
    session.commit()
    return {"saved": True, "type": profile_data.get("type"), "as_draft": is_draft}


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
    updated = _with_grade(row.profile_data, grade)
    draft = updated.get(DRAFT_KEY)
    if isinstance(draft, dict):
        updated[DRAFT_KEY] = _with_grade(draft, grade)
    row.profile_data = updated
    row.updated_at = datetime.now(timezone.utc)
    session.add(row)
    session.commit()
    return grade
