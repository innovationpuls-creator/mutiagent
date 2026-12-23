from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlmodel import Session

from app.core.config import DEFAULT_INTERNAL_API_TOKEN
from app.database import DEMO_USER_UID
from app.main import create_app
from app.models import ChapterWeakness, ConversationSession
from app.services.profile_service import upsert_user_profile
from tests.postgres import postgresql_test_url

INTERNAL = {"X-Internal-Token": DEFAULT_INTERNAL_API_TOKEN}
CONFIRMED = {
    "current_grade": "大三",
    "major": "软件工程",
    "learning_stage": "有基础",
    "has_clear_goal": "是",
    "learning_method_preference": "项目驱动学习",
    "learning_pace_preference": "每天少量",
    "content_preference": ["代码实践"],
    "need_guidance": "需要轻量提醒",
    "knowledge_foundation": "有前后端基础",
    "strengths": "动手能力强",
    "weaknesses": "缺少项目经验",
    "experience": "有课程项目经验",
    "short_term_goal": "找工作",
    "long_term_goal": "成为全栈开发者",
    "weekly_available_time": "每周 6-10 小时",
    "constraints": "平时课程多",
}


def _profile() -> dict:
    return {
        "type": "basic_profile",
        "stage": "generated",
        "question_mode": "question_box",
        "confirmed_info": CONFIRMED,
        "defaulted_fields": [],
        "question_md": "下一步？",
        "question_box": {"question": "下一步？", "options": []},
        "text": "总结",
        "summary_text": "总结",
    }


@pytest.fixture
def ctx(tmp_path: Path):
    url = postgresql_test_url(tmp_path, "internal-chat")
    app = create_app(database_url=url)
    client = TestClient(app)
    engine = create_engine(url)
    return client, engine


def _new_session(
    engine, session_id: str, messages: list | None = None, **extra
) -> None:
    now = datetime.now(timezone.utc)
    with Session(engine) as session:
        session.add(
            ConversationSession(
                session_id=session_id,
                user_uid=DEMO_USER_UID,
                messages=messages or [],
                created_at=now,
                updated_at=now,
                **extra,
            )
        )
        session.commit()


def _human(text_: str) -> dict:
    return {"type": "human", "data": {"content": text_, "additional_kwargs": {}}}


def _ai(text_: str) -> dict:
    return {"type": "ai", "data": {"content": text_, "additional_kwargs": {}}}


def test_internal_chat_endpoints_require_token(ctx) -> None:
    client, _ = ctx
    url = f"/internal/chat/sessions/s1/context?user_uid={DEMO_USER_UID}"
    assert client.get(url).status_code == 401
    assert client.get(url, headers={"X-Internal-Token": "wrong"}).status_code == 403


def test_context_new_session_has_empty_state(ctx) -> None:
    client, engine = ctx
    _new_session(engine, "new-1")
    body = client.get(
        f"/internal/chat/sessions/new-1/context?user_uid={DEMO_USER_UID}",
        headers=INTERNAL,
    ).json()
    assert body["history"] == []
    assert body["session_state"] == {}
    assert body["profile"] is None
    assert body["has_complete_profile"] is False
    with engine.connect() as conn:
        stored = conn.execute(
            text(
                "select session_state from conversationsession where session_id='new-1'"
            )
        ).scalar_one()
    assert stored == {}


def test_context_reads_legacy_intake_and_marker_without_session_state(ctx) -> None:
    """AC-7: a legacy row (empty session_state, intake mixed into messages) restores."""
    client, engine = ctx
    intake = {"type": "learning_path_intake", "draft": {"courses": ["a"]}}
    marker = (
        "要重新生成吗？\n[LEAF_REGEN_PENDING]\ncourse_node_id: c1\n"
        "chapter_section_id: s1\n[/LEAF_REGEN_PENDING]"
    )
    _new_session(
        engine,
        "legacy-1",
        [_human("你好"), _ai("你好呀"), intake, _human("继续"), _ai(marker)],
    )
    body = client.get(
        f"/internal/chat/sessions/legacy-1/context?user_uid={DEMO_USER_UID}",
        headers=INTERNAL,
    ).json()
    assert [m["role"] for m in body["history"]] == [
        "user",
        "assistant",
        "user",
        "assistant",
    ]
    assert all(m["content"] != str(intake) for m in body["history"])
    assert body["session_state"]["learning_path_intake"] == intake


