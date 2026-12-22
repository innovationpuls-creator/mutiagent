"""无教材课与教材课混排：草案（网关校验后的结果）→ 路径 → 大纲 → 正文。"""

from __future__ import annotations

import copy
import json
from pathlib import Path

import pytest
from sqlmodel import Session

from app.core.config import DEFAULT_INTERNAL_API_TOKEN
from app.database import DEMO_USER_UID
from app.models import Textbook
from app.orchestration.source_mode import GENERAL_SOURCE_NOTE, course_source_issue
from app.services import course_generation_status_service as lock_service
from app.services.course_knowledge_service import upsert_user_course_knowledge_outline
from tests.test_internal_outline_api import (  # noqa: F401
    ALL,
    _compose,
    _context,
    _naming,
    ctx,
)
from tests.test_learning_path_agent_contract import (
    _complete_profile,
    _llm_learning_path_plan_payload,
)

INTERNAL = {"X-Internal-Token": DEFAULT_INTERNAL_API_TOKEN}
BASE = f"/internal/students/{DEMO_USER_UID}"
MIXED = json.loads(
    (
        Path(__file__).parents[2] / "contracts/internal/mixed-source-courses.json"
    ).read_text()
)
NO_SOURCE = {
    "source_mode": "general",
    "source_textbook_id": "",
    "source_textbook_title": "",
}


@pytest.fixture(autouse=True)
def _clean_locks():
    lock_service._RUNNING.clear()
    yield
    lock_service._RUNNING.clear()


def _assemble(client, courses: list[dict]):
    return client.post(
        f"{BASE}/learning-paths/year_3/assemble",
        headers=INTERNAL,
        json={
            "profile": _complete_profile(),
            "learning_topic": MIXED["learning_topic"],
            "plan": _llm_learning_path_plan_payload([c["title"] for c in courses]),
            "intake_courses": courses,
        },
    )


def _save_path(client, path: dict) -> None:
    """直接改库里的路径，不是重新规划，所以不带装配时的路径版本。"""
    path = {key: value for key, value in path.items() if key != "_base_path_version"}
    client.put(
        f"{BASE}/learning-paths/year_3",
        headers=INTERNAL,
        json={"learning_topic": MIXED["learning_topic"], "path_data": path},
    ).raise_for_status()


@pytest.fixture
def mixed(ctx):  # noqa: F811
    client, engine, _ = ctx
    assembled = _assemble(client, MIXED["accepted_courses"])
    assert assembled.status_code == 200, assembled.text
    path = assembled.json()["path_data"]
    _save_path(client, path)
    return client, engine, path


def _general_sections(chapters: int = 3) -> list[dict]:
    sections = []
    for chapter in range(1, chapters + 1):
        ids = [(str(chapter), "")] + [
            (f"{chapter}.{index}", str(chapter)) for index in (1, 2)
        ]
        for section_id, parent in ids:
            sections.append(
                {
                    "section_id": section_id,
                    "parent_section_id": parent,
                    "title": f"生命体征测量 {section_id}",
                    "description": "说明这一部分的操作目的、步骤和观察要点。",
                    "key_knowledge_points": ["体温测量", "ICU"],
                }
            )
    return sections


def _general_naming(sections: list[dict] | None = None) -> dict:
    return {
        "personalization_summary": "按你的实习安排，先练测量再练无菌操作。",
        "sections": _general_sections() if sections is None else sections,
    }


def _save_outlines(client, context: dict, outlines: list[dict]):
    return client.post(
        f"{BASE}/course-outlines/batch",
        headers=INTERNAL,
        json={"path_fingerprints": context["path_fingerprints"], "outlines": outlines},
    )


def _section_url(course_id: str, section_id: str, tail: str) -> str:
    return f"{BASE}/courses/{course_id}/sections/{section_id}/{tail}"


# ── 路径 ─────────────────────────────────────────────────────────────


def test_path_nodes_record_the_source_mode(mixed) -> None:
    _, _, path = mixed
    nodes = path["grade_plans"]["year_3"]["course_nodes"]
    assert [n["source_mode"] for n in nodes] == ["general"] + ["textbook"] * 3
    assert {key: nodes[0][key] for key in NO_SOURCE} == NO_SOURCE
    assert nodes[0]["source_outline_section_ids"] == []


