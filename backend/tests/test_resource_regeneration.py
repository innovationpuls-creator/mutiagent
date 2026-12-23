"""重新生成中途停下或有小节失败：续跑只补没完成的，旧讲解在新一版拼好之前保持原样。"""

from __future__ import annotations

import copy

import pytest
from sqlmodel import Session

from app.database import DEMO_USER_UID
from app.models import UserCourseKnowledgeOutline
from app.services import course_generation_status_service as lock_service
from app.services import forest_ai_service, resource_service
from app.services.leaf_service import read_leaf_course
from tests.test_internal_outline_api import ctx  # noqa: F401
from tests.test_internal_resources_api import (  # noqa: F401
    BASE,
    GOOD_MARKDOWN,
    INTERNAL,
    _clean_locks,
    _finish,
    _save,
    _section_url,
    outlined,
)

FOCUS = "多讲一些例题"


class Chapter:
    """第一章：直接走内部接口，模拟网关逐阶段保存。"""

    def __init__(self, client, engine, course_id: str, leaves: list[str]) -> None:
        self.client, self.engine, self.course_id = client, engine, course_id
        self.sections = [leaf for leaf in leaves if leaf.startswith("1.")]

    def outline(self) -> dict:
        with Session(self.engine) as session:
            row = session.get(
                UserCourseKnowledgeOutline, (DEMO_USER_UID, self.course_id)
            )
            return copy.deepcopy(row.outline_data)

    def replace_outline(self, outline: dict) -> None:
        with Session(self.engine) as session:
            row = session.get(
                UserCourseKnowledgeOutline, (DEMO_USER_UID, self.course_id)
            )
            row.outline_data = outline
            session.add(row)
            session.commit()

    def prepare(
        self, mode: str = "generate", focus: str = "", confirm_resume: bool = False
    ) -> dict:
        """准备一次运行，随即放锁，后面的保存照常进行。"""
        body = self.client.post(
            f"{BASE}/courses/{self.course_id}/chapters/1/generation-prepare",
            headers=INTERNAL,
            json={
                "mode": mode,
                "regeneration_focus": focus,
                "confirm_resume": confirm_resume,
            },
        ).json()
        if body["status"] == "ready":
            _finish(self.client, self.course_id, body["lease_id"]).raise_for_status()
        return body

    def post(self, section_id: str, tail: str, body: dict) -> dict:
        res = self.client.post(
            _section_url(self.course_id, section_id, tail), headers=INTERNAL, json=body
        )
        res.raise_for_status()
        return res.json()

    def save(self, section_id: str, phase: str, value=None, failure: str = "") -> None:
        _save(
            self.client, self.course_id, section_id, phase, value, failure
        ).raise_for_status()

    def write_markdown(self, section_id: str, version: str) -> None:
        raw = GOOD_MARKDOWN.replace("教材强调", f"【{version}】教材强调")
        value = self.post(section_id, "markdown/validate", {"raw_output": raw})
        self.save(section_id, "markdown", value["value"])

    def write_media(self, section_id: str, version: str) -> None:
        self.save(
            section_id,
            "video",
            {
                "status": "available",
                "videos": [{"brief_id": "video_1", "title": version, "url": version}],
            },
        )
        self.save(
            section_id,
            "animation",
            {"animations": [{"brief_id": "anim_1", "html": f"<p>{version}</p>"}]},
        )

    def write_section(self, section_id: str, version: str) -> None:
        self.write_markdown(section_id, version)
        self.write_media(section_id, version)
        self.save(section_id, "compose")

    def checkpoints(self, prepared: dict) -> dict[str, dict]:
        return {s["section_id"]: s["checkpoints"] for s in prepared["sections"]}


@pytest.fixture
def chapter(outlined, ctx) -> Chapter:  # noqa: F811
    client, course_id, leaves = outlined
    built = Chapter(client, ctx[1], course_id, leaves)
    for section_id in built.sections:
        built.write_section(section_id, "旧版")
    assert len(built.sections) >= 2
    assert built.prepare()["status"] == "needs_focus"
    return built