def test_explicit_session_state_wins_over_legacy(ctx) -> None:
    client, engine = ctx
    explicit = {"type": "learning_path_intake", "draft": {"v": "explicit"}}
    old = {"type": "learning_path_intake", "draft": {"v": "legacy"}}
    _new_session(
        engine,
        "mixed-1",
        [_human("hi"), old],
        session_state={"learning_path_intake": explicit},
    )
    body = client.get(
        f"/internal/chat/sessions/mixed-1/context?user_uid={DEMO_USER_UID}",
        headers=INTERNAL,
    ).json()
    assert body["session_state"]["learning_path_intake"] == explicit


def test_context_rejects_foreign_or_missing_session(ctx) -> None:
    client, engine = ctx
    _new_session(engine, "owned-1")
    other = "00000000-0000-0000-0000-000000000099"
    assert (
        client.get(
            f"/internal/chat/sessions/owned-1/context?user_uid={other}",
            headers=INTERNAL,
        ).status_code
        == 404
    )
    assert (
        client.get(
            f"/internal/chat/sessions/nope/context?user_uid={DEMO_USER_UID}",
            headers=INTERNAL,
        ).status_code
        == 404
    )


def test_turn_persists_full_then_patches_state(ctx) -> None:
    client, engine = ctx
    _new_session(engine, "turn-1")
    response = client.post(
        "/internal/chat/sessions/turn-1/turn",
        headers=INTERNAL,
        json={
            "user_uid": DEMO_USER_UID,
            "user_message": "我大三",
            "assistant_message": "收到",
            "session_state_patch": {"pending_profile_followup": {"field": "major"}},
        },
    )
    assert response.status_code == 200
    assert response.json()["persisted"] == "full"
    ctx_body = client.get(
        f"/internal/chat/sessions/turn-1/context?user_uid={DEMO_USER_UID}",
        headers=INTERNAL,
    ).json()
    assert ctx_body["history"] == [
        {"role": "user", "content": "我大三"},
        {"role": "assistant", "content": "收到"},
    ]
    assert ctx_body["session_state"]["pending_profile_followup"] == {"field": "major"}

    client.post(
        "/internal/chat/sessions/turn-1/turn",
        headers=INTERNAL,
        json={
            "user_uid": DEMO_USER_UID,
            "user_message": "软件工程",
            "assistant_message": "好",
            "session_state_patch": {"pending_profile_followup": None},
        },
    )
    after = client.get(
        f"/internal/chat/sessions/turn-1/context?user_uid={DEMO_USER_UID}",
        headers=INTERNAL,
    ).json()
    assert "pending_profile_followup" not in after["session_state"]
    assert len(after["history"]) == 4


def test_turn_without_assistant_keeps_user_message(ctx) -> None:
    client, engine = ctx
    _new_session(engine, "turn-2")
    body = client.post(
        "/internal/chat/sessions/turn-2/turn",
        headers=INTERNAL,
        json={"user_uid": DEMO_USER_UID, "user_message": "在吗"},
    ).json()
    assert body["persisted"] == "user_only"
    with engine.connect() as conn:
        messages = conn.execute(
            text("select messages from conversationsession where session_id='turn-2'")
        ).scalar_one()
    assert [m["type"] for m in messages] == ["human"]


def test_turn_on_foreign_session_is_404_and_writes_nothing(ctx) -> None:
    client, engine = ctx
    _new_session(engine, "turn-3")
    response = client.post(
        "/internal/chat/sessions/turn-3/turn",
        headers=INTERNAL,
        json={
            "user_uid": "someone-else",
            "user_message": "x",
            "assistant_message": "y",
        },
    )
    assert response.status_code == 404
    with engine.connect() as conn:
        messages = conn.execute(
            text("select messages from conversationsession where session_id='turn-3'")
        ).scalar_one()
    assert messages == []


