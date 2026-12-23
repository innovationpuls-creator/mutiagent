from __future__ import annotations

from datetime import datetime, timezone

from sqlmodel import Session, select

from app.models import ConversationSession


def load_session(session: Session, session_id: str) -> ConversationSession | None:
    return session.get(ConversationSession, session_id)


def lock_session(session: Session, session_id: str) -> ConversationSession | None:
    return session.exec(
        select(ConversationSession)
        .where(ConversationSession.session_id == session_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    ).first()


def _require_locked_session(session: Session, session_id: str) -> ConversationSession:
    row = lock_session(session, session_id)
    if row is None:
        raise ValueError(f"Conversation session {session_id} not found")
    return row


def latest_learning_path_intake(messages: list[dict]) -> dict | None:
    for message in reversed(messages):
        if isinstance(message, dict) and message.get("type") == "learning_path_intake":
            return message
    return None


def load_or_create_session(
    session: Session, session_id: str, user_uid: str
) -> ConversationSession:
    row = session.get(ConversationSession, session_id)
    if row is not None:
        if row.user_uid != user_uid:
            raise ValueError(
                f"Conversation session {session_id} does not belong to user {user_uid}"
            )
        return row

    now = datetime.now(timezone.utc)
    row = ConversationSession(
        session_id=session_id,
        user_uid=user_uid,
        messages=[],
        created_at=now,
        updated_at=now,
    )
    session.add(row)
    session.commit()
    session.refresh(row)
    return row


def replace_latest_learning_path_intake(
    session: Session, session_id: str, intake: dict
) -> ConversationSession:
    row = _require_locked_session(session, session_id)
    row.messages = [
        message
        for message in row.messages
        if not (
            isinstance(message, dict) and message.get("type") == "learning_path_intake"
        )
    ] + [intake]
    row.updated_at = datetime.now(timezone.utc)
    session.add(row)
    session.commit()
    session.refresh(row)
    return row


def append_messages(
    session: Session, session_id: str, new_messages: list[dict]
) -> ConversationSession:
    row = _require_locked_session(session, session_id)
    row.messages = (row.messages or []) + new_messages
    row.updated_at = datetime.now(timezone.utc)
    session.add(row)
    session.commit()
    session.refresh(row)
    return row


def update_session_state(
    session: Session, session_id: str, patch: dict
) -> ConversationSession:
    """Shallow-merge ``patch`` into ``session_state`` (``None`` deletes a key)."""
    row = _require_locked_session(session, session_id)
    apply_session_state_patch(row, patch)
    row.updated_at = datetime.now(timezone.utc)
    session.add(row)
    session.commit()
    session.refresh(row)
    return row


def apply_session_state_patch(row: ConversationSession, patch: dict) -> None:
    merged = dict(row.session_state or {})
    for key, value in patch.items():
        if value is None:
            merged.pop(key, None)
        else:
            merged[key] = value
    row.session_state = merged
