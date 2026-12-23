"""画像草稿、单独更新年级、未完成草案、对话上下文契约。"""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlmodel import Session, select

from app.core.config import DEFAULT_INTERNAL_API_TOKEN
from app.main import create_app
from app.models import (
    ChapterWeakness,
    ConversationSession,
    User,
    UserCourseKnowledgeOutline,
    UserYearLearningPath,
)
from app.services.profile_service import upsert_user_profile
from tests.postgres import postgresql_test_url
from tests.test_profile_api import _register

INTERNAL = {"X-Internal-Token": DEFAULT_INTERNAL_API_TOKEN}
CONTRACT = json.loads(
    (
        Path(__file__).resolve().parents[2] / "contracts/internal/chat-context.json"
    ).read_text("utf8")
)
COMPLETE = CONTRACT["profile"]


@pytest.fixture
def ctx(tmp_path: Path):
    url = postgresql_test_url(tmp_path, "student-state")
    client = TestClient(create_app(database_url=url))
    token, uid = _register(client)
    return client, create_engine(url), uid, {"Authorization": f"Bearer {token}"}


def _put_profile(engine, uid: str, profile: dict) -> None:
    with Session(engine) as session:
        upsert_user_profile(session, uid, profile)


def _profile_turn(client, uid: str, session_id: str, profile: dict, **extra) -> dict:
    """像网关那样提交一轮画像：先读上下文，再带着基准和草稿版本保存。"""
    context = extra.pop("context", None) or _context(client, uid, session_id)
    followup = {"field": "long_term_goal"} if profile["type"] == "collecting" else None
    response = client.post(
        f"/internal/chat/sessions/{session_id}/turn",
        headers=INTERNAL,
        json={
            "user_uid": uid,
            "user_message": "改一下画像",
            "assistant_message": profile["text"],
            "session_state_patch": {"pending_profile_followup": followup},
            "profile_update": {
                "profile": profile,
                "base": context["profile"],
                "draft_version": context.get("profile_draft_version"),
            },
            **extra,
        },
    )
    assert response.status_code == 200, response.text
    return response.json()


def _edited(profile: dict = None, **confirmed) -> dict:
    base = profile or COMPLETE
    return {**base, "confirmed_info": {**base["confirmed_info"], **confirmed}}


def _collecting(**confirmed) -> dict:
    return {
        **COMPLETE,
        "type": "collecting",
        "stage": "goal_constraint",
        "confirmed_info": {**COMPLETE["confirmed_info"], **confirmed},
        "text": "你的长期目标是什么？",
    }


def _context(client, uid: str, session_id: str) -> dict:
    return client.get(
        f"/internal/chat/sessions/{session_id}/context?user_uid={uid}",
        headers=INTERNAL,
    ).json()


def _add_session(engine, uid: str, session_id: str, state: dict, when=None) -> None:
    when = when or datetime.now(timezone.utc)
    with Session(engine) as session:
        session.add(
            ConversationSession(
                session_id=session_id,
                user_uid=uid,
                messages=[],
                session_state=state,
                created_at=when,
                updated_at=when,
            )
        )
        session.commit()


def _add_outline(engine, uid: str, course_id: str, grade_year: str) -> None:
    with Session(engine) as session:
        session.add(
            UserCourseKnowledgeOutline(
                user_uid=uid,
                course_id=course_id,
                grade_year=grade_year,
                course_name=course_id,
                outline_data={"section_composed_markdowns": {"1.1": "讲解"}},
            )
        )
        session.commit()


def _outline_ids(engine) -> set[str]:
    with Session(engine) as session:
        return set(session.exec(select(UserCourseKnowledgeOutline.course_id)).all())


def test_profile_updates_never_delete_outlines(ctx) -> None:
    client, engine, uid, _auth = ctx
    _put_profile(engine, uid, COMPLETE)
    _add_outline(engine, uid, "a", "year_1")
    _add_outline(engine, uid, "b", "year_2")
    _add_session(engine, uid, "s", {})

    _profile_turn(client, uid, "s", _collecting(long_term_goal=""))
    _profile_turn(client, uid, "s", {**COMPLETE, "summary_text": "新的总结"})

    assert _outline_ids(engine) == {"a", "b"}


