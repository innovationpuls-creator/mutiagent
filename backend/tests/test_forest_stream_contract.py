"""成林批改流的共享契约（验收 CT-1、CT-3；docs/ui-design/12 §11.1）。

后端真实输出写进 contracts/sse/forest-grade-*.jsonl，前端适配器测试读同一份文件。
任何一侧改了帧形状，另一侧的测试都会失败。

重新录制：UPDATE_CONTRACTS=1 uv run pytest tests/test_forest_stream_contract.py
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any
from unittest.mock import patch
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, create_engine

from app.main import create_app
from app.services.forest_service import generate_or_read_quiz
from tests.postgres import postgresql_test_url
from tests.test_forest_api import _auth_headers, _seed_forest_data

CONTRACTS = Path(__file__).resolve().parents[2] / "contracts" / "sse"
QUESTIONS = [
    {
        "question_id": "q1",
        "type": "single_choice",
        "prompt": "题目",
        "options": [],
        "points": 100,
    }
]


def _frames(body: str) -> list[dict[str, Any]]:
    frames: list[dict[str, Any]] = []
    for block in body.split("\n\n"):
        event, data = None, None
        for line in block.split("\n"):
            if line.startswith("event: "):
                event = line[7:]
            elif line.startswith("data: "):
                data = json.loads(line[6:])
        if event:
            frames.append({"event": event, "data": data or {}})
    return frames


def _shape(value: Any) -> Any:
    """只比形状：键集合与值的类型，不比具体内容（编号、时间每次都不同）。"""
    if isinstance(value, dict):
        return {k: _shape(v) for k, v in sorted(value.items())}
    if isinstance(value, list):
        return [_shape(value[0])] if value else []
    return type(value).__name__


def _record(tmp_path: Path, name: str, grade) -> list[dict[str, Any]]:
    database_url = postgresql_test_url(tmp_path, f"forest-contract-{name}")
    client = TestClient(create_app(database_url=database_url))
    user_uid = _seed_forest_data(database_url)
    with Session(create_engine(database_url)) as session:
        quiz = generate_or_read_quiz(
            session, user_uid, "year_3_course_2", "1", QUESTIONS, regenerate=False
        )
    with patch("app.api.forest.grade_quiz_answers", grade):
        response = client.post(
            f"/api/forest/quizzes/{quiz.quiz_id}/attempts/stream",
            # 与前端一致：总是带提交编号和题目版本（可恢复的提交路径）。
            json={
                "answers": {"q1": "A"},
                "client_submission_id": str(uuid4()),
                "quiz_version": quiz.quiz_version,
            },
            headers=_auth_headers(user_uid),
        )
    assert response.status_code == 200
    return _frames(response.text)


async def _pass(*_args, **_kwargs):
    return {"score": 75, "passed": True, "question_results": [], "summary": "通过"}


async def _fail(*_args, **_kwargs):
    raise RuntimeError("判题模型输入过长")


@pytest.mark.parametrize(
    ("name", "grade", "terminal"),
    [("forest-grade-pass", _pass, "done"), ("forest-grade-error", _fail, "error")],
)
def test_forest_grade_stream_matches_contract(
    tmp_path: Path, name: str, grade, terminal: str
) -> None:
    frames = _record(tmp_path, name, grade)
    assert frames[-1]["event"] == terminal
    assert sum(f["event"] in ("done", "error") for f in frames) == 1
    path = CONTRACTS / f"{name}.jsonl"
    if os.environ.get("UPDATE_CONTRACTS"):
        path.write_text(
            "".join(json.dumps(f, ensure_ascii=False) + "\n" for f in frames),
            encoding="utf-8",
        )
    fixture = [json.loads(line) for line in path.read_text("utf-8").splitlines()]
    assert [f["event"] for f in frames] == [f["event"] for f in fixture]
    assert [_shape(f["data"]) for f in frames] == [_shape(f["data"]) for f in fixture]
