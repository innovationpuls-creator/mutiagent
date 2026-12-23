from __future__ import annotations

from dataclasses import replace

import pytest
from sqlmodel import Session

from app.core.config import DEFAULT_INTERNAL_API_TOKEN
from app.database import DEMO_USER_UID
from app.orchestration.agents.course_resources import bilibili as bilibili_mod
from app.services import course_generation_status_service as lock_service
from app.services.leaf_service import read_leaf_course
from tests.test_internal_outline_api import (  # noqa: F401
    _compose,
    _context,
    _naming,
    ctx,
)

INTERNAL = {"X-Internal-Token": DEFAULT_INTERNAL_API_TOKEN}
BASE = f"/internal/students/{DEMO_USER_UID}"

GOOD_MARKDOWN = """## 学习目标
- 能说明时间复杂度的含义，并能用大 O 记号估算一段循环代码的增长趋势。
- 能区分最好、最坏与平均情况，并结合教材中的例子解释差异。

## 核心概念
时间复杂度描述算法运行时间随输入规模增长的趋势，而不是某台机器上的具体耗时。教材强调先抓主要增长项，再忽略常数系数与低阶项。

## 步骤讲解
| 步骤 | 操作 | 说明 |
| --- | --- | --- |
| 1 | 找出基本操作 | 通常是循环体内最频繁执行的语句 |
| 2 | 统计执行次数 | 写出关于规模 n 的表达式 |
| 3 | 保留主要增长项 | 去掉常数与低阶项得到大 O |

<!-- video:id=video_1 -->

<!-- animation:id=anim_1 -->

## 练习任务
1. 写出单层循环、双层嵌套循环各自的时间复杂度并说明理由。
2. 给定一段二分查找代码，推导它的执行次数与复杂度。

## 检查标准
- [ ] 能用自己的话解释大 O 记号的含义
- [ ] 能正确判断单层与嵌套循环的复杂度
- [ ] 能指出最好与最坏情况的差异
- [ ] 能把教材例子迁移到新的代码片段
"""


@pytest.fixture
def outlined(ctx):  # noqa: F811
    client, engine, path = ctx
    context = _context(client, "__all_current_grade__").json()
    outlines = [
        _compose(client, course, _naming(course)).json()["outline"]
        for course in context["courses"]
    ]
    client.post(
        f"{BASE}/course-outlines/batch",
        headers=INTERNAL,
        json={"path_fingerprints": context["path_fingerprints"], "outlines": outlines},
    ).raise_for_status()
    course = context["courses"][0]
    leaves = [s for s in course["skeleton"] if s["depth"] == 2]
    return client, course["course_node_id"], [s["section_id"] for s in leaves]


@pytest.fixture(autouse=True)
def _clean_locks():
    lock_service._RUNNING.clear()
    yield
    lock_service._RUNNING.clear()


def _prepare(client, course_id, chapter="1", mode="generate"):
    return client.post(
        f"{BASE}/courses/{course_id}/chapters/{chapter}/generation-prepare",
        headers=INTERNAL,
        json={"mode": mode},
    )


def _section_url(course_id, section_id, tail):
    return f"{BASE}/courses/{course_id}/sections/{section_id}/{tail}"


def test_endpoints_require_token(outlined) -> None:
    client, course_id, _ = outlined
    res = client.post(
        f"{BASE}/courses/{course_id}/chapters/1/generation-prepare", json={}
    )
    assert res.status_code == 401


def test_prepare_gates_locks_and_releases(outlined) -> None:
    client, course_id, leaves = outlined
    other = _prepare(client, "year_3_course_2")
    assert other.json() == {
        "status": "refused",
        "message": "只能为当前课程生成教学内容。",
    }

    ready = _prepare(client, course_id).json()
    assert ready["status"] == "ready"
    assert ready["chapter_section_id"] == "1"
    assert [s["section_id"] for s in ready["sections"]] == [
        leaf for leaf in leaves if leaf.startswith("1.")
    ]
    assert all(s["checkpoints"] == {} for s in ready["sections"])

    assert ready["lease_id"]

    # AC-6: a second request is refused while the first holds the chapter lease.
    busy = _prepare(client, course_id).json()
    assert busy == {"status": "busy", "message": lock_service.BUSY_MESSAGE}
    finish = _finish(client, course_id, ready["lease_id"])
    assert finish.json()["released"] is True
    assert _prepare(client, course_id).json()["status"] == "ready"

    # The default chapter reference resolves to the first generatable chapter.
    lock_service._RUNNING.clear()
    assert _prepare(client, course_id, "default").json()["chapter_section_id"] == "1"