def test_draft_belongs_to_the_session_that_asked(ctx) -> None:
    client, engine, uid, auth = ctx
    _put_profile(engine, uid, COMPLETE)
    _add_session(engine, uid, "answering", {})
    _add_session(engine, uid, "other", {})

    _profile_turn(client, uid, "answering", _collecting(long_term_goal="考研"))

    context = _context(client, uid, "answering")
    assert context["has_complete_profile"] is True
    assert context["profile"] == COMPLETE
    assert context["profile_draft"]["confirmed_info"]["long_term_goal"] == "考研"
    assert _context(client, uid, "other")["profile_draft"] is None
    # 正在回答问题的会话能看到问题卡，其他会话看到的仍是完整画像。
    answering = client.get("/api/chat/sessions/answering", headers=auth).json()
    assert answering["profile"]["type"] == "collecting"
    other = client.get("/api/chat/sessions/other", headers=auth).json()
    assert other["profile"] == COMPLETE
    dashboard = client.get("/api/profile/dashboard", headers=auth).json()
    assert dashboard["hasCompleteProfile"] is True

    _profile_turn(client, uid, "answering", _edited(long_term_goal="考研"))
    done = _context(client, uid, "answering")
    assert done["profile_draft"] is None
    assert done["profile"]["confirmed_info"]["long_term_goal"] == "考研"


def test_two_sessions_editing_different_fields_keep_both_changes(ctx) -> None:
    client, engine, uid, _auth = ctx
    _put_profile(engine, uid, COMPLETE)
    _add_session(engine, uid, "a", {})
    _add_session(engine, uid, "b", {})
    _profile_turn(client, uid, "a", _collecting(strengths="会查文献"))
    _profile_turn(client, uid, "b", _collecting(constraints="周末兼职"))

    _profile_turn(client, uid, "b", _edited(constraints="周末兼职"))
    _profile_turn(client, uid, "a", _edited(strengths="会查文献"))

    saved = _context(client, uid, "a")["profile"]["confirmed_info"]
    assert (saved["strengths"], saved["constraints"]) == ("会查文献", "周末兼职")


def test_stale_profile_turn_does_not_revert_the_grade(ctx) -> None:
    client, engine, uid, auth = ctx
    _put_profile(engine, uid, _edited(current_grade="大二"))
    _add_session(engine, uid, "s", {})
    context = _context(client, uid, "s")
    updated = client.put(
        "/api/profile/grade", headers=auth, json={"current_grade": "大三"}
    )
    assert updated.status_code == 200, updated.text

    # 按大二的旧快照写成的完整画像，本轮只改了优势；回复末尾带按默认补全的说明。
    stale = _edited(current_grade="大二", strengths="会查文献")
    stale = {**stale, "summary_text": "大二学生。", "text": "大二学生。\n\n默认说明"}
    result = _profile_turn(client, uid, "s", stale, context=context)

    profile = _context(client, uid, "s")["profile"]
    assert profile["confirmed_info"]["current_grade"] == "大三"
    assert profile["confirmed_info"]["strengths"] == "会查文献"
    assert "大二" not in result["assistant_message"]
    assert result["assistant_message"].endswith("默认说明")


def test_same_field_conflict_is_reported_and_a_retry_can_succeed(ctx) -> None:
    client, engine, uid, _auth = ctx
    _put_profile(engine, uid, COMPLETE)
    _add_session(engine, uid, "s", {})
    _profile_turn(client, uid, "s", _collecting(strengths="甲"))
    _put_profile(engine, uid, _edited(strengths="乙"))

    refused = _profile_turn(client, uid, "s", _edited(strengths="甲"), turn_id="t")
    assert refused["persisted"] == "user_only"
    assert "没有保存" in refused["conflict"]
    after = _context(client, uid, "s")
    assert after["profile"]["confirmed_info"]["strengths"] == "乙"
    assert after["profile_draft"] is None

    retried = _profile_turn(client, uid, "s", _edited(strengths="甲"), turn_id="t")
    assert retried["persisted"] == "full"
    final = _context(client, uid, "s")
    assert final["profile"]["confirmed_info"]["strengths"] == "甲"


def test_outdated_draft_version_is_refused_and_keeps_the_newer_draft(ctx) -> None:
    client, engine, uid, _auth = ctx
    _add_session(engine, uid, "s", {})
    old = _context(client, uid, "s")
    _profile_turn(client, uid, "s", _collecting(strengths="新"))
    refused = _profile_turn(client, uid, "s", _collecting(strengths="旧"), context=old)
    assert refused["conflict"]
    draft = _context(client, uid, "s")["profile_draft"]
    assert draft["confirmed_info"]["strengths"] == "新"


def test_first_time_collecting_stays_in_the_session(ctx) -> None:
    client, engine, uid, _auth = ctx
    _add_session(engine, uid, "first", {})
    _profile_turn(client, uid, "first", _collecting(major=""))
    context = _context(client, uid, "first")
    assert context["profile"] is None
    assert context["profile_draft"]["type"] == "collecting"

    _profile_turn(client, uid, "first", COMPLETE)
    assert _context(client, uid, "first")["has_complete_profile"] is True


