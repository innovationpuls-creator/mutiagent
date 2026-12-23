from __future__ import annotations

import copy
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlmodel import Session, select

from app.core.config import DEFAULT_INTERNAL_API_TOKEN
from app.database import DEMO_USER_UID
from app.main import create_app
from app.models import (
    ChapterProgress,
    ChapterQuiz,
    ChapterQuizAttempt,
    KnowledgeGap,
    KnowledgeSource,
    Textbook,
    TextbookSectionContent,
    UserCourseKnowledgeOutline,
    UserYearLearningPath,
)
from app.services.course_identity import course_statuses
from app.services.learning_path_service import (
    advance_current_learning_course,
    get_current_learning_course,
    get_grade_courses,
    get_year_learning_path,
    upsert_year_learning_path,
)
from tests.postgres import postgresql_test_url
from tests.test_learning_path_agent_contract import (
    _complete_profile,
    _confirmed_intake,
    _llm_learning_path_plan_payload,
)
from tests.test_learning_path_service import _multi_year_path

INTERNAL = {"X-Internal-Token": DEFAULT_INTERNAL_API_TOKEN}


@pytest.fixture
def ctx(tmp_path: Path):
    url = postgresql_test_url(tmp_path, "internal-path")
    client = TestClient(create_app(database_url=url))
    engine = create_engine(url)
    _seed_textbooks(engine)
    return client, engine


NEW_COURSES = (
    "换进来的课",
    "插到最前的新课",
    "新课",
    *(f"新方向{i}" for i in range(5)),
)


def _seed_textbooks(engine) -> None:
    """草案绑定的教材要真实存在；每门新课占目录里相邻的两节。"""
    with Session(engine) as session:
        session.add(
            KnowledgeSource(
                source_id="src-p",
                name="来源",
                base_url="https://example.test/s",
                status="enabled",
                source_kind="open_textbook",
                download_requirement="公开下载",
                ai_search_requirement="允许搜索",
                download_status="verified",
                parse_status="supported",
                license_review_status="approved",
                human_review_status="reviewed",
            )
        )
        session.flush()
        for index in range(1, 6):
            book = f"textbook-{index}"
            prefixes = (f"{book}-section", *NEW_COURSES)
            ids = [f"{prefix}-{part}" for prefix in prefixes for part in (1, 2)]
            session.add(
                Textbook(
                    textbook_id=book,
                    source_id="src-p",
                    title=f"数据结构教材 {index}",
                    original_title="Data Structures",
                    language="en",
                    translated_language="zh",
                    description="数据结构",
                    tags=[],
                    download_url="https://example.test/b.pdf",
                    file_asset_url="https://example.test/b.md",
                    outline={"sections": [{"section_id": s, "title": s} for s in ids]},
                    ingestion_status="completed",
                    outline_review_status="approved",
                    student_availability_status="published",
                )
            )
            session.flush()
            session.add_all(
                TextbookSectionContent(
                    section_content_id=f"{book}:{order}",
                    textbook_id=book,
                    section_id=section_id,
                    order_index=order,
                    title=section_id,
                    content_zh="正文",
                )
                for order, section_id in enumerate(ids, start=1)
            )
        session.commit()


def _assemble(client, intake: dict, plan: dict, grade_year: str = "year_3"):
    return client.post(
        f"/internal/students/{DEMO_USER_UID}/learning-paths/{grade_year}/assemble",
        headers=INTERNAL,
        json={
            "profile": _complete_profile(),
            "learning_topic": intake["learning_topic"],
            "plan": plan,
            "intake_courses": intake["courses"],
        },
    )


def _plan_for(intake: dict) -> dict:
    return _llm_learning_path_plan_payload([c["title"] for c in intake["courses"]])


