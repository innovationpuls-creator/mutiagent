"""学生端混合稿用到的计算字段：通过线、最近一次作答、薄弱小节、下一步、成森焦点课程。"""

from __future__ import annotations

import asyncio
import json
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event
from sqlmodel import Session, create_engine, select

from app.api.forest import grade_quiz_answers
from app.core.quiz_policy import PASSING_SCORE, is_passing_score
from app.main import create_app
from app.models import (
    ChapterProgress,
    ChapterQuiz,
    ChapterQuizAttempt,
    User,
    UserCourseKnowledgeOutline,
    UserYearLearningPath,
)
from app.orchestration.agents.quiz import normalize_grading_result
from app.services.forest_progress_service import (
    attempt_weak_points,
    chapter_summary,
    graded_weak_points,
    knowledge_point_section_map,
    quiz_version,
    weak_point_counts,
    weak_section_ids,
)
from app.services.forest_service import (
    generate_or_read_quiz,
    read_forest_quiz_session,
    submit_quiz_attempt,
)
from tests.postgres import postgresql_test_url
from tests.test_forest_api import _auth_headers, _path

COURSE = "year_3_course_2"
UID = "progress-user"


def _section(
    section_id: str, parent: str | None, order: int, title: str, kps: list
) -> dict:
    return {
        "section_id": section_id,
        "parent_section_id": parent,
        "depth": 1 if parent is None else 2,
        "title": title,
        "order_index": order,
        "description": title,
        "key_knowledge_points": kps,
    }


def _outline() -> dict:
    return {
        "course_id": COURSE,
        "course_name": "AI Agent 开发",
        "grade_year": "year_3",
        "sections": [
            _section("1", None, 1, "第一章：需求拆解", ["需求"]),
            _section("1.2", "1", 3, "1.2 验收标准", ["验收标准"]),
            _section("1.1", "1", 2, "1.1 功能边界", ["功能边界"]),
            _section("2", None, 2, "第二章：工具编排", ["工具编排"]),
            _section("2.1", "2", 1, "2.1 工具调用", [{"id": "kp-call"}]),
        ],
        "section_composed_markdowns": {},
    }


CHAPTER_1_QUESTIONS = [
    {
        "question_id": "q1",
        "type": "single_choice",
        "prompt": "功能边界",
        "options": [],
        "points": 40,
        "knowledge_point_ids": ["功能边界"],
    },
    {
        "question_id": "q2",
        "type": "short_answer",
        "prompt": "验收标准",
        "options": [],
        "points": 40,
        "knowledge_point_ids": ["验收标准"],
    },
    {
        "question_id": "q3",
        "type": "short_answer",
        "prompt": "大纲之外",
        "options": [],
        "points": 20,
        "knowledge_point_ids": ["大纲之外的点"],
    },
]

FAIL_GRADING = {
    "score": 54,
    "passed": False,
    "summary": "未通过",
    "question_results": [
        {"question_id": "q1", "score": 0, "max_score": 40, "feedback": "错"},
        {"question_id": "q2", "score": 40, "max_score": 40, "feedback": "对"},
        {"question_id": "q3", "score": 14, "max_score": 20, "feedback": "部分"},
    ],
}


def _grading(score: int) -> dict:
    return {
        "score": score,
        "passed": is_passing_score(score),
        "summary": "批改",
        "question_results": [],
    }


def _setup(tmp_path: Path, name: str) -> tuple[TestClient, str]:
    database_url = postgresql_test_url(tmp_path, name)
    client = TestClient(create_app(database_url=database_url))
    with Session(create_engine(database_url)) as session:
        session.add(
            User(
                uid=UID, username="进度", identifier=f"{name}@x.com", password_hash="h"
            )
        )
        session.add(
            UserYearLearningPath(
                user_uid=UID,
                grade_year="year_3",
                learning_topic="AI",
                path_data=_path(),
            )
        )
        session.add(
            UserCourseKnowledgeOutline(
                user_uid=UID,
                course_id=COURSE,
                grade_year="year_3",
                course_name="AI Agent 开发",
                outline_data=_outline(),
            )
        )
        session.commit()
    return client, database_url


def _quiz(database_url: str, chapter_id: str, questions: list) -> str:
    with Session(create_engine(database_url)) as session:
        quiz = generate_or_read_quiz(
            session, UID, COURSE, chapter_id, questions, regenerate=True
        )
    return quiz.quiz_id


