"""批量只补缺少的大纲；重写已有大纲要先确认影响，并在同一事务内清掉失效数据。"""

from __future__ import annotations

import copy

import pytest
from sqlmodel import Session, select

from app.database import DEMO_USER_UID
from app.models import (
    ChapterProgress,
    ChapterQuiz,
    ChapterQuizAttempt,
    UserCourseKnowledgeOutline,
    UserYearLearningPath,
)
from app.services import course_generation_status_service as lock_service
from app.services.course_identity import course_statuses, with_inherited_progress
from app.services.leaf_service import read_leaf_course
from app.services.learning_path_service import (
    advance_current_learning_course,
    get_year_learning_path,
    is_course_completed,
    upsert_year_learning_path,
)
from tests.test_source_mode_flow import (  # noqa: F401
    ALL,
    BASE,
    INTERNAL,
    _clean_locks,
    _compose,
    _context,
    _general_naming,
    _general_sections,
    _outline_all,
    _save_path,
    ctx,
    mixed,
)


def _save(client, context: dict, outlines: list[dict], course_ref="", impact=None):
    return client.post(
        f"{BASE}/course-outlines/batch",
        headers=INTERNAL,
        json={
            "path_fingerprints": context["path_fingerprints"],
            "outlines": outlines,
            "course_ref": course_ref,
            "impact_fingerprint": impact,
        },
    )


def _learn(engine, course_id: str) -> None:
    """第一章有讲解、测验、作答和通过记录。"""
    with Session(engine) as session:
        row = session.get(UserCourseKnowledgeOutline, (DEMO_USER_UID, course_id))
        row.outline_data = {
            **row.outline_data,
            "section_composed_markdowns": {"1.1": {"markdown": "讲解"}},
        }
        session.add(row)
        session.add(
            ChapterQuiz(
                quiz_id="quiz-1",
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
                attempt_id="attempt-1",
                quiz_id="quiz-1",
                user_uid=DEMO_USER_UID,
                answers={},
                score=90,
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
            )
        )
        session.commit()


def _stored(engine, course_id: str) -> tuple[dict, int, int, int]:
    with Session(engine) as session:
        row = session.get(UserCourseKnowledgeOutline, (DEMO_USER_UID, course_id))
        counts = [
            len(session.exec(select(model)).all())
            for model in (ChapterQuiz, ChapterQuizAttempt, ChapterProgress)
        ]
        return copy.deepcopy(row.outline_data), *counts


def _rewritten(client, course: dict) -> dict:
    composed = _compose(client, course, _general_naming(_general_sections(4)))
    assert composed.status_code == 200, composed.text
    return composed.json()["outline"]


@pytest.fixture
def studied(mixed):  # noqa: F811
    client, engine, _ = mixed
    _, outlines = _outline_all(client)
    course_id = outlines[0]["course_id"]
    _learn(engine, course_id)
    return client, engine, course_id, outlines


def test_batch_only_fills_the_missing_outline(studied) -> None:
    client, engine, course_id, outlines = studied
    missing = outlines[2]["course_id"]
    with Session(engine) as session:
        session.delete(
            session.get(UserCourseKnowledgeOutline, (DEMO_USER_UID, missing))
        )
        session.commit()
    context = _context(client, ALL).json()
    assert [c["course_node_id"] for c in context["courses"]] == [missing]
    assert context["rebuild_impact"] is None

    # 即使批量请求里带着已有的课（比如两个标签页同时补），也不会覆盖它。
    before = _stored(engine, course_id)
    rewritten = copy.deepcopy(outlines[0])
    rewritten["sections"][0]["title"] = "重新编排的一章"
    saved = _save(client, context, [rewritten, outlines[2]], ALL)
    assert saved.json()["saved_course_ids"] == [missing]
    assert _stored(engine, course_id) == before


def test_nothing_missing_says_so(studied) -> None:
    client, _, _, _ = studied
    every = _context(client, ALL)
    assert every.status_code == 422 and "都已有大纲" in every.json()["detail"]
    # 没点名课程的请求也不会悄悄重写当前课程。
    current = _context(client, "")
    assert current.status_code == 422 and "已有大纲" in current.json()["detail"]