def test_new_endpoints_require_token(ctx) -> None:
    client, _ = ctx
    assert client.get("/internal/knowledge-base/published-textbooks").status_code == 401
    assert (
        client.post(
            f"/internal/students/{DEMO_USER_UID}/learning-paths/year_3/impact"
        ).status_code
        == 401
    )
    assert (
        client.get(
            f"/internal/students/{DEMO_USER_UID}/learning-paths/progress-snapshots"
        ).status_code
        == 401
    )


def test_catalog_is_empty_and_gap_registration_is_idempotent(ctx) -> None:
    client, engine = ctx
    with Session(engine) as session:
        for book in session.exec(select(Textbook)).all():
            book.student_availability_status = "archived"
            session.add(book)
        session.commit()
    listed = client.get(
        "/internal/knowledge-base/published-textbooks", headers=INTERNAL
    )
    assert listed.status_code == 200
    assert listed.json()["textbooks"] == []
    assert listed.json()["total"] == 0
    missing = client.get(
        "/internal/knowledge-base/published-textbooks/ghost/outline", headers=INTERNAL
    )
    assert missing.status_code == 404

    first = client.post(
        "/internal/knowledge-base/gaps",
        headers=INTERNAL,
        json={"topic": "量子力学", "student_goal_summary": "想学量子"},
    )
    again = client.post(
        "/internal/knowledge-base/gaps", headers=INTERNAL, json={"topic": "量子力学"}
    )
    assert first.status_code == 200
    assert again.json()["gap_id"] == first.json()["gap_id"]
    with Session(engine) as session:
        gaps = session.exec(select(KnowledgeGap)).all()
        assert [g.gap_id for g in gaps] == [first.json()["gap_id"]]


def test_assemble_save_and_progress_continuation(ctx) -> None:
    client, engine = ctx
    intake = _confirmed_intake()
    plan = _plan_for(intake)

    assembled = _assemble(client, intake, plan)
    assert assembled.status_code == 200, assembled.text
    path = assembled.json()["path_data"]
    assert path["schema_version"] == "learning_path.v2.course_node"
    nodes = path["grade_plans"]["year_3"]["course_nodes"]
    assert [n["course_or_chapter_theme"] for n in nodes] == [
        c["title"] for c in intake["courses"]
    ]
    assert [n["source_textbook_id"] for n in nodes] == [
        c["source_textbook_id"] for c in intake["courses"]
    ]
    assert (
        path["current_learning_course"]["course_node_id"] == nodes[0]["course_node_id"]
    )

    saved = client.put(
        f"/internal/students/{DEMO_USER_UID}/learning-paths/year_3",
        headers=INTERNAL,
        json={"learning_topic": intake["learning_topic"], "path_data": path},
    )
    assert saved.status_code == 200

    # Mark first course completed, then refresh: current course must continue to #2.
    # 这里直接写库模拟进度变化，不是一次重新规划，所以不带装配时的路径版本。
    stored = {k: v for k, v in path.items() if k != "_base_path_version"}
    stored["grade_plans"]["year_3"]["course_nodes"][0]["progress_state"] = "completed"
    stored["current_learning_course"] = {
        **path["current_learning_course"],
        "progress_state": "completed",
    }
    stored["current_learning_courses"] = [stored["current_learning_course"]]
    client.put(
        f"/internal/students/{DEMO_USER_UID}/learning-paths/year_3",
        headers=INTERNAL,
        json={"learning_topic": intake["learning_topic"], "path_data": stored},
    )
    snaps = client.get(
        f"/internal/students/{DEMO_USER_UID}/learning-paths/progress-snapshots",
        headers=INTERNAL,
    ).json()["snapshots"]
    assert snaps[0]["grade_year"] == "year_3"
    assert snaps[0]["completed_courses"] == 1

    refreshed = _assemble(client, intake, plan).json()["path_data"]
    refreshed_nodes = refreshed["grade_plans"]["year_3"]["course_nodes"]
    assert (
        refreshed["current_learning_course"]["course_node_id"]
        == refreshed_nodes[1]["course_node_id"]
    )

    impact = _impact(client, _replace_course(intake, 0, "换进来的课"))
    assert impact["warnings"] == [f"《{intake['courses'][0]['title']}》：已学完状态"]
    with Session(engine) as session:
        assert session.get(UserYearLearningPath, (DEMO_USER_UID, "year_3"))