def _submit_stream(client: TestClient, chapter_id: str, grading: dict) -> dict:
    quiz = _session(client, chapter_id)["quiz"]
    quiz_id = quiz["quiz_id"]

    async def fake_grade(*_args, **_kwargs):
        return grading

    with patch("app.api.forest.grade_quiz_answers", fake_grade):
        response = client.post(
            f"/api/forest/quizzes/{quiz_id}/attempts/stream",
            json={
                "answers": {"q1": "A"},
                "client_submission_id": str(uuid4()),
                "quiz_version": quiz["quiz_version"],
            },
            headers=_auth_headers(UID),
        )
    assert response.status_code == 200
    done = response.text.split("event: done\ndata: ")[1].split("\n\n")[0]
    return json.loads(done)


def _leaf_progress(client: TestClient) -> dict[str, dict]:
    body = client.get(f"/api/leaf/courses/{COURSE}", headers=_auth_headers(UID)).json()
    return {item["chapter_id"]: item for item in body["chapter_progress"]}


def _session(client: TestClient, chapter_id: str) -> dict:
    return client.get(
        f"/api/forest/courses/{COURSE}/chapters/{chapter_id}/quiz",
        headers=_auth_headers(UID),
    ).json()


def test_passing_score_is_one_strict_threshold() -> None:
    assert PASSING_SCORE == 70
    assert is_passing_score(70) is False
    assert is_passing_score(71) is True
    assert normalize_grading_result({"score": 70})["passed"] is False
    assert normalize_grading_result({"score": 71})["passed"] is True


def test_grading_request_sends_backend_passing_score() -> None:
    sent: dict = {}

    async def fake_gateway(path: str, body: dict) -> dict:
        sent.update(body)
        return {"score": 80, "question_results": [], "summary": "ok"}

    with patch("app.api.forest.acall_gateway_ai", fake_gateway):
        result = asyncio.run(grade_quiz_answers("u", [], {}))
    assert sent["passing_score"] == PASSING_SCORE
    assert result["passed"] is True


def test_knowledge_points_map_to_chapter_sections() -> None:
    outline = _outline()
    mapping = knowledge_point_section_map(outline, "1")
    assert mapping["功能边界"]["section_id"] == "1.1"
    assert "需求" not in mapping  # 只挂在章上的知识点不算小节
    assert knowledge_point_section_map(outline, "2")["kp-call"]["section_id"] == "2.1"
    counts = weak_point_counts(CHAPTER_1_QUESTIONS, FAIL_GRADING)
    assert counts == {"功能边界": 1, "大纲之外的点": 1}
    points = [{"knowledge_point_id": k} for k in counts]
    assert weak_section_ids(outline, "1", points) == ["1.1"]
    assert chapter_summary(outline, "1") == {
        "section_id": "1",
        "title": "第一章：需求拆解",
        "section_count": 2,
    }
    assert chapter_summary(outline, "9") is None
    assert chapter_summary(outline, None) is None


def test_failed_attempt_exposes_latest_score_and_weak_sections(tmp_path: Path) -> None:
    client, database_url = _setup(tmp_path, "progress-fail")
    _quiz(database_url, "1", CHAPTER_1_QUESTIONS)

    done = _submit_stream(client, "1", FAIL_GRADING)
    assert done["passing_score"] == 70
    assert done["next_chapter"] is None
    by_kp = {w["knowledge_point_id"]: w for w in done["weaknesses"]}
    assert by_kp["功能边界"]["section_id"] == "1.1"
    assert by_kp["功能边界"]["section_title"] == "1.1 功能边界"
    assert by_kp["大纲之外的点"]["section_id"] is None

    progress = _leaf_progress(client)
    assert progress["1"]["latest_score"] == 54
    assert progress["1"]["latest_passed"] is False
    assert progress["1"]["passing_score"] == 70
    assert progress["1"]["weak_section_ids"] == ["1.1"]
    assert progress["2"]["latest_score"] is None
    assert progress["2"]["weak_section_ids"] == []

    session = _session(client, "1")
    assert session["passing_score"] == 70
    assert session["next_unlocked_chapter_id"] is None
    assert session["next_chapter"] is None
    assert {w["section_id"] for w in session["weaknesses"]} == {"1.1", None}


def test_attempt_without_quiz_version_does_not_recompute_weak_points() -> None:
    quiz = ChapterQuiz(questions=CHAPTER_1_QUESTIONS)
    attempt = ChapterQuizAttempt(grading_result=FAIL_GRADING)

    assert attempt_weak_points(attempt, quiz) == []