def _turn(client, session_id: str, message: str, reply: str | None, **extra):
    return client.post(
        f"/internal/chat/sessions/{session_id}/turn",
        headers=INTERNAL,
        json={
            "user_uid": DEMO_USER_UID,
            "user_message": message,
            "assistant_message": reply,
            **extra,
        },
    )


def _context(client, session_id: str, turn_id: str = "") -> dict:
    suffix = f"&turn_id={turn_id}" if turn_id else ""
    return client.get(
        f"/internal/chat/sessions/{session_id}/context"
        f"?user_uid={DEMO_USER_UID}{suffix}",
        headers=INTERNAL,
    ).json()


def _contents(engine, session_id: str) -> list[str]:
    with Session(engine) as session:
        row = session.get(ConversationSession, session_id)
        return [message["data"]["content"] for message in row.messages]


def test_retry_with_the_same_turn_id_completes_the_original_turn(ctx) -> None:
    client, engine = ctx
    _new_session(engine, "retry")
    assert _turn(client, "retry", "甲", None, turn_id="t1").json() == {
        "persisted": "user_only"
    }
    _turn(client, "retry", "乙", "乙的回复", turn_id="t2")
    # 重试时，历史里不再重复出现这条消息。
    history = _context(client, "retry", "t1")["history"]
    assert [item["content"] for item in history] == ["乙", "乙的回复"]

    _turn(client, "retry", "甲", "甲的回复", turn_id="t1")
    assert _contents(engine, "retry") == ["甲", "甲的回复", "乙", "乙的回复"]

    # 已完成的回合再次提交：返回原回复，不改数据。
    again = _turn(client, "retry", "甲", "另一份回复", turn_id="t1").json()
    assert again["replayed"] is True and again["assistant_message"] == "甲的回复"
    reply = _context(client, "retry", "t1")["turn_reply"]
    assert reply == {"assistant_message": "甲的回复"}
    assert len(_contents(engine, "retry")) == 4


def test_failed_reply_is_replaced_on_retry_not_replayed(ctx) -> None:
    client, engine = ctx
    _new_session(engine, "failed")
    _turn(client, "failed", "确认", "路径生成失败", turn_id="t", turn_failed=True)
    assert "turn_reply" not in _context(client, "failed", "t")
    _turn(client, "failed", "确认", "学习路径已生成", turn_id="t")
    assert _contents(engine, "failed") == ["确认", "学习路径已生成"]


def test_turn_id_cannot_be_reused_for_another_message(ctx) -> None:
    client, engine = ctx
    _new_session(engine, "reuse")
    _turn(client, "reuse", "甲", "好", turn_id="t")
    assert _turn(client, "reuse", "乙", "好", turn_id="t").status_code == 409
    assert _turn(client, "reuse", "乙", "好", turn_id="x" * 81).status_code == 422
    assert _contents(engine, "reuse") == ["甲", "好"]


def test_turns_without_turn_id_are_appended_as_before(ctx) -> None:
    client, engine = ctx
    _new_session(engine, "old")
    _turn(client, "old", "甲", None)
    _turn(client, "old", "甲", "好")
    assert _contents(engine, "old") == ["甲", "甲", "好"]


def test_concurrent_turns_are_all_kept(ctx) -> None:
    from concurrent.futures import ThreadPoolExecutor

    client, engine = ctx
    _new_session(engine, "busy")
    with ThreadPoolExecutor(8) as pool:
        responses = list(
            pool.map(
                lambda n: _turn(client, "busy", f"问{n}", f"答{n}", turn_id=str(n % 8)),
                range(8),
            )
        )
    assert {response.status_code for response in responses} == {200}
    contents = _contents(engine, "busy")
    assert sorted(contents) == sorted(
        [f"问{n}" for n in range(8)] + [f"答{n}" for n in range(8)]
    )