def _shown(outline: dict, section_id: str) -> str:
    return str(outline["section_composed_markdowns"][section_id])


def test_paused_regeneration_resumes_with_its_focus_and_skips_finished(chapter) -> None:
    first, second = chapter.sections[:2]
    started = chapter.prepare("regenerate", FOCUS)
    assert set(map(len, chapter.checkpoints(started).values())) == {0}
    chapter.write_section(first, "新版")
    chapter.write_markdown(second, "新版")  # 学生此时点了暂停

    resumed = chapter.prepare()
    assert resumed["status"] == "ready"
    left = chapter.checkpoints(resumed)
    assert set(left[first].values()) == {"completed"} and len(left[first]) == 4
    # 新正文写好后，旧视频和旧动画都不能算数。
    assert left[second] == {"markdown": "completed"}
    prompt = chapter.post(second, "markdown/prompt", {})
    assert FOCUS in prompt["query"]

    for section_id in chapter.sections[1:]:
        if section_id != second:
            chapter.write_markdown(section_id, "新版")
        chapter.write_media(section_id, "新版")
        chapter.save(section_id, "compose")
    assert chapter.prepare()["status"] == "needs_focus"
    outline = chapter.outline()
    assert all("旧版" not in _shown(outline, sid) for sid in chapter.sections)
    assert not outline.get("section_regenerations")


def test_failed_section_is_retried_alone(chapter) -> None:
    *done, broken = chapter.sections
    chapter.prepare("regenerate", FOCUS)
    for section_id in done:
        chapter.write_section(section_id, "新版")
    chapter.save(broken, "markdown", failure="模型未提交文档")

    retried = chapter.prepare()
    assert retried["status"] == "ready"
    left = chapter.checkpoints(retried)
    assert left[broken] == {"markdown": "failed"}
    assert all(set(left[sid].values()) == {"completed"} for sid in done)
    assert "旧版" in _shown(chapter.outline(), broken)


def test_unpublished_text_is_not_what_quiz_tutor_and_reports_read(chapter) -> None:
    section_id = chapter.sections[0]
    chapter.prepare("regenerate", FOCUS)
    chapter.write_markdown(section_id, "新版")
    chapter.write_media(section_id, "新版")

    outline = chapter.outline()
    assert "旧版" in _shown(outline, section_id)
    assert "旧版" in outline["section_markdowns"][section_id]["markdown"]
    assert "旧版" in str(outline["section_video_links"][section_id])
    assert "旧版" in str(outline["section_html_animations"][section_id])
    assert "旧版" in forest_ai_service._markdown_of(outline, section_id)

    chapter.save(section_id, "compose")
    outline = chapter.outline()
    assert "旧版" not in _shown(outline, section_id)
    assert "新版" in forest_ai_service._markdown_of(outline, section_id)


def test_new_text_never_gets_the_old_media_when_video_was_skipped(chapter) -> None:
    section_id = chapter.sections[0]
    chapter.prepare("regenerate", FOCUS)
    chapter.write_markdown(section_id, "新版")
    # 视频源出错时网关跳过视频、不落检查点。
    chapter.save(
        section_id,
        "animation",
        {"animations": [{"brief_id": "anim_1", "html": "<p>新版</p>"}]},
    )
    chapter.save(section_id, "compose")
    outline = chapter.outline()
    assert "旧版" not in _shown(outline, section_id)
    assert section_id not in outline["section_video_links"]


def test_media_steps_work_from_the_new_text(chapter) -> None:
    section_id = chapter.sections[0]
    chapter.prepare("regenerate", FOCUS)
    chapter.write_markdown(section_id, "新版")
    prompt = chapter.post(section_id, "animation/prompt", {})
    assert "【新版】" in prompt["query"] and "【旧版】" not in prompt["query"]