@pytest.mark.parametrize(
    "lost",
    [
        {"source_textbook_id": ""},
        {"source_textbook_id": None},
        {"source_textbook_title": ""},
        {"source_outline_section_ids": []},
        {"source_outline_section_ids": None},
    ],
)
def test_textbook_course_that_lost_its_binding_is_refused(ctx, lost) -> None:  # noqa: F811
    client, _, _ = ctx
    courses = copy.deepcopy(MIXED["accepted_courses"])
    courses[1].update(lost)
    refused = _assemble(client, courses)
    assert refused.status_code == 422
    assert "没有绑定教材小节" in refused.json()["detail"]
    # 旧数据没有 source_mode，同样按教材课处理，不会因为字段为空变成通用课。
    courses[1].pop("source_mode")
    assert _assemble(client, courses).status_code == 422


def test_general_course_must_not_carry_a_textbook(ctx) -> None:  # noqa: F811
    client, _, _ = ctx
    courses = copy.deepcopy(MIXED["accepted_courses"])
    courses[0]["source_textbook_title"] = "护理学基础"
    refused = _assemble(client, courses)
    assert refused.status_code == 422
    assert "无教材课程，不能填写教材名" in refused.json()["detail"]


def test_missing_mode_with_a_complete_binding_is_a_textbook_course() -> None:
    legacy = copy.deepcopy(MIXED["accepted_courses"][1])
    legacy.pop("source_mode")
    assert course_source_issue(legacy) == ""


def test_blank_plan_text_falls_back_to_neutral_wording(ctx) -> None:  # noqa: F811
    client, _, _ = ctx
    courses = MIXED["accepted_courses"]
    plan = _llm_learning_path_plan_payload([c["title"] for c in courses])
    blank = ("goal_type", "desired_outcome", "four_year_outcome", "next_action")
    plan.update(dict.fromkeys(blank, ""))
    path = client.post(
        f"{BASE}/learning-paths/year_3/assemble",
        headers=INTERNAL,
        json={
            "profile": _complete_profile(),
            "learning_topic": MIXED["learning_topic"],
            "plan": plan,
            "intake_courses": courses,
        },
    ).json()["path_data"]
    assert path["learning_goal"]["goal_type"] == "课程学习"
    assert (
        path["learning_goal"]["desired_outcome"]
        == path["current_learning_course"]["course_goal"]
    )
    assert path["current_learning_course"]["next_action"] == "开始第一章的学习"


# ── 大纲 ─────────────────────────────────────────────────────────────


def test_one_unavailable_textbook_only_fails_its_own_course(mixed) -> None:
    client, engine, path = mixed
    with Session(engine) as session:
        book = session.get(Textbook, "textbook-3")
        book.student_availability_status = "archived"
        session.add(book)
        session.commit()
    context = _context(client, ALL).json()
    assert [c["course_name"] for c in context["courses"]] == [
        "基础护理操作",
        "数据组织与查询效率",
        "数据整理综合练习",
    ]
    [failed] = context["failed_courses"]
    assert failed["course_name"] == "护理记录的线性结构"
    assert "教材当前不可用" in failed["reason"]
    # 只要这一门时，仍直接给出原因。
    single = _context(client, failed["course_node_id"])
    assert single.status_code == 422 and "教材当前不可用" in single.json()["detail"]


def test_lost_binding_after_the_path_was_saved_fails_only_that_course(mixed) -> None:
    client, _, path = mixed
    path["grade_plans"]["year_3"]["course_nodes"][1]["source_textbook_id"] = ""
    _save_path(client, path)
    context = _context(client, ALL).json()
    assert len(context["courses"]) == 3
    [failed] = context["failed_courses"]
    assert "《数据组织与查询效率》没有绑定教材小节" in failed["reason"]


