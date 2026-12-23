"""Forest, canopy and KB AI run in the TS gateway; Python brokers and persists."""

from __future__ import annotations

from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app.core.config import DEFAULT_INTERNAL_API_TOKEN
from app.main import create_app
from app.models import ChapterQuiz
from app.services.ai_gateway_client import AiGatewayError
from tests.postgres import postgresql_test_url
from tests.test_forest_api import _auth_headers, _seed_forest_data

INTERNAL = {"X-Internal-Token": DEFAULT_INTERNAL_API_TOKEN}
FEEDBACK = "正确答案是 A"
GENERATE = "/api/forest/courses/year_3_course_2/chapters/1/quiz/generate"

GOOD = [
    {
        "question_id": "q1",
        "type": "single_choice",
        "prompt": "题目",
        "options": [{"option_id": "A", "text": "甲"}, {"option_id": "B", "text": "乙"}],
        "correct_option_id": "A",
        "points": 100,
        "knowledge_point_ids": [],
    }
]


MIXED = [
    {**GOOD[0], "points": 30},
    {"question_id": "q2", "type": "short_answer", "prompt": "说明论据", "points": 35},
    {"question_id": "q3", "type": "short_answer", "prompt": "比较观点", "points": 35},
]


@pytest.mark.parametrize("question_type", ["code", "unsupported", "single_choice"])
def test_generated_quiz_rejects_invalid_open_question(question_type: str) -> None:
    from app.orchestration.agents.quiz import validate_generated_quiz

    with pytest.raises(ValueError):
        validate_generated_quiz([*MIXED[:2], {**MIXED[2], "type": question_type}])


def test_http_gateway_error_retains_model_guidance() -> None:
    from io import BytesIO
    from urllib.error import HTTPError

    from app.services.ai_gateway_client import HttpAiGatewayClient, call_gateway_ai

    body = BytesIO(
        b'{"detail":"Unsupported model","error_code":"MODEL_CAPABILITY_MISMATCH",'
        b'"provider":"example","action":"open_model_settings"}'
    )
    failure = HTTPError("http://gateway.test", 422, "Unsupported", {}, body)
    with (
        patch("urllib.request.urlopen", side_effect=failure),
        patch(
            "app.services.ai_gateway_client.HttpAiGatewayClient",
            return_value=HttpAiGatewayClient("http://gateway.test", "test", timeout=1),
        ),
        pytest.raises(AiGatewayError) as error,
    ):
        call_gateway_ai("/internal/ai/quiz/grade", {})
    assert error.value.status == 422
    assert error.value.metadata() == {
        "error_code": "MODEL_CAPABILITY_MISMATCH",
        "provider": "example",
        "action": "open_model_settings",
    }


def _client(tmp_path: Path, name: str):
    url = postgresql_test_url(tmp_path, name)
    client = TestClient(create_app(database_url=url))
    return client, _seed_forest_data(url), url


def test_generation_sends_chapter_material_and_stores_the_gateway_questions(
    tmp_path: Path,
) -> None:
    client, uid, url = _client(tmp_path, "forest-gw-generate")
    sent: list[tuple[str, dict]] = []

    async def fake_gateway(path, body, timeout=240):
        sent.append((path, body))
        return {"questions": MIXED}

    with patch("app.api.forest.acall_gateway_ai", fake_gateway):
        response = client.post(
            GENERATE, json={"regenerate": False}, headers=_auth_headers(uid)
        )
    assert response.status_code == 200, response.text
    path, body = sent[0]
    assert path == "/internal/ai/quiz/generate"
    # The student's own uid selects the model; chapter material is attached.
    assert body["user_uid"] == uid and body["chapter_id"] == "1"
    assert "sections" in body and "knowledge_point_ids" in body
    assert response.json()["questions"][0]["question_id"] == "q1"
    assert [q["type"] for q in response.json()["questions"]] == [
        "single_choice",
        "short_answer",
        "short_answer",
    ]


def _outline(markdown: str) -> dict:
    return {
        "sections": [
            {"section_id": "1", "title": "第一章", "parent_section_id": None},
            {"section_id": "1.1", "title": "第一节", "parent_section_id": "1"},
        ],
        "section_markdowns": {"1.1": {"markdown": markdown}},
    }