def _finish(client, course_id, lease_id, chapter="1"):
    return client.post(
        f"{BASE}/courses/{course_id}/chapters/{chapter}/generation-finish",
        headers=INTERNAL,
        json={"succeeded_section_ids": [], "lease_id": lease_id},
    )


def _renew(client, course_id, lease_id, chapter="1"):
    return client.post(
        f"{BASE}/courses/{course_id}/chapters/{chapter}/generation-renew",
        headers=INTERNAL,
        json={"lease_id": lease_id},
    )


def _age_leases(seconds: float) -> None:
    for key, status in list(lock_service._RUNNING.items()):
        lock_service._RUNNING[key] = replace(
            status, renewed_at=status.renewed_at - seconds
        )


def test_silent_run_frees_the_chapter_after_the_lease_ttl(outlined) -> None:
    client, course_id, _ = outlined
    assert _prepare(client, course_id).json()["status"] == "ready"
    _age_leases(lock_service.LEASE_TTL_SECONDS - 1)
    assert _prepare(client, course_id).json()["status"] == "busy"
    _age_leases(1)
    assert _prepare(client, course_id).json()["status"] == "ready"


def test_renewal_keeps_a_live_run_locked(outlined) -> None:
    client, course_id, _ = outlined
    lease = _prepare(client, course_id).json()["lease_id"]
    _age_leases(lock_service.LEASE_TTL_SECONDS - 1)
    assert _renew(client, course_id, lease).json() == {"renewed": True}
    _age_leases(lock_service.LEASE_TTL_SECONDS - 1)
    assert _prepare(client, course_id).json()["status"] == "busy"


def test_a_lost_lease_cannot_be_renewed_or_release_the_new_run(outlined) -> None:
    client, course_id, _ = outlined
    old = _prepare(client, course_id).json()["lease_id"]
    _age_leases(lock_service.LEASE_TTL_SECONDS)
    new = _prepare(client, course_id).json()["lease_id"]
    assert new != old

    assert _renew(client, course_id, old).json() == {"renewed": False}
    assert _finish(client, course_id, old).json()["released"] is False
    assert _prepare(client, course_id).json()["status"] == "busy"
    assert _finish(client, course_id, new).json()["released"] is True


def test_renew_takes_back_a_free_chapter_after_a_backend_restart(outlined) -> None:
    client, course_id, _ = outlined
    lease = _prepare(client, course_id).json()["lease_id"]
    lock_service._RUNNING.clear()  # a restarted backend forgets every lease
    assert _renew(client, course_id, lease).json() == {"renewed": True}
    assert _prepare(client, course_id).json()["status"] == "busy"
    assert _finish(client, course_id, lease).json()["released"] is True


def test_expired_lease_is_not_reported_as_running(outlined) -> None:
    _, course_id, _ = outlined
    lock_service.start_course_generation("u", course_id, "1")
    assert lock_service.get_course_generation_status("u", course_id) is not None
    _age_leases(lock_service.LEASE_TTL_SECONDS)
    assert lock_service.get_course_generation_status("u", course_id) is None