def test_assemble_rejects_count_mismatch_with_422(ctx) -> None:
    client, _ = ctx
    intake = _confirmed_intake()
    plan = _plan_for(intake)
    plan["course_specs"] = plan["course_specs"][:-1]
    res = _assemble(client, intake, plan)
    assert res.status_code == 422
    assert "一致" in res.json()["detail"]


def test_save_keeps_outlines_of_other_years_and_of_courses_outside_the_path(
    ctx,
) -> None:
    """培养方案课程的大纲不在学习路径里，重排学年时也不能删。"""
    client, engine = ctx
    intake = _confirmed_intake()
    old = _generate(client, intake)
    ids = [("program-course", "year_3"), ("c-y2", "year_2")]
    ids.append((old[0]["course_node_id"], "year_3"))
    with Session(engine) as session:
        for course_id, year in ids:
            session.add(
                UserCourseKnowledgeOutline(
                    user_uid=DEMO_USER_UID,
                    course_id=course_id,
                    grade_year=year,
                    course_name=f"课-{year}",
                    outline_data={},
                )
            )
        session.commit()

    _generate(client, _replace_course(intake, 0, "换进来的课"))
    assert _content_ids(engine)["outlines"] == {"program-course", "c-y2"}


def _put_path(
    client,
    intake: dict,
    path: dict,
    grade_year: str = "year_3",
    fingerprint: str | None = None,
):
    return client.put(
        f"/internal/students/{DEMO_USER_UID}/learning-paths/{grade_year}",
        headers=INTERNAL,
        json={
            "learning_topic": intake["learning_topic"],
            "path_data": path,
            "impact_fingerprint": fingerprint,
        },
    )


def _save(client, intake: dict, path: dict, grade_year: str = "year_3") -> None:
    saved = _put_path(client, intake, path, grade_year)
    assert saved.status_code == 200, saved.text


def _generate(client, intake: dict, grade_year: str = "year_3") -> list[dict]:
    """与网关同序：学生确认当时的影响，装配，再带着这份影响保存。"""
    fingerprint = _impact(client, intake, grade_year)["fingerprint"]
    path = _assemble(client, intake, _plan_for(intake), grade_year).json()["path_data"]
    saved = _put_path(client, intake, path, grade_year, fingerprint)
    assert saved.status_code == 200, saved.text
    return path["grade_plans"][grade_year]["course_nodes"]


def _impact(client, intake: dict, grade_year: str = "year_3") -> dict:
    response = client.post(
        f"/internal/students/{DEMO_USER_UID}/learning-paths/{grade_year}/impact",
        headers=INTERNAL,
        json={"intake_courses": intake["courses"]},
    )
    assert response.status_code == 200, response.text
    return response.json()


def _replace_course(intake: dict, index: int, title: str) -> dict:
    changed = copy.deepcopy(intake)
    changed["courses"][index] = {
        **changed["courses"][index],
        "title": title,
        "source_outline_section_ids": [f"{title}-1", f"{title}-2"],
    }
    return changed


def _study(engine, course_id: str, grade_year: str = "year_3", score: int = 90) -> None:
    """一门课有大纲、两节讲解、一份测验、一次作答和一章通过记录。"""
    with Session(engine) as session:
        session.add(
            UserCourseKnowledgeOutline(
                user_uid=DEMO_USER_UID,
                course_id=course_id,
                grade_year=grade_year,
                course_name="旧课名",
                outline_data={
                    "course_name": "旧课名",
                    "section_composed_markdowns": {"1.1": "讲解", "1.2": "讲解"},
                },
            )
        )
        session.add(
            ChapterQuiz(
                quiz_id=f"quiz-{course_id}",
                user_uid=DEMO_USER_UID,
                course_node_id=course_id,
                chapter_id="1",
                chapter_title="第一章",
                questions=[],
            )
        )
        session.flush()
        session.add(
            ChapterQuizAttempt(
                attempt_id=f"attempt-{course_id}",
                quiz_id=f"quiz-{course_id}",
                user_uid=DEMO_USER_UID,
                answers={},
                score=score,
                passed=True,
                grading_result={},
            )
        )
        session.add(
            ChapterProgress(
                user_uid=DEMO_USER_UID,
                course_node_id=course_id,
                chapter_id="1",
                state="passed",
                best_score=score,
            )
        )
        session.commit()