def test_grade_can_be_updated_alone(ctx) -> None:
    client, engine, uid, auth = ctx
    early = client.put(
        "/api/profile/grade", headers=auth, json={"current_grade": "大三"}
    )
    assert early.status_code == 409
    _put_profile(engine, uid, COMPLETE)
    _add_outline(engine, uid, "a", "year_2")
    assert client.get("/api/profile/grade", headers=auth).json() == {
        "current_grade": "大二",
        "grade_year": "year_2",
        "next_grade": "大三",
    }

    response = client.put(
        "/api/profile/grade", headers=auth, json={"current_grade": "大3"}
    )
    assert response.json() == {
        "current_grade": "大三",
        "grade_year": "year_3",
        "next_grade": "大四",
    }
    _add_session(engine, uid, "s", {})
    confirmed = _context(client, uid, "s")["profile"]["confirmed_info"]
    assert confirmed == {**COMPLETE["confirmed_info"], "current_grade": "大三"}
    assert _outline_ids(engine) == {"a"}

    rejected = client.put(
        "/api/profile/grade", headers=auth, json={"current_grade": "研究生一年级"}
    )
    assert rejected.status_code == 422
    assert "暂不支持研究生" in rejected.json()["detail"]
    assert client.get("/api/profile/grade").status_code == 401


def _intake(topic: str, status: str = "draft", grade_year: str = "year_2") -> dict:
    return {
        "learning_path_intake": {
            "type": "learning_path_intake",
            "status": status,
            "grade_year": grade_year,
            "grade_name": "大二",
            "learning_topic": topic,
            "courses": [{"title": f"{topic}一", "purpose": "学习边界"}],
            "risk_warnings": [],
        }
    }


def test_latest_unfinished_draft(ctx) -> None:
    client, engine, uid, auth = ctx
    url = "/api/chat/drafts/latest"
    assert client.get(url).status_code == 401
    assert client.get(url, headers=auth).json() == {"draft": None}

    now = datetime.now(timezone.utc)
    _add_session(engine, uid, "old", _intake("内科护理"), now - timedelta(hours=3))
    _add_session(engine, uid, "new", _intake("外科护理"), now - timedelta(hours=2))
    _add_session(engine, uid, "chat", {}, now)
    with Session(engine) as session:
        session.add(User(uid="other", username="别人", identifier="other@example.com"))
        session.commit()
    _add_session(engine, "other", "foreign", _intake("别人的草案"), now)

    draft = client.get(url, headers=auth).json()["draft"]
    assert draft["session_id"] == "new"
    assert draft["learning_topic"] == "外科护理"
    assert draft["courses"][0]["source_mode"] == "textbook"

    # 之后在别的会话生成了同一年级的路径：两份旧草案都不再提示。
    with Session(engine) as session:
        session.add(
            UserYearLearningPath(
                user_uid=uid,
                grade_year="year_2",
                learning_topic="外科护理",
                path_data={"generated_at": (now - timedelta(hours=1)).isoformat()},
            )
        )
        session.commit()
    assert client.get(url, headers=auth).json()["draft"] is None
    _add_session(
        engine, uid, "next", _intake("急救", grade_year="year_3"), now - timedelta(1)
    )
    assert client.get(url, headers=auth).json()["draft"]["session_id"] == "next"


def test_chat_context_matches_the_shared_contract(ctx) -> None:
    client, engine, uid, _auth = ctx
    _put_profile(engine, uid, COMPLETE)
    _add_session(engine, uid, "contract-1", {})
    course = {"course_node_id": "c1", "course_or_chapter_theme": "基础护理"}
    with Session(engine) as session:
        session.add(
            UserYearLearningPath(
                user_uid=uid,
                grade_year="year_2",
                learning_topic="护理",
                path_data={
                    "grade_plans": {"year_2": {"course_nodes": [course]}},
                    "current_learning_course": {**course, "grade_id": "year_2"},
                },
            )
        )
        for index, consumed in enumerate((False, True)):
            session.add(
                ChapterWeakness(
                    weakness_id=f"w{index}",
                    user_uid=uid,
                    course_node_id="c1",
                    chapter_id="1",
                    knowledge_point_id=f"kp{index}",
                    knowledge_point_name=["静脉输液的滴速计算", "已掌握"][index],
                    consumed=consumed,
                )
            )
        session.commit()

    context = _context(client, uid, "contract-1")
    assert set(context) == set(CONTRACT)
    assert set(context["account"]) == set(CONTRACT["account"])
    assert context["quiz_weaknesses"] == CONTRACT["quiz_weaknesses"]
    assert context["profile"] == CONTRACT["profile"]
    assert context["account"]["major"]