def test_regenerate_again_drops_the_unfinished_version(chapter) -> None:
    section_id = chapter.sections[0]
    chapter.prepare("regenerate", FOCUS)
    chapter.write_markdown(section_id, "新版")
    again = chapter.prepare("regenerate", "少讲概念")
    assert chapter.checkpoints(again)[section_id] == {}
    query = chapter.post(section_id, "markdown/prompt", {})["query"]
    assert "少讲概念" in query and FOCUS not in query


@pytest.mark.parametrize("stopped", ["failed", "paused"])
def test_rows_left_half_regenerated_by_the_old_code_can_resume(
    chapter, stopped
) -> None:
    section_id = chapter.sections[0]
    outline = chapter.outline()
    outline["section_markdowns"][section_id]["markdown"] += "\n【没拼装的新正文】"
    checkpoints = outline["section_resource_checkpoints"][section_id]
    checkpoints["markdown"]["updated_at"] = "2999-01-01T00:00:00+00:00"
    if stopped == "failed":
        checkpoints["animation"]["status"] = "failed"
        outline["section_resource_errors"] = {
            section_id: {"section_id": section_id, "phase": "animation"}
        }
    chapter.replace_outline(outline)
    assert "没拼装" not in forest_ai_service._markdown_of(outline, section_id)

    resumed = chapter.prepare()
    assert resumed["status"] == "ready"
    left = chapter.checkpoints(resumed)
    # 旧代码没有记下哪些视频动画配的是哪一版正文，这一节整节重做，其余照常复用。
    assert left[section_id] == {}
    assert all(len(left[sid]) == 4 for sid in chapter.sections[1:])


def test_leaf_page_is_told_which_sections_are_unfinished(chapter) -> None:
    def unfinished() -> list[str]:
        with Session(chapter.engine) as session:
            leaf = read_leaf_course(session, DEMO_USER_UID, chapter.course_id)
            return leaf.regenerating_section_ids

    assert unfinished() == []
    chapter.prepare("regenerate", FOCUS)
    assert unfinished() == chapter.sections
    chapter.write_section(chapter.sections[0], "新版")
    assert unfinished() == chapter.sections[1:]


def test_a_failed_start_releases_the_chapter(chapter, monkeypatch) -> None:
    def boom(*_args, **_kwargs):
        raise RuntimeError("write failed")

    monkeypatch.setattr(resource_service, "upsert_user_course_knowledge_outline", boom)
    with Session(chapter.engine) as session, pytest.raises(RuntimeError):
        resource_service.prepare_generation(
            session, DEMO_USER_UID, chapter.course_id, "1", "regenerate", FOCUS
        )
    assert not lock_service._RUNNING


def test_chat_is_asked_before_an_unfinished_regeneration_resumes(chapter) -> None:
    section_id = chapter.sections[0]
    chapter.prepare("regenerate", FOCUS)
    chapter.write_markdown(section_id, "新版")

    asked = chapter.prepare(confirm_resume=True)
    assert asked == {
        "status": "needs_focus",
        "chapter_section_id": "1",
        "unfinished_focus": FOCUS,
    }
    assert not lock_service._RUNNING
    # 只是问一句：已经写好的部分和侧重点都还在。
    resumed = chapter.prepare()
    assert chapter.checkpoints(resumed)[section_id] == {"markdown": "completed"}
    assert FOCUS in chapter.post(section_id, "markdown/prompt", {})["query"]


def test_a_running_regeneration_is_busy_not_unfinished(chapter) -> None:
    chapter.prepare("regenerate", FOCUS)
    lease = lock_service.start_course_generation(DEMO_USER_UID, chapter.course_id, "1")
    assert chapter.prepare(confirm_resume=True)["status"] == "busy"
    lock_service.finish_course_generation(
        DEMO_USER_UID, chapter.course_id, "1", lease.lease_id
    )


def test_confirm_resume_does_not_change_other_chapters(chapter) -> None:
    asked = chapter.prepare(confirm_resume=True)
    assert asked == {"status": "needs_focus", "chapter_section_id": "1"}