def _content_ids(engine) -> dict[str, set[str]]:
    with Session(engine) as session:
        return {
            "outlines": set(
                session.exec(select(UserCourseKnowledgeOutline.course_id)).all()
            ),
            "progress": set(session.exec(select(ChapterProgress.course_node_id)).all()),
            "quizzes": set(session.exec(select(ChapterQuiz.course_node_id)).all()),
            "attempts": set(session.exec(select(ChapterQuizAttempt.attempt_id)).all()),
        }


def _pass_current(engine, times: int) -> None:
    with Session(engine) as session:
        for _ in range(times):
            advance_current_learning_course(session, DEMO_USER_UID, "year_3", 90)


def _statuses(engine, grade_year: str = "year_3") -> list[tuple[str, str]]:
    with Session(engine) as session:
        path = get_year_learning_path(session, DEMO_USER_UID, grade_year)
        courses = get_grade_courses(path, grade_year)
        statuses = course_statuses(
            courses, get_current_learning_course(path), grade_year
        )
    return [
        (course["course_or_chapter_theme"], status)
        for course, status in zip(courses, statuses, strict=True)
    ]


def test_replacing_one_course_only_drops_that_course(ctx) -> None:
    client, engine = ctx
    intake = _confirmed_intake()
    old = _generate(client, intake)
    first, last = old[0]["course_node_id"], old[-1]["course_node_id"]
    _study(engine, first)

    changed = _replace_course(intake, len(old) - 1, "换进来的课")
    # 被换掉的课没有任何内容，不算风险。
    impact = _impact(client, changed)
    assert (impact["removed_courses"], impact["warnings"]) == ([], [])
    new = _generate(client, changed)

    assert [n["course_node_id"] for n in new[:-1]] == [
        n["course_node_id"] for n in old[:-1]
    ]
    assert new[-1]["course_node_id"] != last
    assert _content_ids(engine) == {
        "outlines": {first},
        "progress": {first},
        "quizzes": {first},
        "attempts": {f"attempt-{first}"},
    }


def test_rewording_goals_and_titles_keeps_everything(ctx) -> None:
    client, engine = ctx
    intake = _confirmed_intake()
    old = _generate(client, intake)
    _study(engine, old[0]["course_node_id"])

    renamed = copy.deepcopy(intake)
    renamed["courses"][0]["title"] = "换个叫法"
    renamed["courses"][0]["purpose"] = "换个说法"
    plan = _plan_for(renamed)
    for spec in plan["course_specs"]:
        spec["goal"] = "模型重写的目标"
    path = _assemble(client, renamed, plan).json()["path_data"]
    _save(client, renamed, path)

    assert old[0]["course_node_id"] in _content_ids(engine)["progress"]
    with Session(engine) as session:
        outline = session.exec(select(UserCourseKnowledgeOutline)).one()
        assert outline.course_name == "换个叫法"
        assert outline.outline_data["course_name"] == "换个叫法"
        assert len(outline.outline_data["section_composed_markdowns"]) == 2