@pytest.mark.parametrize(
    ("markdown", "allowed"),
    [
        ("```python\nprint(1)\n```", True),
        ("~~~SQL\nselect 1;\n~~~", True),
        ("10. 运行：\n\n    ```python\n    print(1)\n    ```\n", True),
        ("正文提到 Python，但没有代码。", False),
        ("```mermaid\ngraph TD\n```", False),
        ("```\n病史 -> 查体 -> 诊断\n```", False),
        ("```python\n\n```", False),
    ],
)
def test_code_questions_need_program_code_in_the_section(
    markdown: str, allowed: bool
) -> None:
    from app.orchestration.agents.quiz import validate_generated_quiz
    from app.services.forest_ai_service import quiz_code_evidence

    outline = _outline(markdown)
    evidence = quiz_code_evidence(outline, outline["sections"][0])
    assert set(evidence) == ({"1.1"} if allowed else set())
    code = {**MIXED[2], "type": "code", "starter_code": "x", "source_section_id": "1.1"}
    if allowed:
        assert (
            len(validate_generated_quiz([*MIXED[:2], code], code_sections={*evidence}))
            == 3
        )
        with pytest.raises(ValueError):
            validate_generated_quiz(
                [*MIXED[:2], {**code, "source_section_id": "1.2"}],
                code_sections={*evidence},
            )
    else:
        with pytest.raises(ValueError, match="文字作答"):
            validate_generated_quiz([*MIXED[:2], code], code_sections={*evidence})


def test_code_question_without_evidence_is_never_stored(tmp_path: Path) -> None:
    client, uid, url = _client(tmp_path, "forest-gw-code")

    async def fake_gateway(path, body, timeout=240):
        assert body["code_evidence"] == {}
        return {
            "questions": [*MIXED[:2], {**MIXED[2], "type": "code", "starter_code": "x"}]
        }

    with patch("app.api.forest.acall_gateway_ai", fake_gateway):
        response = client.post(
            GENERATE, json={"regenerate": False}, headers=_auth_headers(uid)
        )
    assert response.status_code == 502
    from sqlalchemy import create_engine

    with Session(create_engine(url)) as session:
        assert session.exec(select(ChapterQuiz)).all() == []


def test_gateway_failure_never_stores_filler_questions(tmp_path: Path) -> None:
    client, uid, url = _client(tmp_path, "forest-gw-fail")

    async def not_configured(*_a, **_k):
        raise AiGatewayError(
            428,
            "尚未配置可用的个人模型",
            "MODEL_NOT_CONFIGURED",
            provider="test-provider",
            action="open_model_settings",
        )

    with patch("app.api.forest.acall_gateway_ai", not_configured):
        response = client.post(
            GENERATE, json={"regenerate": False}, headers=_auth_headers(uid)
        )
    assert response.status_code == 428
    assert "模型" in response.json()["detail"]
    assert response.json()["error_code"] == "MODEL_NOT_CONFIGURED"
    assert response.json()["provider"] == "test-provider"
    assert response.json()["action"] == "open_model_settings"
    from sqlalchemy import create_engine

    with Session(create_engine(url)) as session:
        assert session.exec(select(ChapterQuiz)).all() == []


def test_internal_material_and_report_context(tmp_path: Path) -> None:
    client, uid, _ = _client(tmp_path, "forest-gw-internal")
    assert client.get(
        "/internal/forest/chapters/year_3_course_2/1/material",
        params={"user_uid": uid},
    ).status_code in (401, 403)
    material = client.get(
        "/internal/forest/chapters/year_3_course_2/1/material",
        params={"user_uid": uid},
        headers=INTERNAL,
    )
    assert material.status_code == 200, material.text
    assert material.json()["submitted"] is False
    assert material.json()["sections"]
    context = client.get(f"/internal/canopy/{uid}/report-context", headers=INTERNAL)
    assert context.status_code == 200
    assert "stats" in context.json()["summary"]
    bad = client.post(
        f"/internal/canopy/{uid}/report-evidence",
        json={"tool": "read_quiz", "evidence_id": "quiz:nope"},
        headers=INTERNAL,
    )
    assert bad.json()["ok"] is False
    invalid = client.post(
        f"/internal/canopy/{uid}/report-validate",
        json={
            "narrative": {
                "overview": "x",
                "strengths": [],
                "improvements": [],
                "actions": [],
            }
        },
        headers=INTERNAL,
    )
    assert invalid.status_code == 200 and "ok" in invalid.json()