def test_state_failure_rolls_the_reply_back_too(ctx, monkeypatch) -> None:
    from app.services import chat_context_service

    client, engine = ctx
    _new_session(engine, "atomic")

    def broken(_row, _patch):
        raise RuntimeError("state write failed")

    monkeypatch.setattr(chat_context_service, "apply_session_state_patch", broken)
    body = _turn(
        client,
        "atomic",
        "给我草案",
        "这是草案",
        turn_id="t",
        session_state_patch={"learning_path_intake": {"status": "draft"}},
    ).json()
    assert body == {"persisted": "user_only"}
    assert _contents(engine, "atomic") == ["给我草案"]


def test_context_keeps_quiz_weaknesses_out_of_the_profile(ctx) -> None:
    client, engine = ctx
    _new_session(engine, "weak-1")
    with Session(engine) as session:
        upsert_user_profile(session, DEMO_USER_UID, _profile())
    # No current course -> nothing to report; the profile is returned verbatim.
    body = client.get(
        f"/internal/chat/sessions/weak-1/context?user_uid={DEMO_USER_UID}",
        headers=INTERNAL,
    ).json()
    assert body["profile"] == _profile()
    assert body["quiz_weaknesses"] == []
    assert body["has_complete_profile"] is True


def test_unconsumed_quiz_weaknesses_lists_each_point_once(ctx) -> None:
    from app.services.chat_context_service import unconsumed_quiz_weaknesses

    _, engine = ctx
    with Session(engine) as session:
        for index in range(2):
            session.add(
                ChapterWeakness(
                    weakness_id=f"w{index}",
                    user_uid=DEMO_USER_UID,
                    course_node_id="course-1",
                    chapter_id="ch1",
                    knowledge_point_id="kp1",
                    knowledge_point_name="指针",
                    consumed=False,
                )
            )
        session.commit()
        names = unconsumed_quiz_weaknesses(session, DEMO_USER_UID, "course-1")
        other = unconsumed_quiz_weaknesses(session, DEMO_USER_UID, "course-2")
    assert names == ["指针"]
    assert other == []


def test_learning_overview_empty_account(ctx) -> None:
    client, _ = ctx
    body = client.get(
        f"/internal/students/{DEMO_USER_UID}/learning-overview", headers=INTERNAL
    ).json()
    assert body["has_paths"] is False and body["has_outline"] is False
    assert body["progress"] == []
    assert (
        client.get(
            "/internal/students/ghost/learning-overview", headers=INTERNAL
        ).status_code
        == 404
    )


def test_image_only_turn_is_saved_and_stays_in_the_history(ctx) -> None:
    client, engine = ctx
    _new_session(engine, "image-1")
    image = "data:image/png;base64,iVBORw0KGgo="
    url = "/internal/chat/sessions/image-1/turn"
    turn = {
        "user_uid": DEMO_USER_UID,
        "user_message": "",
        "image_attachment": image,
        "assistant_message": "图里是一道极限题。",
        "turn_id": "t-image",
    }
    saved = client.post(url, headers=INTERNAL, json=turn)
    assert saved.status_code == 200, saved.text
    assert client.post(url, headers=INTERNAL, json=turn).json()["replayed"] is True

    body = client.get(
        f"/internal/chat/sessions/image-1/context?user_uid={DEMO_USER_UID}",
        headers=INTERNAL,
    ).json()
    assert [m["role"] for m in body["history"]] == ["user", "assistant"]
    assert body["history"][0]["content"].strip()
    with Session(engine) as session:
        stored = session.get(ConversationSession, "image-1").messages[0]
    assert stored["data"]["content"] == [
        {"type": "image_url", "image_url": {"url": image}}
    ]

    empty = client.post(
        url, headers=INTERNAL, json={"user_uid": DEMO_USER_UID, "user_message": ""}
    )
    assert empty.status_code == 422