def test_rebuild_needs_the_confirmed_impact_and_clears_everything_stale(
    studied,
) -> None:
    client, engine, course_id, _ = studied
    context = _context(client, course_id).json()
    impact = context["rebuild_impact"]
    assert impact["losses"] == [
        "1 个小节的讲解",
        "1 份章节测验",
        "1 次作答记录",
        "1 章的通过记录",
    ]
    outline = _rewritten(client, context["courses"][0])
    before = _stored(engine, course_id)
    refused = _save(client, context, [outline], course_id)
    assert refused.status_code == 409
    assert refused.json()["detail"]["outline_impact"] == impact
    assert _stored(engine, course_id) == before

    saved = _save(client, context, [outline], course_id, impact["fingerprint"])
    assert saved.json()["saved_course_ids"] == [course_id]
    data, *counts = _stored(engine, course_id)
    assert counts == [0, 0, 0]
    assert "section_composed_markdowns" not in data
    assert len(data["sections"]) == 12


def test_new_work_during_the_rebuild_asks_again(studied) -> None:
    client, engine, course_id, _ = studied
    context = _context(client, course_id).json()
    outline = _rewritten(client, context["courses"][0])
    with Session(engine) as session:
        row = session.get(UserCourseKnowledgeOutline, (DEMO_USER_UID, course_id))
        row.outline_data = {
            **row.outline_data,
            "section_composed_markdowns": {
                "1.1": {"markdown": "讲解"},
                "1.2": {"markdown": "讲解"},
            },
        }
        session.add(row)
        session.commit()
    confirmed = context["rebuild_impact"]["fingerprint"]
    refused = _save(client, context, [outline], course_id, confirmed)
    assert refused.status_code == 409
    losses = refused.json()["detail"]["outline_impact"]["losses"]
    assert losses[0] == "2 个小节的讲解"


def test_the_same_chapters_keep_every_result(studied) -> None:
    client, engine, course_id, outlines = studied
    context = _context(client, course_id).json()
    before = _stored(engine, course_id)
    same = {**outlines[0], "personalization_summary": "换一种说法"}
    assert _save(client, context, [same], course_id).status_code == 200
    data, *counts = _stored(engine, course_id)
    assert counts == list(before[1:])
    assert data["section_composed_markdowns"] == {"1.1": {"markdown": "讲解"}}
    assert data["personalization_summary"] == "换一种说法"


def test_rebuilding_a_finished_course_reopens_only_that_course(studied) -> None:
    client, engine, course_id, _ = studied
    with Session(engine) as session:
        for _ in range(2):
            advance_current_learning_course(session, DEMO_USER_UID, "year_3", 90)
    context = _context(client, course_id).json()
    impact = context["rebuild_impact"]
    assert impact["losses"][-1] == "已学完状态"
    outline = _rewritten(client, context["courses"][0])
    saved = _save(client, context, [outline], course_id, impact["fingerprint"])
    assert saved.status_code == 200, saved.text
    with Session(engine) as session:
        path = get_year_learning_path(session, DEMO_USER_UID, "year_3")
        nodes = path["grade_plans"]["year_3"]["course_nodes"]
        statuses = [
            read_leaf_course(
                session, DEMO_USER_UID, node["course_node_id"]
            ).course.status
            for node in nodes[:2]
        ]
    assert statuses == ["current", "completed"]


def _course_states(session: Session, grade_year: str) -> list[str]:
    path = get_year_learning_path(session, DEMO_USER_UID, grade_year)
    return course_statuses(
        path["grade_plans"][grade_year]["course_nodes"],
        path["current_learning_course"],
        grade_year,
    )


def test_rebuilding_in_a_legacy_multi_year_row_keeps_the_other_year(studied) -> None:
    """早期一行存多个年级：重写低年级的课，高年级的完成状态和当前课程不变。"""
    client, engine, course_id, _ = studied
    with Session(engine) as session:
        row = session.get(UserYearLearningPath, (DEMO_USER_UID, "year_3"))
        path = copy.deepcopy(row.path_data)
        later = copy.deepcopy(path["grade_plans"]["year_3"])
        later["grade_id"] = "year_4"
        for index, node in enumerate(later["course_nodes"]):
            node.update(grade_id="year_4", course_node_id=f"later_{index}")
        path["grade_plans"]["year_4"] = later
        current = {
            **path["current_learning_course"],
            "grade_id": "year_4",
            "course_node_id": "later_2",
        }
        path["current_learning_course"] = current
        path["current_learning_courses"] = [current]
        row.path_data = path
        session.add(row)
        session.commit()
        before = _course_states(session, "year_4")
    assert before[:3] == ["completed", "completed", "current"]

    context = _context(client, course_id).json()
    assert "rebuild_impact" in context, context
    impact = context["rebuild_impact"]
    outline = _rewritten(client, context["courses"][0])
    saved = _save(client, context, [outline], course_id, impact["fingerprint"])
    assert saved.status_code == 200, saved.text
    with Session(engine) as session:
        assert _course_states(session, "year_4") == before
        states = _course_states(session, "year_3")
        assert states[0] == "current" and set(states[1:]) == {"completed"}
        advance_current_learning_course(session, DEMO_USER_UID, "year_3", 90)
        assert set(_course_states(session, "year_3")) == {"completed"}
        assert _course_states(session, "year_4") == before