@pytest.mark.parametrize(("missed_count", "severity"), [(2, 2), (4, 3)])
def test_graded_weak_points_share_severity_across_sections(
    missed_count: int, severity: int
) -> None:
    questions = [
        {
            "question_id": f"q{i}",
            "knowledge_point_ids": ["功能边界"],
            "source_section_id": "1.1" if i % 2 == 0 else "1.2",
        }
        for i in range(missed_count + 1)
    ]
    grading = {
        "question_results": [
            {
                "question_id": f"q{i}",
                "score": 1 if i < missed_count else 2,
                "max_score": 2,
            }
            for i in range(len(questions))
        ]
    }

    assert weak_point_counts(questions, grading) == {"功能边界": missed_count}
    assert graded_weak_points(questions, grading) == [
        {
            "knowledge_point_id": "功能边界",
            "knowledge_point_name": "",
            "source_section_id": source,
            "severity": severity,
        }
        for source in ("1.1", "1.2")
    ]


def test_ambiguous_weak_point_from_versioned_quiz_or_legacy_snapshot() -> None:
    outline = _outline()
    outline["sections"][1]["key_knowledge_points"].append("功能边界")
    legacy = ChapterQuizAttempt(
        recovery_snapshot={
            "weaknesses": [{"knowledge_point_id": "功能边界", "section_id": "1.1"}]
        }
    )
    assert weak_section_ids(outline, "1", attempt_weak_points(legacy, None)) == []

    questions = [
        {**CHAPTER_1_QUESTIONS[0], "source_section_id": "1.2"},
        *CHAPTER_1_QUESTIONS[1:],
    ]
    quiz = ChapterQuiz(questions=questions)
    attempt = ChapterQuizAttempt(
        quiz_version=quiz_version(questions), grading_result=FAIL_GRADING
    )
    assert weak_section_ids(outline, "1", attempt_weak_points(attempt, quiz)) == ["1.2"]


@pytest.mark.parametrize("source", [None, "1.2"])
def test_duplicate_knowledge_point_uses_only_explicit_source(tmp_path, source) -> None:
    client, database_url = _setup(tmp_path, "progress-duplicate-point")
    outline = _outline()
    outline["sections"][1]["key_knowledge_points"].append("功能边界")
    with Session(create_engine(database_url)) as session:
        row = session.exec(select(UserCourseKnowledgeOutline)).one()
        row.outline_data = outline
        session.add(row)
        session.commit()

    questions = [dict(q) for q in CHAPTER_1_QUESTIONS]
    if source is not None:
        questions[0]["source_section_id"] = source

    async def fake_gateway(_path: str, material: dict) -> dict:
        assert {s["section_id"] for s in material["sections"]} == {"1.1", "1.2"}
        return {"questions": questions}

    with patch("app.api.forest.acall_gateway_ai", fake_gateway):
        response = client.post(
            f"/api/forest/courses/{COURSE}/chapters/1/quiz/generate",
            json={},
            headers=_auth_headers(UID),
        )
    assert response.status_code == 200

    done = _submit_stream(client, "1", FAIL_GRADING)
    weakness = next(
        w for w in done["weaknesses"] if w["knowledge_point_id"] == "功能边界"
    )
    assert weakness["section_id"] == source
    assert weakness["section_title"] == ("1.2 验收标准" if source else None)
    assert _session(client, "1")["weaknesses"] == done["weaknesses"]
    assert _leaf_progress(client)["1"]["weak_section_ids"] == (
        [source] if source else []
    )


def test_quiz_session_is_assembled_before_unlocking_student(tmp_path: Path) -> None:
    _client, database_url = _setup(tmp_path, "progress-read-lock")
    quiz_id = _quiz(database_url, "1", CHAPTER_1_QUESTIONS)
    engine = create_engine(database_url)
    with Session(engine) as reader:

        @event.listens_for(reader, "after_commit", once=True)
        def submit_after_unlock(_session):
            with Session(engine) as writer:
                submit_quiz_attempt(
                    writer, UID, quiz_id, {}, _grading(PASSING_SCORE + 1)
                )

        initial = read_forest_quiz_session(reader, UID, COURSE, "1")

    assert initial.progress.state == "available"
    assert initial.latest_attempt is None
    assert initial.next_unlocked_chapter_id is None
    with Session(engine) as reader:
        current = read_forest_quiz_session(reader, UID, COURSE, "1")
        assert current.progress.state == "passed"
        assert current.latest_attempt.attempt_id == current.progress.latest_attempt_id
        assert current.next_unlocked_chapter_id == "2"

        progress = reader.get(ChapterProgress, (UID, COURSE, "1"))
        progress.latest_attempt_id = None
        reader.commit()
        assert read_forest_quiz_session(reader, UID, COURSE, "1").latest_attempt is None


