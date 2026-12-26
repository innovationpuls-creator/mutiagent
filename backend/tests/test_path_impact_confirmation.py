"""学生确认的影响与保存时实际删除的内容必须一致；课程身份与教材绑定的边界。"""

from __future__ import annotations

import copy
import threading

import pytest
from sqlmodel import Session, select

from app.database import DEMO_USER_UID
from app.models import (
    ChapterProgress,
    ChapterQuiz,
    Textbook,
    TextbookSectionContent,
)
from app.services.course_identity import match_courses, source_identity
from app.services.knowledge_base_service import validate_course_textbook_binding
from app.services.learning_path_service import get_year_learning_path
from app.services.student_lock import lock_student
from tests.test_internal_learning_path_api import (  # noqa: F401
    INTERNAL,
    _assemble,
    _confirmed_intake,
    _content_ids,
    _generate,
    _impact,
    _plan_for,
    _put_path,
    _replace_course,
    _study,
    ctx,
)


def _planned(client, intake: dict) -> tuple[dict, str]:
    """学生确认当时的影响，随后装配好路径、还没保存。"""
    fingerprint = _impact(client, intake)["fingerprint"]
    path = _assemble(client, intake, _plan_for(intake)).json()["path_data"]
    return path, fingerprint


def _quiz(course_id: str, quiz_id: str) -> ChapterQuiz:
    return ChapterQuiz(
        quiz_id=quiz_id,
        user_uid=DEMO_USER_UID,
        course_node_id=course_id,
        chapter_id="2",
        chapter_title="第二章",
        questions=[],
    )


def _themes(engine) -> list[str]:
    with Session(engine) as session:
        path = get_year_learning_path(session, DEMO_USER_UID, "year_3")
    return [
        node["course_or_chapter_theme"]
        for node in path["grade_plans"]["year_3"]["course_nodes"]
    ]


# ── 第 1 条：删除前按实际内容重新核对 ────────────────────────────────


def test_content_added_after_the_confirmation_is_not_deleted(ctx) -> None:  # noqa: F811
    client, engine = ctx
    intake = _confirmed_intake()
    course_id = _generate(client, intake)[0]["course_node_id"]
    changed = _replace_course(intake, 0, "换进来的课")
    path, confirmed = _planned(client, changed)

    _study(engine, course_id)  # 另一个标签页
    before = _content_ids(engine)
    refused = _put_path(client, changed, path, fingerprint=confirmed)
    assert refused.status_code == 409
    impact = refused.json()["detail"]["path_impact"]
    assert "2 个小节的讲解" in impact["warnings"][0]
    assert _content_ids(engine) == before
    assert _themes(engine)[0] == intake["courses"][0]["title"]

    # 保存时算出的影响与重新预览的一致，确认后就能保存。
    assert impact == _impact(client, changed)
    saved = _put_path(client, changed, path, fingerprint=impact["fingerprint"])
    assert saved.status_code == 200
    assert _content_ids(engine)["outlines"] == set()


def test_more_work_in_an_already_confirmed_course_asks_again(ctx) -> None:  # noqa: F811
    client, engine = ctx
    intake = _confirmed_intake()
    course_id = _generate(client, intake)[0]["course_node_id"]
    _study(engine, course_id)
    changed = _replace_course(intake, 0, "换进来的课")
    path, confirmed = _planned(client, changed)
    with Session(engine) as session:
        quiz = session.get(ChapterQuiz, f"quiz-{course_id}")
        quiz.questions = [{"question_id": "q1"}]  # 数量没变，内容变了
        session.add(quiz)
        session.commit()
    assert _put_path(client, changed, path, fingerprint=confirmed).status_code == 409
    assert _put_path(client, changed, path).status_code == 409