def test_markdown_prompt_uses_only_the_chunk_slice(outlined) -> None:
    client, course_id, leaves = outlined
    res = client.post(
        _section_url(course_id, leaves[0], "markdown/prompt"),
        headers=INTERNAL,
        json={"regeneration_focus": "多讲一些例题"},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert "多讲一些例题" in body["query"]
    assert "textbook_evidence_pack" in body["query"]
    assert "学习目标" in body["system_prompt"] + body["query"]
    # A split section (>8000 chars) used to make the evidence pack raise.
    assert "证据包超过" not in body["query"]


def test_markdown_validation_accepts_a_good_document_and_explains_bad_ones(
    outlined,
) -> None:
    client, course_id, leaves = outlined
    url = _section_url(course_id, leaves[0], "markdown/validate")
    bad = client.post(url, headers=INTERNAL, json={"raw_output": "只有一句话。"}).json()
    assert bad["ok"] is False and bad["issue"]
    good = client.post(url, headers=INTERNAL, json={"raw_output": GOOD_MARKDOWN}).json()
    assert good["ok"] is True, good
    value = good["value"]
    for heading in ("学习目标", "核心概念", "步骤讲解", "练习任务", "检查标准"):
        assert f"## {heading}" in value["markdown"]
    assert value["video_briefs"] and value["animation_briefs"]
    assert "<!-- video:id=" in value["markdown"]


def _with_steps(steps: str) -> str:
    head, _, rest = GOOD_MARKDOWN.partition("## 步骤讲解\n")
    tail = rest[rest.index("<!-- video") :]
    return f"{head}## 步骤讲解\n{steps}\n\n{tail}"


def test_steps_may_be_numbered_or_split_by_subheadings_but_not_plain_prose(
    outlined,
) -> None:
    client, course_id, leaves = outlined
    url = _section_url(course_id, leaves[0], "markdown/validate")

    def validate(steps: str) -> dict:
        body = {"raw_output": _with_steps(steps)}
        return client.post(url, headers=INTERNAL, json=body).json()

    subheadings = (
        "### 辨认来源\n看作者。\n\n### 比对记载\n找差异。\n\n### 得出判断\n写结论。"
    )
    accepted = validate(subheadings)
    assert accepted["ok"] is True, accepted
    assert subheadings in accepted["value"]["markdown"]
    assert validate("1. 看作者\n2. 找差异\n3. 写结论")["ok"] is True
    prose = validate("先看作者。\n\n再找差异。\n\n最后写结论。")
    assert prose["ok"] is False and "分步结构" in prose["issue"]


def test_linked_list_rule_is_only_sent_with_a_linked_list_plan(outlined) -> None:
    client, course_id, leaves = outlined
    document = client.post(
        _section_url(course_id, leaves[0], "markdown/validate"),
        headers=INTERNAL,
        json={"raw_output": GOOD_MARKDOWN},
    ).json()["value"]

    def prompt(simulation_type: str) -> str:
        brief = {**_ANIMATION_BRIEF, "simulation_type": simulation_type}
        value = {**document, "animation_briefs": [brief]}
        _save(client, course_id, leaves[0], "markdown", value).raise_for_status()
        body = client.post(
            _section_url(course_id, leaves[0], "animation/prompt"),
            headers=INTERNAL,
            json={"issue": "缺少连线", "previous_html": "<p></p>"},
        ).json()
        return body["system_prompt"] + body["query"]

    assert "链表" not in prompt("timeline")
    assert "链表必须画出 head" in prompt("data_structure_linked_list")


_VIDEO_BRIEF = {
    "video_id": "video_1",
    "title": "栈和队列讲解",
    "target_markdown_heading": "核心概念",
    "target_paragraph_summary": "解释后进先出与先进先出",
    "purpose": "看懂两种接口的区别",
    "search_terms": ["栈和队列的区别", "后进先出", "先进先出"],
}
_ANIMATION_BRIEF = {
    "animation_id": "anim_1",
    "title": "入栈与出栈",
    "concept": "栈只在顶部进出",
    "target_markdown_heading": "步骤讲解",
    "target_paragraph_summary": "依次压入 3、5 再弹出",
    "simulation_type": "data_structure_stack",
    "visual_model": {
        "entities": [
            {"id": "top", "kind": "pointer", "label": "栈顶"},
            {"id": "n3", "kind": "value", "label": "3"},
        ],
        "relations": [{"from": "top", "to": "n3", "kind": "points_to"}],
    },
    "timeline": [
        {"step": 1, "action": "push", "target": "n3", "caption": "压入 3"},
        {"step": 2, "action": "pop", "target": "n3", "caption": "弹出 3"},
    ],
    "layout": "竖直的栈",
    "interaction": "点击单步",
    "success_check": ["DOM 中包含 栈顶"],
}


def test_markdown_validation_keeps_the_models_own_video_and_animation_plan(
    outlined,
) -> None:
    client, course_id, leaves = outlined
    url = _section_url(course_id, leaves[0], "markdown/validate")
    body = {
        "raw_output": GOOD_MARKDOWN,
        "video_briefs": [_VIDEO_BRIEF],
        "animation_briefs": [_ANIMATION_BRIEF],
    }
    good = client.post(url, headers=INTERNAL, json=body).json()
    assert good["ok"] is True, good
    [animation] = good["value"]["animation_briefs"]
    assert animation["simulation_type"] == "data_structure_stack"
    assert "输入材料" not in str(animation)
    assert good["value"]["video_briefs"][0]["search_terms"][0] == "栈和队列的区别"


def test_markdown_validation_sends_an_incomplete_plan_back_instead_of_a_template(
    outlined,
) -> None:
    client, course_id, leaves = outlined
    url = _section_url(course_id, leaves[0], "markdown/validate")
    thin = {**_ANIMATION_BRIEF, "timeline": [], "visual_model": {"entities": []}}
    bad = client.post(
        url,
        headers=INTERNAL,
        json={
            "raw_output": GOOD_MARKDOWN,
            "video_briefs": [],
            "animation_briefs": [thin],
        },
    ).json()
    assert bad["ok"] is False
    assert "video_briefs" in bad["issue"]
    assert "timeline" in bad["issue"] and "visual_model.entities" in bad["issue"]


def _save(client, course_id, section_id, phase, value=None, failure=""):
    return client.put(
        _section_url(course_id, section_id, "resources"),
        headers=INTERNAL,
        json={"phase": phase, "value": value, "failure": failure},
    )


def test_section_resources_merge_per_section_and_compose(outlined, ctx) -> None:  # noqa: F811
    client, course_id, leaves = outlined
    first, second = leaves[0], leaves[1]
    docs = {}
    for sid in (first, second):
        docs[sid] = client.post(
            _section_url(course_id, sid, "markdown/validate"),
            headers=INTERNAL,
            json={"raw_output": GOOD_MARKDOWN},
        ).json()["value"]
    assert _save(client, course_id, first, "markdown", docs[first]).status_code == 200
    assert _save(client, course_id, second, "markdown", docs[second]).status_code == 200

    # video: nothing found -> graceful degradation, saved as "unavailable" (AC-4).
    found = client.post(
        _section_url(course_id, first, "video/compose"),
        headers=INTERNAL,
        json={"videos": [], "unavailable_reason": "搜索没有结果"},
    ).json()
    assert "搜索没有结果" in found["value"]["failure_reason"]
    assert found["status"] == "unavailable"
    assert _save(client, course_id, first, "video", found["value"]).status_code == 200

    prompt = client.post(
        _section_url(course_id, first, "animation/prompt"), headers=INTERNAL, json={}
    ).json()
    assert prompt["needed"] is True and prompt["query"]
    fallback = client.post(
        _section_url(course_id, first, "animation/validate"),
        headers=INTERNAL,
        json={"fallback": True},
    ).json()
    assert fallback["ok"] is True, fallback
    assert fallback["value"]["animations"][0]["html"]
    assert (
        _save(client, course_id, first, "animation", fallback["value"]).status_code
        == 200
    )

    composed = _save(client, course_id, first, "compose")
    assert composed.status_code == 200, composed.text

    # Only one of two sections is composed: a plain generate resumes (takes the lock).
    resumed = client.post(
        f"{BASE}/courses/{course_id}/chapters/1/generation-prepare",
        headers=INTERNAL,
        json={"mode": "generate"},
    ).json()
    assert resumed["status"] == "ready"
    _finish(client, course_id, resumed["lease_id"]).raise_for_status()
    _save(client, course_id, second, "video", found["value"]).raise_for_status()
    _save(client, course_id, second, "animation", fallback["value"]).raise_for_status()
    _save(client, course_id, second, "compose").raise_for_status()
    detail = client.post(
        f"{BASE}/courses/{course_id}/chapters/1/generation-prepare",
        headers=INTERNAL,
        json={"mode": "generate"},
    ).json()
    # The whole chapter is composed => regenerate needs a focus; no lock is taken.
    assert detail["status"] == "needs_focus"
    with Session(ctx[1]) as session:
        progress = read_leaf_course(session, DEMO_USER_UID, course_id).section_progress
    for sid in (first, second):
        assert set(progress[sid].model_dump().values()) == {"completed"}
    # A fresh regeneration has nothing to reuse, but the old text is still there.
    by_id = {
        s["section_id"]: s
        for s in _prepare(client, course_id, mode="regenerate").json()["sections"]
    }
    assert by_id[first]["checkpoints"] == {} == by_id[second]["checkpoints"]
    assert by_id[first]["has_composed"] and by_id[second]["has_composed"]


def test_failed_phase_records_a_retryable_error_and_keeps_other_phases(
    outlined,
) -> None:
    client, course_id, leaves = outlined
    sid = leaves[0]
    doc = client.post(
        _section_url(course_id, sid, "markdown/validate"),
        headers=INTERNAL,
        json={"raw_output": GOOD_MARKDOWN},
    ).json()["value"]
    _save(client, course_id, sid, "markdown", doc).raise_for_status()
    _save(
        client, course_id, sid, "animation", failure="HTML 动画未生成。"
    ).raise_for_status()
    sections = _prepare(client, course_id).json()["sections"]
    checkpoints = next(s for s in sections if s["section_id"] == sid)["checkpoints"]
    assert checkpoints == {"markdown": "completed", "animation": "failed"}
    # compose without a markdown/animation prerequisite is refused cleanly.
    refused = _save(client, course_id, leaves[1], "compose")
    assert refused.status_code == 422


def test_video_found_is_saved_as_available_and_composed(outlined, monkeypatch) -> None:
    """AC-4 (found path): a verified Bilibili hit becomes an `available` video block."""

    async def fake_verify(_url):
        return {"status": "ok", "title": "时间复杂度入门讲解", "text": "讲解"}

    monkeypatch.setattr(bilibili_mod, "_verify_bilibili_video_metadata", fake_verify)

    client, course_id, leaves = outlined
    sid = leaves[0]
    doc = client.post(
        _section_url(course_id, sid, "markdown/validate"),
        headers=INTERNAL,
        json={"raw_output": GOOD_MARKDOWN},
    ).json()["value"]
    _save(client, course_id, sid, "markdown", doc).raise_for_status()
    context = client.post(
        _section_url(course_id, sid, "video/context"), headers=INTERNAL
    ).json()
    brief_id = context["video_briefs"][0]["video_id"]
    bad = client.post(
        _section_url(course_id, sid, "video/compose"),
        headers=INTERNAL,
        json={"videos": [{"brief_id": brief_id, "url": "https://example.com/x"}]},
    ).json()
    assert bad["ok"] is False and "Bilibili" in bad["issue"]
    found = client.post(
        _section_url(course_id, sid, "video/compose"),
        headers=INTERNAL,
        json={
            "videos": [
                {
                    "brief_id": brief_id,
                    "url": "https://www.bilibili.com/video/BV1xx411c7mD",
                }
            ]
        },
    ).json()
    assert found["status"] == "available", found
    assert found["value"]["videos"][0]["url"].startswith("https://www.bilibili.com/")
    _save(client, course_id, sid, "video", found["value"]).raise_for_status()
    anim = client.post(
        _section_url(course_id, sid, "animation/validate"),
        headers=INTERNAL,
        json={"fallback": True},
    ).json()["value"]
    _save(client, course_id, sid, "animation", anim).raise_for_status()
    assert _save(client, course_id, sid, "compose").status_code == 200


def test_unpublished_source_textbook_blocks_generation(outlined, ctx) -> None:  # noqa: F811
    """The resource gate mirrors the outline gate: an unpublished source book
    refuses generation instead of writing content from it."""
    from sqlmodel import Session

    from app.models import Textbook

    client, course_id, _ = outlined
    _, engine, _ = ctx
    with Session(engine) as session:
        for index in range(1, 6):
            book = session.get(Textbook, f"textbook-{index}")
            book.student_availability_status = "archived"
            session.add(book)
        session.commit()
    refused = _prepare(client, course_id).json()
    assert refused["status"] == "refused"
    assert refused["message"] == "教材未发布。"