def test_impact_lists_exactly_what_will_be_deleted(ctx) -> None:
    client, engine = ctx
    intake = _confirmed_intake()
    old = _generate(client, intake)
    _study(engine, old[0]["course_node_id"])
    changed = _replace_course(intake, 0, "换进来的课")

    impact = _impact(client, changed)
    title = intake["courses"][0]["title"]
    assert impact["warnings"] == [
        f"《{title}》：课程大纲、2 个小节的讲解、1 份章节测验、"
        "1 次作答记录、1 章的通过记录"
    ]
    assert impact["removed_courses"][0]["course_node_id"] == old[0]["course_node_id"]
    # 同样的课放到另一个年级规划，不涉及大三的内容。
    assert _impact(client, changed, "year_4")["warnings"] == []

    _generate(client, changed)
    assert all(not ids for ids in _content_ids(engine).values())


def test_switching_direction_starts_new_courses_from_scratch(ctx) -> None:
    client, engine = ctx
    intake = _confirmed_intake()
    count = len(_generate(client, intake))
    _pass_current(engine, 2)
    assert [s for _, s in _statuses(engine)][:3] == ["completed"] * 2 + ["current"]

    changed = intake
    for index in range(count):
        changed = _replace_course(changed, index, f"新方向{index}")
    assert len(_impact(client, changed)["warnings"]) == 2
    _generate(client, changed)
    assert [s for _, s in _statuses(engine)] == ["current"] + ["locked"] * (count - 1)


def test_progress_follows_the_course_not_its_position(ctx) -> None:
    client, engine = ctx
    intake = _confirmed_intake()
    _generate(client, intake)
    _pass_current(engine, 2)
    titles = [c["title"] for c in intake["courses"]]

    # 学完的第 1、2 门调到新课后面。
    changed = _replace_course(intake, 3, "插到最前的新课")
    moved = changed["courses"].pop(3)
    changed["courses"].insert(0, moved)
    _generate(client, changed)
    assert _statuses(engine)[:4] == [
        ("插到最前的新课", "current"),
        (titles[0], "completed"),
        (titles[1], "completed"),
        (titles[2], "locked"),
    ]
    snapshot = client.get(
        f"/internal/students/{DEMO_USER_UID}/learning-paths/progress-snapshots",
        headers=INTERNAL,
    ).json()["snapshots"][0]
    assert snapshot["completed_courses"] == 2

    # 新课通过后跳过已学完的两门，直接到第 3 门。
    _pass_current(engine, 1)
    assert _statuses(engine)[3] == (titles[2], "current")


def test_all_done_year_gets_a_current_course_when_one_is_added(ctx) -> None:
    client, engine = ctx
    intake = _confirmed_intake()
    count = len(_generate(client, intake))
    _pass_current(engine, count)
    assert {s for _, s in _statuses(engine)} == {"completed"}
    _generate(client, _replace_course(intake, count - 1, "新课"))
    assert _statuses(engine)[-1] == ("新课", "current")


def test_planning_the_next_year_leaves_the_old_year_alone(ctx) -> None:
    client, engine = ctx
    intake = _confirmed_intake()
    old = _generate(client, intake)
    _study(engine, old[0]["course_node_id"])
    before = _content_ids(engine)

    assert _impact(client, intake, "year_4")["warnings"] == []
    new = _generate(client, intake, "year_4")
    assert {n["course_node_id"] for n in new}.isdisjoint(
        n["course_node_id"] for n in old
    )
    assert _content_ids(engine) == before
    with Session(engine) as session:
        assert get_year_learning_path(session, DEMO_USER_UID, "year_3")


def test_legacy_multi_year_row_keeps_other_years(ctx) -> None:
    client, engine = ctx
    with Session(engine) as session:
        upsert_year_learning_path(
            session, DEMO_USER_UID, "year_3", "旧路径", _multi_year_path()
        )
    intake = _confirmed_intake()
    _generate(client, intake)
    assert _statuses(engine, "year_1") == [("编程基础", "completed")]
    with Session(engine) as session:
        rows = session.exec(select(UserYearLearningPath)).all()
        assert {row.grade_year for row in rows} == {
            "year_1",
            "year_2",
            "year_3",
            "year_4",
        }
        assert all(set(r.path_data["grade_plans"]) == {r.grade_year} for r in rows)