def test_save_waits_for_a_running_submission_and_sees_it(ctx) -> None:  # noqa: F811
    """测验提交持有学生锁期间保存路径：等它提交完再核对，而不是删掉它。"""
    client, engine = ctx
    intake = _confirmed_intake()
    course_id = _generate(client, intake)[0]["course_node_id"]
    changed = _replace_course(intake, 0, "换进来的课")
    path, confirmed = _planned(client, changed)
    responses = []
    with Session(engine) as session:
        lock_student(session, DEMO_USER_UID)
        session.add(_quiz(course_id, "quiz-in-flight"))
        session.flush()
        worker = threading.Thread(
            target=lambda: responses.append(
                _put_path(client, changed, path, fingerprint=confirmed)
            )
        )
        worker.start()
        worker.join(timeout=0.5)
        assert worker.is_alive()
        session.commit()
    worker.join(timeout=10)
    assert responses[0].status_code == 409
    assert _content_ids(engine)["quizzes"] == {course_id}


def test_an_older_plan_cannot_overwrite_a_newer_one(ctx) -> None:  # noqa: F811
    client, engine = ctx
    intake = _confirmed_intake()
    _generate(client, intake)
    older = _replace_course(intake, 0, "换进来的课")
    path, confirmed = _planned(client, older)
    _generate(client, _replace_course(intake, 1, "新课"))
    refused = _put_path(client, older, path, fingerprint=confirmed)
    assert refused.status_code == 409
    assert refused.json()["detail"]["path_impact"]["warnings"] == []
    assert _themes(engine)[1] == "新课"


def test_progress_and_page_views_do_not_ask_again(ctx) -> None:  # noqa: F811
    """没有要删的内容时一次确认就保存：保留课上的学习、浏览产生的进度行都不算。"""
    client, engine = ctx
    intake = _confirmed_intake()
    nodes = _generate(client, intake)
    changed = _replace_course(intake, 4, "换进来的课")
    path, confirmed = _planned(client, changed)
    _study(engine, nodes[0]["course_node_id"])
    with Session(engine) as session:
        session.add(
            ChapterProgress(
                user_uid=DEMO_USER_UID,
                course_node_id=nodes[4]["course_node_id"],
                chapter_id="1",
                state="available",
            )
        )
        session.commit()
    saved = _put_path(client, changed, path, fingerprint=confirmed)
    assert saved.status_code == 200, saved.text
    assert "_base_path_version" not in saved.json()["path_data"]


# ── 第 2 条：课程身份 ────────────────────────────────────────────────


def _general(title: str) -> dict:
    return {"title": title, "source_mode": "general"}


@pytest.mark.parametrize(
    ("left", "right"),
    [
        ("C++ 程序设计", "C# 程序设计"),
        ("C 程序设计", "C++ 程序设计"),
        (".NET 开发", "NET 开发"),
        ("微积分 I", "微积分 II"),
    ],
)
def test_distinguishing_symbols_make_different_courses(left, right) -> None:
    assert match_courses([_general(left)], [_general(right)]) == [None]


@pytest.mark.parametrize(
    ("left", "right"),
    [
        ("Python 程序设计", "python程序设计"),
        ("Ｃ＋＋　程序设计", "C++ 程序设计"),
        ("护理学（上）", "护理学(上)"),
        ("《论语》选读", "论语选读"),
    ],
)
def test_case_width_and_spacing_do_not_matter(left, right) -> None:
    assert source_identity(_general(left)) == source_identity(_general(right))


def test_an_early_course_without_a_binding_is_not_treated_as_replaced() -> None:
    draft = _confirmed_intake()["courses"]
    early = {"course_node_id": "old", "course_or_chapter_theme": draft[0]["title"]}
    assert match_courses([early], draft)[0] is early
    other = {**early, "course_or_chapter_theme": "另一门课"}
    assert match_courses([other], draft) == [None] * len(draft)


# ── 第 9 条：教材绑定连续 ────────────────────────────────────────────


def _rebind(intake: dict, section_ids: list[str]) -> dict:
    changed = copy.deepcopy(intake)
    changed["courses"][0]["source_outline_section_ids"] = section_ids
    return changed


# 目录顺序：textbook-1-section-1、-2、换进来的课-1、-2 ……
SPANNING = ["textbook-1-section-2", "换进来的课-1"]
SKIPPING = ["textbook-1-section-1", "换进来的课-1"]