def test_internal_material_carries_the_latest_graded_attempt(tmp_path: Path) -> None:
    """After submission the tutor reads the server-recorded attempt and questions."""
    from datetime import datetime, timedelta, timezone

    from sqlalchemy import create_engine

    from app.models import ChapterQuizAttempt

    client, uid, url = _client(tmp_path, "forest-gw-material-attempt")
    path = "/internal/forest/chapters/year_3_course_2/1/material"
    image = {"file_name": "a.png", "data_url": "data:image/png;base64,AAAA"}
    with Session(create_engine(url)) as session:
        session.add(
            ChapterQuiz(
                quiz_id="quiz-m",
                user_uid=uid,
                course_node_id="year_3_course_2",
                chapter_id="1",
                questions=GOOD,
            )
        )
        session.commit()

    def read(quiz_id: str, chapter: str = "1") -> dict:
        response = client.get(
            path.replace("/1/", f"/{chapter}/"),
            params={"user_uid": uid, "quiz_id": quiz_id},
            headers=INTERNAL,
        )
        assert response.status_code == 200, response.text
        return response.json()

    # No attempt yet: no answer keys or attempt leak to the Socratic tutor.
    before = read("quiz-m")
    assert before["submitted"] is False
    assert before["questions"] == [] and before["attempt"] is None

    now = datetime.now(timezone.utc)
    with Session(create_engine(url)) as session:
        history = (("old", 20, now - timedelta(hours=1)), ("new", 81, now))
        for attempt_id, score, at in history:
            session.add(
                ChapterQuizAttempt(
                    attempt_id=attempt_id,
                    quiz_id="quiz-m",
                    user_uid=uid,
                    answers={"q1": "B", "q3": image},
                    score=score,
                    passed=score > 60,
                    grading_result={
                        "score": score,
                        "question_results": [
                            {"question_id": "q1", "score": 0, "feedback": FEEDBACK}
                        ],
                        "summary": f"得分 {score}",
                    },
                    created_at=at,
                )
            )
        session.commit()

    after = read("quiz-m")
    assert after["submitted"] is True
    assert after["questions"][0]["correct_option_id"] == "A"
    attempt = after["attempt"]
    assert attempt["attempt_id"] == "new" and attempt["score"] == 81
    assert attempt["grading_result"]["question_results"][0]["feedback"] == FEEDBACK
    assert attempt["answers"]["q3"]["data_url"] == image["data_url"]
    # An unknown quiz id never lends an attempt.
    assert read("missing")["attempt"] is None


@pytest.mark.parametrize("versioned", [True, False])
def test_internal_material_hides_answers_of_a_regenerated_quiz(
    tmp_path: Path, versioned: bool
) -> None:
    """换题复用 quiz_id：旧答卷不算提交过新题，新题答案不能给助教。"""
    from sqlalchemy import create_engine

    from app.models import ChapterQuizAttempt
    from app.services.forest_progress_service import quiz_version
    from app.services.forest_service import _read_quiz, _save_quiz

    client, uid, url = _client(tmp_path, f"forest-gw-regenerated-{versioned}")
    engine = create_engine(url)
    course = "year_3_course_2"

    def save(questions: list[dict]) -> str:
        with Session(engine) as session:
            existing = _read_quiz(session, uid, course, "1")
            return _save_quiz(session, uid, course, "1", questions, existing).quiz_id

    def attempt(attempt_id: str, questions: list[dict]) -> None:
        with Session(engine) as session:
            session.add(
                ChapterQuizAttempt(
                    attempt_id=attempt_id,
                    quiz_id=quiz_id,
                    user_uid=uid,
                    # 迁移 0005 之前的答卷没有记录题目版本。
                    quiz_version=quiz_version(questions) if versioned else None,
                    answers={"q1": "B"},
                    score=20,
                )
            )
            session.commit()

    def read() -> dict:
        response = client.get(
            f"/internal/forest/chapters/{course}/1/material",
            params={"user_uid": uid, "quiz_id": quiz_id},
            headers=INTERNAL,
        )
        assert response.status_code == 200, response.text
        return response.json()

    quiz_id = save(GOOD)
    attempt("first", GOOD)
    assert read()["submitted"] is True

    changed = [{**GOOD[0], "prompt": "换过的题目"}, *GOOD[1:]]
    assert save(changed) == quiz_id
    hidden = read()
    assert hidden["submitted"] is False
    assert hidden["questions"] == [] and hidden["attempt"] is None

    attempt("second", changed)
    graded = read()
    assert graded["submitted"] is True
    assert graded["questions"][0]["prompt"] == "换过的题目"
    assert graded["attempt"]["attempt_id"] == "second"