def test_a_finished_course_after_the_current_one_is_reopened_too(studied) -> None:
    """重新规划时插进新课后，学完的课排在当前课后面；重写它也要写回“未学完”。"""
    client, engine, course_id, _ = studied
    with Session(engine) as session:
        path = copy.deepcopy(get_year_learning_path(session, DEMO_USER_UID, "year_3"))
        nodes = path["grade_plans"]["year_3"]["course_nodes"]
        done = {course_id, nodes[1]["course_node_id"]}
        nodes[:] = nodes[2:] + nodes[:2]
        path.pop("current_learning_course")
        path.pop("current_learning_courses")
        path = with_inherited_progress(path, "year_3", done)
        upsert_year_learning_path(session, DEMO_USER_UID, "year_3", "主题", path)
    context = _context(client, course_id).json()
    impact = context["rebuild_impact"]
    assert impact["losses"][-1] == "已学完状态"
    outline = _rewritten(client, context["courses"][0])
    saved = _save(client, context, [outline], course_id, impact["fingerprint"])
    assert saved.status_code == 200, saved.text
    with Session(engine) as session:
        assert not is_course_completed(session, DEMO_USER_UID, "year_3", course_id)


def test_rebuild_waits_for_a_running_generation(studied) -> None:
    client, _, course_id, _ = studied
    lock_service.start_course_generation(DEMO_USER_UID, course_id, "1")
    refused = _context(client, course_id)
    assert refused.status_code == 422 and "正在生成讲解" in refused.json()["detail"]


def test_summary_cannot_cite_a_textbook_for_a_general_course(mixed) -> None:  # noqa: F811
    client, _, _ = mixed
    course = _context(client, "").json()["courses"][0]
    naming = _general_naming()
    naming["personalization_summary"] = "参考教材《基础护理学》第 18 页安排练习。"
    refused = _compose(client, course, naming)
    assert refused.status_code == 422
    assert "personalization_summary" in refused.json()["detail"]


def test_a_skipping_binding_in_old_data_is_explained_before_the_outline(mixed) -> None:  # noqa: F811
    client, engine, path = mixed
    node = path["grade_plans"]["year_3"]["course_nodes"][1]
    node["source_outline_section_ids"] = [node["source_outline_section_ids"][0]] * 2
    _save_path(client, path)
    refused = _context(client, node["course_node_id"])
    assert refused.status_code == 422
    assert "请修改课程草案" in refused.json()["detail"]


def test_planning_the_next_year_keeps_the_old_current_course_generatable(
    studied,
) -> None:
    client, engine, course_id, _ = studied
    with Session(engine) as session:
        path = get_year_learning_path(session, DEMO_USER_UID, "year_3")
        later = copy.deepcopy(path)
        nodes = later["grade_plans"].pop("year_3")["course_nodes"]
        for index, node in enumerate(nodes):
            node.update(grade_id="year_4", course_node_id=f"y4-{index}")
        later["grade_plans"]["year_4"] = {"course_nodes": nodes}
        later["current_learning_course"] = {
            **later["current_learning_course"],
            "grade_id": "year_4",
            "course_node_id": "y4-0",
        }
        later["current_learning_courses"] = [later["current_learning_course"]]
        upsert_year_learning_path(session, DEMO_USER_UID, "year_4", "下一年", later)
        locked = nodes[1]["course_node_id"]
        assert read_leaf_course(session, DEMO_USER_UID, course_id).can_generate is True
        assert read_leaf_course(session, DEMO_USER_UID, locked).can_generate is False

    def prepare(item: str) -> dict:
        return client.post(
            f"{BASE}/courses/{item}/chapters/2/generation-prepare",
            headers=INTERNAL,
            json={"mode": "regenerate"},
        ).json()

    ready = prepare(course_id)
    assert ready["status"] == "ready", ready
    assert "只能为当前课程" in prepare(locked)["message"]