@pytest.mark.parametrize("section_ids", [SKIPPING, ["新课-1", "新课-1"]])
def test_gaps_and_repeats_are_refused_before_a_path_exists(ctx, section_ids) -> None:  # noqa: F811
    client, _ = ctx
    intake = _rebind(_confirmed_intake(), section_ids)
    title = intake["courses"][0]["title"]
    refused = _assemble(client, intake, _plan_for(intake))
    assert refused.status_code == 422
    assert f"课程《{title}》" in refused.json()["detail"]
    preview = client.post(
        f"/internal/students/{DEMO_USER_UID}/learning-paths/year_3/impact",
        headers=INTERNAL,
        json={"intake_courses": intake["courses"]},
    )
    assert preview.status_code == 422


def test_a_gap_is_refused_with_the_skipped_sections_and_the_limit(ctx) -> None:  # noqa: F811
    _, engine = ctx
    with Session(engine) as session:
        skipped = session.exec(
            select(TextbookSectionContent).where(
                TextbookSectionContent.textbook_id == "textbook-1",
                TextbookSectionContent.section_id == "textbook-1-section-2",
            )
        ).one()
        with pytest.raises(ValueError) as refused:
            validate_course_textbook_binding(session, "textbook-1", SKIPPING)
        listed = f"中间缺少 {skipped.section_id}（{skipped.title}）。"
    assert listed in str(refused.value)
    assert "超过 7 个小节" in str(refused.value)


def test_a_wide_gap_lists_seven_sections_and_the_total(ctx) -> None:  # noqa: F811
    _, engine = ctx
    with Session(engine) as session:
        rows = session.exec(
            select(TextbookSectionContent)
            .where(TextbookSectionContent.textbook_id == "textbook-1")
            .order_by(TextbookSectionContent.order_index)
        ).all()
        inside = [row.section_id for row in rows[1:9]]
        with pytest.raises(ValueError) as refused:
            validate_course_textbook_binding(
                session, "textbook-1", [rows[0].section_id, rows[9].section_id]
            )
    message = str(refused.value)
    assert all(f"{section_id}（" in message for section_id in inside[:7])
    assert f"{inside[7]}（" not in message
    assert "等 8 个。" in message


def test_a_broken_section_order_is_not_reported_as_a_gap(ctx) -> None:  # noqa: F811
    _, engine = ctx
    with Session(engine) as session:
        rows = session.exec(
            select(TextbookSectionContent)
            .where(TextbookSectionContent.section_id.in_(SPANNING))
            .where(TextbookSectionContent.textbook_id == "textbook-1")
        ).all()
        for row in rows:
            row.order_index = 1
            session.add(row)
        session.flush()
        with pytest.raises(ValueError, match="目录顺序有误") as refused:
            validate_course_textbook_binding(session, "textbook-1", SPANNING)
    assert "中间缺少" not in str(refused.value)


def test_a_course_may_span_textbook_chapters(ctx) -> None:  # noqa: F811
    client, engine = ctx
    intake = _rebind(_confirmed_intake(), SPANNING)
    assert _assemble(client, intake, _plan_for(intake)).status_code == 200
    with Session(engine) as session:
        rows = validate_course_textbook_binding(session, "textbook-1", SPANNING[::-1])
    assert [row["section_id"] for row in rows] == SPANNING


def test_an_unchanged_course_survives_its_textbook_being_archived(ctx) -> None:  # noqa: F811
    """已有的课绑定没变就不拦，否则教材下架后学生被迫丢掉学过的内容。"""
    client, engine = ctx
    intake = _confirmed_intake()
    _study(engine, _generate(client, intake)[0]["course_node_id"])
    with Session(engine) as session:
        book = session.get(Textbook, "textbook-1")
        book.student_availability_status = "archived"
        session.add(book)
        session.commit()
    _generate(client, _replace_course(intake, 4, "换进来的课"))
    assert len(_content_ids(engine)["outlines"]) == 1