def test_general_outline_reports_every_structure_problem(mixed) -> None:
    client, _, _ = mixed
    course = _context(client, "").json()["courses"][0]
    assert course["source_mode"] == "general" and course["skeleton"] == []

    def refused(sections: list[dict]) -> str:
        res = _compose(client, course, _general_naming(sections))
        assert res.status_code == 422, res.text
        return res.json()["detail"]

    good = _general_sections()
    without_children = [s for s in good if not s["section_id"].startswith("2.")]
    assert "第 2 章至少要有一个小节" in refused(without_children)
    assert "章的数量必须在 3 到 10 之间" in refused(good[:6])
    assert "缺少 sections" in refused([])
    gap = [s for s in good if s["section_id"] != "1.1"]
    assert "第 1 章的小节编号必须依次为 1.1，当前是 1.2" in refused(gap)
    wrong_parent = copy.deepcopy(good)
    wrong_parent[1]["parent_section_id"] = "3"
    assert "1.1 的 parent_section_id 应为1" in refused(wrong_parent)
    assert "编号 1.1 重复" in refused([*good, good[1]])
    deep = [*good, {**good[1], "section_id": "1.1.1", "parent_section_id": "1.1"}]
    assert "编号「1.1.1」不合规" in refused(deep)
    citing = copy.deepcopy(good)
    citing[1]["description"] = "依据教材《基础护理学》讲解测量步骤。"
    assert "不存在的教材" in refused(citing)
    blank = copy.deepcopy(good)
    blank[2]["key_knowledge_points"] = []
    assert "1.2 缺少标题、说明或知识点" in refused(blank)


def test_knowledge_points_may_be_foreign_terms_but_not_all_of_them(mixed) -> None:
    client, _, _ = mixed
    course = _context(client, "数据组织与查询效率").json()["courses"][0]

    def with_points(*points: str) -> dict:
        text = {
            "title": "现在完成时",
            "description": "用中文说明本节要学什么。",
            "key_knowledge_points": list(points),
        }
        return _naming(course, **{"1.1": text})

    accepted = with_points("现在完成时", "Present Perfect", "SWOT")
    assert _compose(client, course, accepted).status_code == 200
    # 中文讲解后附教材原文术语不算照抄，单独照抄标题仍会退回。
    explained = with_points("复杂度分析（Complexity Analysis）")
    assert _compose(client, course, explained).status_code == 200
    copied = _compose(client, course, with_points("复杂度", "Complexity Analysis"))
    assert "英文教材标题" in copied.json()["detail"]
    foreign = _compose(client, course, with_points("ICU", "SWOT")).json()["detail"]
    assert "章节 1.1" in foreign and "ICU、SWOT" in foreign


# ── 全链路 ────────────────────────────────────────────────────────────

GENERAL_MARKDOWN = """## 学习目标
- 能独立完成一次体温测量并正确记录。

## 核心概念
生命体征包括体温、脉搏、呼吸和血压，用来判断身体的基本状态。

## 步骤讲解
1. 核对对象信息并说明目的。
2. 检查体温计并放置到测量部位。
3. 到时间后读数并记录。

## 练习任务
为一位家人测量体温，写下时间、部位和读数。

## 检查标准
- [ ] 核对了对象信息
- [ ] 测量部位正确
- [ ] 读数准确
- [ ] 记录完整
"""


def _outline_all(client) -> tuple[dict, list[dict]]:
    context = _context(client, ALL).json()
    outlines = []
    for course in context["courses"]:
        naming = (
            _general_naming() if course["source_mode"] == "general" else _naming(course)
        )
        composed = _compose(client, course, naming)
        assert composed.status_code == 200, composed.text
        outlines.append(composed.json()["outline"])
    saved = _save_outlines(client, context, outlines)
    assert saved.status_code == 200, saved.text
    return context, outlines


def _validate(client, course_id: str, section_id: str, markdown: str) -> dict:
    return client.post(
        _section_url(course_id, section_id, "markdown/validate"),
        headers=INTERNAL,
        json={"raw_output": markdown},
    ).json()