def test_weak_sections_recomputed_without_snapshot_only_for_same_quiz(
    tmp_path: Path,
) -> None:
    client, database_url = _setup(tmp_path, "progress-recompute")
    quiz_id = _quiz(database_url, "1", CHAPTER_1_QUESTIONS)
    with Session(create_engine(database_url)) as session:
        quiz = generate_or_read_quiz(
            session, UID, COURSE, "1", CHAPTER_1_QUESTIONS, regenerate=False
        )
        submit_quiz_attempt(
            session, UID, quiz_id, {}, FAIL_GRADING, version=quiz.quiz_version
        )
    assert _leaf_progress(client)["1"]["weak_section_ids"] == ["1.1"]
    names = {w["knowledge_point_name"] for w in _session(client, "1")["weaknesses"]}
    assert "功能边界" in names

    _quiz(database_url, "1", CHAPTER_1_QUESTIONS[1:])  # 题目已换，旧作答无法对上
    with Session(create_engine(database_url)) as session:
        attempt = session.exec(select(ChapterQuizAttempt)).first()
        assert attempt_weak_points(attempt, session.get(ChapterQuiz, quiz_id)) == []
    assert _leaf_progress(client)["1"]["weak_section_ids"] == []


def test_session_get_returns_next_steps_like_submission(tmp_path: Path) -> None:
    client, database_url = _setup(tmp_path, "progress-next")
    _quiz(database_url, "1", CHAPTER_1_QUESTIONS)
    done = _submit_stream(client, "1", _grading(75))
    assert done["next_unlocked_chapter_id"] == "2"
    expected_next = {"section_id": "2", "title": "第二章：工具编排", "section_count": 1}
    assert done["next_chapter"] == expected_next

    session = _session(client, "1")
    assert session["next_unlocked_chapter_id"] == "2"
    assert session["next_course_id"] is None
    assert session["next_chapter"] == expected_next
    assert _leaf_progress(client)["1"]["latest_passed"] is True
    assert _leaf_progress(client)["1"]["weak_section_ids"] == []

    retry = _submit_stream(client, "1", _grading(PASSING_SCORE))
    assert retry["attempt"]["passed"] is False
    assert retry["next_unlocked_chapter_id"] == "2"
    assert retry["next_chapter"] == expected_next
    session = _session(client, "1")
    assert session["progress"]["state"] == "passed"
    assert session["latest_attempt"]["attempt_id"] == retry["attempt"]["attempt_id"]
    assert session["latest_attempt"]["passed"] is False
    assert session["next_unlocked_chapter_id"] == retry["next_unlocked_chapter_id"]
    assert session["next_chapter"] == retry["next_chapter"]

    _quiz(database_url, "2", CHAPTER_1_QUESTIONS[:1])
    done = _submit_stream(client, "2", _grading(91))
    assert done["next_course_id"] == "year_3_course_3"
    retry = _submit_stream(client, "2", _grading(PASSING_SCORE))
    assert retry["attempt"]["passed"] is False
    assert retry["next_course_id"] == done["next_course_id"]
    session = _session(client, "2")
    assert session["next_unlocked_chapter_id"] is None
    assert session["next_chapter"] is None
    assert session["next_course_id"] == "year_3_course_3"

    canopy = client.get("/api/branch/canopy", headers=_auth_headers(UID)).json()
    assert canopy["focus_course_id"] == COURSE
    scores = {c["id"]: c["score"] for c in canopy["courses"]}
    assert scores == {COURSE: 83, "year_3_course_3": None}


def test_canopy_has_no_focus_or_course_score_before_any_pass(tmp_path: Path) -> None:
    client, database_url = _setup(tmp_path, "progress-canopy-empty")
    _quiz(database_url, "1", CHAPTER_1_QUESTIONS)
    _submit_stream(client, "1", FAIL_GRADING)
    canopy = client.get("/api/branch/canopy", headers=_auth_headers(UID)).json()
    assert canopy["focus_course_id"] is None
    assert all(c["score"] is None for c in canopy["courses"])