def test_mixed_courses_go_from_draft_to_section_document(mixed) -> None:
    client, _, _ = mixed
    _, outlines = _outline_all(client)
    general, textbook = outlines[0], outlines[1]
    assert {s["source_mode"] for s in general["sections"]} == {"general"}
    assert {s["source_mode"] for s in textbook["sections"]} == {"textbook"}
    assert all(s["source_section_ids"] == [] for s in general["sections"])
    assert all(s["source_section_ids"] for s in textbook["sections"])

    ready = client.post(
        f"{BASE}/courses/{general['course_id']}/chapters/1/generation-prepare",
        headers=INTERNAL,
        json={"mode": "generate"},
    ).json()
    assert ready["status"] == "ready", ready
    assert [s["section_id"] for s in ready["sections"]] == ["1.1", "1.2"]

    prompts = {
        outline["source_mode"]: client.post(
            _section_url(outline["course_id"], "1.1", "markdown/prompt"),
            headers=INTERNAL,
            json={},
        ).json()
        for outline in (general, textbook)
    }
    joined = {mode: p["system_prompt"] + p["query"] for mode, p in prompts.items()}
    assert "textbook_evidence_pack" not in joined["general"]
    assert "本科阶段通行" in joined["general"]
    assert "唯一的正文事实来源" in joined["textbook"]
    assert '"evidence_text"' in joined["textbook"]

    done = _validate(client, general["course_id"], "1.1", GENERAL_MARKDOWN)
    assert done["ok"] is True, done
    assert f"## 来源\n- {GENERAL_SOURCE_NOTE}" in done["value"]["markdown"]
    cited = _validate(client, textbook["course_id"], "1.1", GENERAL_MARKDOWN)
    assert cited["ok"] is True, cited
    assert "《Data Structures 2》" in cited["value"]["markdown"]
    assert GENERAL_SOURCE_NOTE not in cited["value"]["markdown"]


def test_general_document_cannot_invent_a_textbook(mixed) -> None:
    client, _, _ = mixed
    _, outlines = _outline_all(client)
    course_id = outlines[0]["course_id"]
    invented = GENERAL_MARKDOWN + "\n## 来源\n- 《编造的教材》第 3 章\n"
    kept = _validate(client, course_id, "1.1", invented)
    assert kept["ok"] is True and "编造的教材" not in kept["value"]["markdown"]
    citing = GENERAL_MARKDOWN.replace(
        "用来判断", "《护理学基础》第 25 页指出，它用来判断"
    )
    refused = _validate(client, course_id, "1.1", citing)
    assert refused["ok"] is False and "《护理学基础》第 25 页" in refused["issue"]


def test_outline_that_lost_its_binding_cannot_generate_documents(mixed) -> None:
    client, engine, path = mixed
    _, outlines = _outline_all(client)
    # 直接写入一份丢了绑定的旧大纲，模拟数据损坏。
    broken = copy.deepcopy(outlines[1])
    for section in broken["sections"]:
        section.pop("source_mode")
        section["source_section_ids"] = []
    course_id = broken["course_id"]
    # 不指明重写时保存不会覆盖已有大纲，所以坏数据只能直接写库。
    with Session(engine) as session:
        upsert_user_course_knowledge_outline(session, DEMO_USER_UID, broken)
    prompt = client.post(
        _section_url(course_id, "1.1", "markdown/prompt"), headers=INTERNAL, json={}
    )
    assert prompt.status_code == 422
    assert "没有绑定教材小节" in prompt.json()["detail"]

    nodes = path["grade_plans"]["year_3"]["course_nodes"]
    current = {**path["current_learning_course"], "course_node_id": course_id}
    path["current_learning_course"] = {**current, "course_or_chapter_theme": "x"}
    path["current_learning_courses"] = [path["current_learning_course"]]
    nodes[0]["progress_state"] = "completed"
    _save_path(client, path)
    prepared = client.post(
        f"{BASE}/courses/{course_id}/chapters/1/generation-prepare",
        headers=INTERNAL,
        json={"mode": "generate"},
    ).json()
    assert prepared["status"] == "refused"
    assert "没有绑定教材小节" in prepared["message"]


def test_regenerating_a_legacy_outline_keeps_its_documents(mixed) -> None:
    """旧大纲没有 source_mode；补上字段不算大纲变化，不能清掉讲解。"""
    from app.services.course_knowledge_service import _outline_sections_changed

    client, _, _ = mixed
    _, outlines = _outline_all(client)
    legacy = copy.deepcopy(outlines[1])
    for section in legacy["sections"]:
        section.pop("source_mode")
    assert _outline_sections_changed(legacy, outlines[1]) is False
    switched = copy.deepcopy(outlines[1])
    for section in switched["sections"]:
        section["source_mode"] = "general"
    assert _outline_sections_changed(outlines[1], switched) is True
