from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from app import schemas as app_schemas
from app.api import knowledge_base as knowledge_base_api
from app.core.config import DEFAULT_INTERNAL_API_TOKEN
from app.database import get_engine
from app.main import create_app
from app.models import (
    KnowledgeBaseIngestionJob,
    KnowledgeGap,
    KnowledgeGapFollow,
    KnowledgeGapNotice,
    Textbook,
    TextbookSectionContent,
    UserCourseKnowledgeOutline,
    UserYearLearningPath,
)
from app.services.knowledge_base_service import run_claimed_textbook_source_ingestion
from app.workers.knowledge_base_worker import claim_next_ingestion_job
from tests.fixtures.knowledge_base import (
    admitted_source_payload,
    blocked_source_payload,
    extension_resource,
    extension_resource_payload,
    gap_resolved_notice,
    structured_textbook_payload,
    uncovered_topic_gap,
)
from tests.postgres import postgresql_test_url


def make_client(tmp_path: Path, monkeypatch) -> TestClient:
    monkeypatch.setenv("ADMIN_USERNAME", "管理员")
    monkeypatch.setenv("ADMIN_IDENTIFIER", "admin-kb@example.com")
    monkeypatch.setenv("ADMIN_PASSWORD", "admin-password-123")
    database_url = postgresql_test_url(tmp_path, "knowledge-base-api")
    return TestClient(create_app(database_url=database_url))


def login_token(client: TestClient, account: str, password: str) -> str:
    response = client.post(
        "/api/auth/login",
        json={"account": account, "password": password},
    )
    assert response.status_code == 200
    return response.json()["access_token"]


def register_student(client: TestClient, identifier: str, username: str) -> dict:
    response = client.post(
        "/api/auth/register",
        json={
            "username": username,
            "identifier": identifier,
            "password": "student-password-123",
            "confirm_password": "student-password-123",
            "school": "南山大学",
            "major": "软件工程",
            "class_name": "一班",
        },
    )
    assert response.status_code == 201
    return response.json()


def admin_headers(client: TestClient) -> dict[str, str]:
    token = login_token(client, "admin-kb@example.com", "admin-password-123")
    return {"Authorization": f"Bearer {token}"}


def run_next_ingestion_job() -> KnowledgeBaseIngestionJob:
    with Session(get_engine()) as session:
        job = claim_next_ingestion_job(
            session,
            "test-worker",
            datetime.now(timezone.utc),
        )
        assert job is not None
        return run_claimed_textbook_source_ingestion(session, job)


def uploaded_docx_bytes(tmp_path: Path) -> bytes:
    def paragraph(text: str, style: str | None = None) -> str:
        style_xml = ""
        if style is not None:
            style_xml = f'<w:pPr><w:pStyle w:val="{style}"/></w:pPr>'
        return f"<w:p>{style_xml}<w:r><w:t>{text}</w:t></w:r></w:p>"

    document_body = "".join(
        [
            paragraph("第 1 章 栈与队列", "Heading1"),
            paragraph("1.1 栈的抽象数据类型", "Heading2"),
            paragraph("栈是一种后进先出的线性表，本段来自上传 DOCX 文件。"),
            paragraph("1.2 队列的基本操作", "Heading2"),
            paragraph("队列是一种先进先出的线性表，本段来自上传 DOCX 文件。"),
        ]
    )
    docx_path = tmp_path / "uploaded-textbook.docx"
    files = {
        "[Content_Types].xml": (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/'
            'content-types"><Default Extension="rels" ContentType="'
            'application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            '<Override PartName="/word/document.xml" ContentType="'
            "application/vnd.openxmlformats-officedocument."
            'wordprocessingml.document.main+xml"/>'
            '<Override PartName="/word/styles.xml" ContentType="'
            "application/vnd.openxmlformats-officedocument."
            'wordprocessingml.styles+xml"/></Types>'
        ),
        "_rels/.rels": (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/'
            '2006/relationships"><Relationship Id="rId1" Type="'
            "http://schemas.openxmlformats.org/officeDocument/2006/"
            'relationships/officeDocument" Target="word/document.xml"/>'
            "</Relationships>"
        ),
        "word/styles.xml": (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<w:styles xmlns:w="http://schemas.openxmlformats.org/'
            'wordprocessingml/2006/main">'
            '<w:style w:type="paragraph" w:styleId="Heading1">'
            '<w:name w:val="heading 1"/></w:style>'
            '<w:style w:type="paragraph" w:styleId="Heading2">'
            '<w:name w:val="heading 2"/></w:style></w:styles>'
        ),
        "word/document.xml": (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<w:document xmlns:w="http://schemas.openxmlformats.org/'
            f'wordprocessingml/2006/main"><w:body>{document_body}'
            "<w:sectPr/></w:body></w:document>"
        ),
    }
    with ZipFile(docx_path, "w", ZIP_DEFLATED) as archive:
        for name, content in files.items():
            archive.writestr(name, content)
    return docx_path.read_bytes()


def auth_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def create_gap(gap_id: str = "gap-api", normalized_topic: str = "概率论") -> None:
    with Session(get_engine()) as session:
        session.add(
            uncovered_topic_gap(gap_id=gap_id, normalized_topic=normalized_topic)
        )
        session.commit()


def create_notice(notice_id: str, gap_id: str, user_uid: str) -> None:
    with Session(get_engine()) as session:
        session.add(
            gap_resolved_notice(
                notice_id=notice_id,
                gap_id=gap_id,
                user_uid=user_uid,
            )
        )
        session.commit()


def test_student_cannot_access_admin_knowledge_base_routes(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    student = register_student(client, "student-kb-admin@example.com", "学生用户")

    response = client.get(
        "/api/admin/knowledge-base/sources",
        headers=auth_headers(student["access_token"]),
    )

    assert response.status_code == 403
    assert response.json()["detail"] == "需要管理员权限"


def test_admin_cannot_use_student_knowledge_base_routes(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    headers = admin_headers(client)
    create_gap()

    response = client.post(
        "/api/knowledge-base/gaps/gap-api/follow",
        headers=headers,
    )

    assert response.status_code == 403
    assert response.json()["detail"] == "需要学生身份"


def test_admin_can_create_and_list_sources(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    headers = admin_headers(client)

    create_response = client.post(
        "/api/admin/knowledge-base/sources",
        headers=headers,
        json=admitted_source_payload(),
    )
    assert create_response.status_code == 201
    assert create_response.json()["source_id"] == "source-admitted-api"

    list_response = client.get("/api/admin/knowledge-base/sources", headers=headers)

    assert list_response.status_code == 200
    assert [source["source_id"] for source in list_response.json()] == [
        "source-admitted-api"
    ]


def test_admin_can_upload_publish_and_receive_service_detail_on_publish_failure(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    headers = admin_headers(client)
    client.post(
        "/api/admin/knowledge-base/sources",
        headers=headers,
        json=admitted_source_payload(),
    )
    client.post(
        "/api/admin/knowledge-base/sources",
        headers=headers,
        json=blocked_source_payload(),
    )

    upload_response = client.post(
        "/api/admin/knowledge-base/textbooks",
        headers=headers,
        json=structured_textbook_payload(),
    )
    assert upload_response.status_code == 201
    assert upload_response.json()["student_availability_status"] == "draft"

    list_response = client.get("/api/admin/knowledge-base/textbooks", headers=headers)
    assert list_response.status_code == 200
    assert [textbook["textbook_id"] for textbook in list_response.json()] == [
        "textbook-linear-api"
    ]

    publish_response = client.post(
        "/api/admin/knowledge-base/textbooks/textbook-linear-api/publish",
        headers=headers,
    )
    assert publish_response.status_code == 200
    assert publish_response.json()["student_availability_status"] == "published"

    failed_upload_response = client.post(
        "/api/admin/knowledge-base/textbooks",
        headers=headers,
        json=structured_textbook_payload(
            textbook_id="textbook-blocked-api",
            source_id="source-blocked-api",
            title="未准入教材",
        ),
    )
    assert failed_upload_response.status_code == 201

    failed_publish_response = client.post(
        "/api/admin/knowledge-base/textbooks/textbook-blocked-api/publish",
        headers=headers,
    )
    assert failed_publish_response.status_code == 400
    assert failed_publish_response.json()["detail"] == "教材来源未通过准入校验。"


def test_publish_rejects_missing_archived_and_incomplete_textbooks(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    headers = admin_headers(client)
    client.post(
        "/api/admin/knowledge-base/sources",
        headers=headers,
        json=admitted_source_payload(),
    )

    missing_response = client.post(
        "/api/admin/knowledge-base/textbooks/missing-textbook/publish",
        headers=headers,
    )
    assert missing_response.status_code == 404
    assert missing_response.json()["detail"] == "教材不存在。"

    incomplete_payload = structured_textbook_payload(
        textbook_id="textbook-incomplete-api",
        title="正文不完整教材",
    )
    incomplete_payload["sections"].append(
        {
            "section_content_id": "section-textbook-incomplete-api-empty",
            "section_id": "1.2",
            "parent_section_id": None,
            "order_index": 2,
            "title": "空正文",
            "original_title": "Empty Content",
            "content_zh": "   ",
            "content_char_count": 0,
        }
    )
    incomplete_payload["textbook"]["outline"]["sections"].append(
        {"section_id": "1.2", "title": "空正文"}
    )
    client.post(
        "/api/admin/knowledge-base/textbooks",
        headers=headers,
        json=incomplete_payload,
    )
    incomplete_response = client.post(
        "/api/admin/knowledge-base/textbooks/textbook-incomplete-api/publish",
        headers=headers,
    )
    assert incomplete_response.status_code == 400
    assert incomplete_response.json()["detail"] == "教材缺少完整中文正文。"

    client.post(
        "/api/admin/knowledge-base/textbooks",
        headers=headers,
        json=structured_textbook_payload(textbook_id="textbook-archived-api"),
    )
    client.post(
        "/api/admin/knowledge-base/textbooks/textbook-archived-api/publish",
        headers=headers,
    )
    delete_response = client.delete(
        "/api/admin/knowledge-base/textbooks/textbook-archived-api",
        headers=headers,
    )
    assert delete_response.status_code == 204
    archived_response = client.post(
        "/api/admin/knowledge-base/textbooks/textbook-archived-api/publish",
        headers=headers,
    )
    assert archived_response.status_code == 400
    assert archived_response.json()["detail"] == "已归档教材不能发布。"


@pytest.mark.parametrize("job_status", ["queued", "running"])
def test_publish_returns_409_when_active_ingestion_job_exists(
    tmp_path: Path, monkeypatch, job_status: str
) -> None:
    client = make_client(tmp_path, monkeypatch)
    headers = admin_headers(client)
    client.post(
        "/api/admin/knowledge-base/sources",
        headers=headers,
        json=admitted_source_payload(),
    )
    client.post(
        "/api/admin/knowledge-base/textbooks",
        headers=headers,
        json=structured_textbook_payload(
            textbook_id="textbook-publish-conflict",
            outline_review_status="unreviewed",
        ),
    )
    job_response = client.post(
        "/api/admin/knowledge-base/textbooks/textbook-publish-conflict/agent-organize",
        headers=headers,
    )
    assert job_response.status_code == 201
    job_id = job_response.json()["job_id"]
    if job_status == "running":
        with Session(get_engine()) as session:
            job = session.get(KnowledgeBaseIngestionJob, job_id)
            assert job is not None
            job.status = "running"
            session.add(job)
            session.commit()

    publish_response = client.post(
        "/api/admin/knowledge-base/textbooks/textbook-publish-conflict/publish",
        headers=headers,
    )

    assert publish_response.status_code == 409
    assert "整理任务" in publish_response.json()["detail"]
    with Session(get_engine()) as session:
        stored = session.get(Textbook, "textbook-publish-conflict")
        assert stored is not None
        assert stored.student_availability_status == "draft"
        assert stored.outline_review_status == "unreviewed"


def test_agent_organize_rejects_approved_outline_draft_textbook(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    headers = admin_headers(client)
    client.post(
        "/api/admin/knowledge-base/sources",
        headers=headers,
        json=admitted_source_payload(),
    )
    client.post(
        "/api/admin/knowledge-base/textbooks",
        headers=headers,
        json=structured_textbook_payload(
            textbook_id="textbook-approved-organize",
            outline_review_status="approved",
        ),
    )

    organize_response = client.post(
        "/api/admin/knowledge-base/textbooks/textbook-approved-organize/agent-organize",
        headers=headers,
    )
    run_response = client.post(
        "/api/admin/knowledge-base/textbooks/textbook-approved-organize/agent-organize/run",
        headers=headers,
    )

    assert organize_response.status_code == 400
    assert "大纲已确认" in organize_response.json()["detail"]
    assert run_response.status_code == 400
    assert "大纲已确认" in run_response.json()["detail"]


def test_agent_organize_returns_queued_job_and_job_query_reads_it(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    headers = admin_headers(client)
    client.post(
        "/api/admin/knowledge-base/sources",
        headers=headers,
        json=admitted_source_payload(),
    )
    client.post(
        "/api/admin/knowledge-base/textbooks",
        headers=headers,
        json=structured_textbook_payload(
            textbook_id="textbook-organize-api",
            outline_review_status="unreviewed",
        ),
    )

    organize_response = client.post(
        "/api/admin/knowledge-base/textbooks/textbook-organize-api/agent-organize",
        headers=headers,
    )

    assert organize_response.status_code == 201
    job = organize_response.json()
    assert job["textbook_id"] == "textbook-organize-api"
    assert job["job_type"] == "agent_organize"
    assert job["status"] == "queued"

    read_response = client.get(
        f"/api/admin/knowledge-base/ingestion-jobs/{job['job_id']}",
        headers=headers,
    )

    assert read_response.status_code == 200
    assert read_response.json() == job


def test_run_ingestion_job_only_queues_and_does_not_parse(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    headers = admin_headers(client)
    client.post(
        "/api/admin/knowledge-base/sources",
        headers=headers,
        json=admitted_source_payload(),
    )
    client.post(
        "/api/admin/knowledge-base/textbooks",
        headers=headers,
        json=structured_textbook_payload(
            textbook_id="textbook-queue-only-api",
            outline_review_status="unreviewed",
        ),
    )
    job_response = client.post(
        "/api/admin/knowledge-base/textbooks/textbook-queue-only-api/agent-organize",
        headers=headers,
    )

    def fail_if_parsed(*_args, **_kwargs):
        raise AssertionError("API request parsed textbook synchronously")

    monkeypatch.setattr(
        "app.services.knowledge_base_service.parse_textbook_source_to_sections",
        fail_if_parsed,
    )

    run_response = client.post(
        f"/api/admin/knowledge-base/ingestion-jobs/{job_response.json()['job_id']}/run",
        headers=headers,
    )

    assert run_response.status_code == 202
    assert run_response.json()["status"] == "queued"

    textbook_run_response = client.post(
        "/api/admin/knowledge-base/textbooks/textbook-queue-only-api/agent-organize/run",
        headers=headers,
    )
    assert textbook_run_response.status_code == 202
    assert textbook_run_response.json()["status"] == "queued"
    assert textbook_run_response.json()["job_id"] == job_response.json()["job_id"]


@pytest.mark.parametrize("job_status", ["running", "completed", "failed"])
def test_run_ingestion_job_rejects_non_queued_status(
    tmp_path: Path, monkeypatch, job_status: str
) -> None:
    client = make_client(tmp_path, monkeypatch)
    headers = admin_headers(client)
    client.post(
        "/api/admin/knowledge-base/sources",
        headers=headers,
        json=admitted_source_payload(),
    )
    client.post(
        "/api/admin/knowledge-base/textbooks",
        headers=headers,
        json=structured_textbook_payload(
            textbook_id="textbook-job-status-api",
            outline_review_status="unreviewed",
        ),
    )
    job_response = client.post(
        "/api/admin/knowledge-base/textbooks/textbook-job-status-api/agent-organize",
        headers=headers,
    )
    job_id = job_response.json()["job_id"]
    with Session(get_engine()) as session:
        job = session.get(KnowledgeBaseIngestionJob, job_id)
        assert job is not None
        job.status = job_status
        session.add(job)
        session.commit()

    run_response = client.post(
        f"/api/admin/knowledge-base/ingestion-jobs/{job_id}/run",
        headers=headers,
    )

    assert run_response.status_code == 400
    assert run_response.json()["detail"] == "只有 queued 整理任务可以开始。"


def test_run_textbook_organize_rejects_running_job(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    headers = admin_headers(client)
    client.post(
        "/api/admin/knowledge-base/sources",
        headers=headers,
        json=admitted_source_payload(),
    )
    client.post(
        "/api/admin/knowledge-base/textbooks",
        headers=headers,
        json=structured_textbook_payload(
            textbook_id="textbook-running-api",
            outline_review_status="unreviewed",
        ),
    )

    job_response = client.post(
        "/api/admin/knowledge-base/textbooks/textbook-running-api/agent-organize",
        headers=headers,
    )
    with Session(get_engine()) as session:
        job = session.get(KnowledgeBaseIngestionJob, job_response.json()["job_id"])
        assert job is not None
        job.status = "running"
        session.add(job)
        session.commit()

    run_response = client.post(
        "/api/admin/knowledge-base/textbooks/textbook-running-api/agent-organize/run",
        headers=headers,
    )

    assert run_response.status_code == 400
    assert run_response.json()["detail"] == "教材整理任务正在运行。"


def test_find_materials_returns_only_admitted_sources_and_updates_gap(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    headers = admin_headers(client)
    client.post(
        "/api/admin/knowledge-base/sources",
        headers=headers,
        json=admitted_source_payload(),
    )
    client.post(
        "/api/admin/knowledge-base/sources",
        headers=headers,
        json=blocked_source_payload(),
    )
    create_gap()

    gaps_response = client.get("/api/admin/knowledge-base/gaps", headers=headers)
    assert gaps_response.status_code == 200
    assert gaps_response.json()[0]["gap_id"] == "gap-api"
    assert [source["source_id"] for source in gaps_response.json()[0]["sources"]] == [
        "source-admitted-api"
    ]
    assert gaps_response.json()[0]["actions"] == ["find-materials", "upload"]

    response = client.post(
        "/api/admin/knowledge-base/gaps/gap-api/find-materials",
        headers=headers,
    )

    assert response.status_code == 200
    body = response.json()
    assert body["gap"]["status"] == "material_searching"
    assert [source["source_id"] for source in body["sources"]] == [
        "source-admitted-api"
    ]
    with Session(get_engine()) as session:
        gap = session.get(KnowledgeGap, "gap-api")
        assert gap is not None
        assert gap.status == "material_searching"


def test_internal_overview_and_source_verification_feed_the_agent(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    internal = {"X-Internal-Token": DEFAULT_INTERNAL_API_TOKEN}
    create_gap(normalized_topic="数据结构")

    overview = client.get("/internal/knowledge-base/overview", headers=internal)
    assert overview.status_code == 200
    body = overview.json()
    assert body["gap_count"] == 1
    assert body["gaps"][0]["topic"] == "数据结构"
    assert body["textbooks"] == []

    candidate = {
        "title": "Open Data Structures",
        "source_url": "https://opendatastructures.org/ods-python.pdf",
        "source_type": "pdf",
        "language": "en",
    }
    accepted = app_schemas.KnowledgeBaseSourceResult(
        source_result_id="source-result-ods-python",
        title="Open Data Structures",
        language="en",
        source_url=candidate["source_url"],
        source_type="pdf",
        parseability_score=90,
    )
    monkeypatch.setattr(
        "app.services.knowledge_base_service.evaluate_textbook_source_candidate",
        lambda raw: (accepted, "") if raw == candidate else (None, "无法访问。"),
    )

    ok = client.post(
        "/internal/knowledge-base/verify-source",
        headers=internal,
        json={"candidate": candidate},
    )
    assert ok.status_code == 200
    assert ok.json()["accepted"] is True
    assert ok.json()["source_result"]["already_imported"] is False

    rejected = client.post(
        "/internal/knowledge-base/verify-source",
        headers=internal,
        json={"candidate": {"title": "bad"}},
    )
    assert rejected.json() == {
        "accepted": False,
        "reason": "无法访问。",
        "source_result": None,
    }


def test_removed_agent_routes_are_served_by_the_gateway_only(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    headers = admin_headers(client)

    for path in ("/agent", "/agent/stream"):
        response = client.post(
            f"/api/admin/knowledge-base{path}", headers=headers, json={"message": "x"}
        )
        assert response.status_code in {404, 405}


def test_confirm_source_result_creates_draft_textbook_and_queued_job(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    headers = admin_headers(client)
    client.post(
        "/api/admin/knowledge-base/sources",
        headers=headers,
        json=admitted_source_payload(source_id="source-open-textbook"),
    )
    monkeypatch.setattr(
        "app.services.knowledge_base_service.parse_textbook_source_to_sections",
        lambda source_url, language, **kwargs: (
            {
                "chapters": [
                    {
                        "chapter_number": 1,
                        "title": "Chapter 1",
                        "sections": [{"section_id": "sec_1_1", "title": "Arrays"}],
                    }
                ]
            },
            {"sec_1_1": "Arrays original content."},
        ),
    )

    payload = {
        "source_result": {
            "source_result_id": "source-result-ods-python",
            "title": "Open Data Structures",
            "original_title": "Open Data Structures",
            "language": "en",
            "source_url": "https://opendatastructures.org/ods-python.pdf",
            "source_type": "pdf",
            "provider_name": "Open Data Structures",
            "description": "Open textbook covering core data structures.",
            "tags": ["数据结构", "算法"],
            "parseability_score": 95,
            "parseability_reason": "PDF 稳定可访问。",
            "topic_summary": "覆盖数据结构核心课程。",
            "is_recommended": True,
        }
    }

    response = client.post(
        "/api/admin/knowledge-base/source-results/confirm",
        headers=headers,
        json=payload,
    )

    assert response.status_code == 201
    body = response.json()
    assert body["textbook"]["title"] == "Open Data Structures"
    assert body["textbook"]["source_id"] == "source-open-textbook"
    assert (
        body["textbook"]["download_url"]
        == "https://opendatastructures.org/ods-python.pdf"
    )
    assert body["textbook"]["ingestion_status"] == "not_started"
    assert body["textbook"]["outline_review_status"] == "unreviewed"
    assert body["textbook"]["student_availability_status"] == "draft"
    assert body["job"]["status"] == "queued"
    assert body["job"]["job_type"] == "agent_organize"


def test_confirm_source_result_rejects_unparseable_source(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    headers = admin_headers(client)
    client.post(
        "/api/admin/knowledge-base/sources",
        headers=headers,
        json=admitted_source_payload(source_id="source-open-textbook"),
    )
    monkeypatch.setattr(
        "app.services.knowledge_base_service.parse_textbook_source_to_sections",
        lambda source_url, language, **kwargs: (
            {
                "chapters": [
                    {
                        "chapter_number": 1,
                        "title": "Chapter 1",
                        "sections": [{"section_id": "sec_1_1", "title": "Arrays"}],
                    }
                ]
            },
            {},
        ),
    )

    response = client.post(
        "/api/admin/knowledge-base/source-results/confirm",
        headers=headers,
        json={
            "source_result": {
                "source_result_id": "source-result-ods-python",
                "title": "Open Data Structures",
                "original_title": "Open Data Structures",
                "language": "en",
                "source_url": "https://opendatastructures.org/ods-python.pdf",
                "source_type": "pdf",
                "provider_name": "Open Data Structures",
                "description": "Open textbook covering core data structures.",
                "tags": ["数据结构", "算法"],
                "parseability_score": 95,
                "parseability_reason": "PDF 稳定可访问。",
                "topic_summary": "覆盖数据结构核心课程。",
                "is_recommended": True,
            }
        },
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "教材来源无法切分出完整小节正文。"


def test_run_confirmed_source_job_fills_outline_and_section_content(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    headers = admin_headers(client)
    client.post(
        "/api/admin/knowledge-base/sources",
        headers=headers,
        json=admitted_source_payload(source_id="source-open-textbook"),
    )

    def fake_parse_source(
        source_url: str, language: str, **kwargs: object
    ) -> tuple[dict, dict[str, str]]:
        assert source_url == "https://opendatastructures.org/ods-python.pdf"
        assert language == "en"
        return (
            {
                "chapters": [
                    {
                        "chapter_number": 1,
                        "title": "Chapter 1",
                        "sections": [{"section_id": "sec_1_1", "title": "Arrays"}],
                    }
                ]
            },
            {"sec_1_1": "Arrays original content."},
        )

    monkeypatch.setattr(
        "app.services.knowledge_base_service.parse_textbook_source_to_sections",
        fake_parse_source,
    )
    confirm_response = client.post(
        "/api/admin/knowledge-base/source-results/confirm",
        headers=headers,
        json={
            "source_result": {
                "source_result_id": "source-result-ods-python",
                "title": "Open Data Structures",
                "original_title": "Open Data Structures",
                "language": "en",
                "source_url": "https://opendatastructures.org/ods-python.pdf",
                "source_type": "pdf",
                "provider_name": "Open Data Structures",
                "description": "Open textbook covering core data structures.",
                "tags": ["数据结构", "算法"],
                "parseability_score": 95,
                "parseability_reason": "PDF 稳定可访问。",
                "topic_summary": "覆盖数据结构核心课程。",
                "is_recommended": True,
            }
        },
    )
    assert confirm_response.status_code == 201
    body = confirm_response.json()

    run_response = client.post(
        f"/api/admin/knowledge-base/ingestion-jobs/{body['job']['job_id']}/run",
        headers=headers,
    )

    assert run_response.status_code == 202
    assert run_response.json()["status"] == "queued"
    completed = run_next_ingestion_job()
    read_response = client.get(
        f"/api/admin/knowledge-base/ingestion-jobs/{body['job']['job_id']}",
        headers=headers,
    )
    assert completed.status == "completed"
    assert read_response.status_code == 200
    assert read_response.json()["status"] == "completed"
    textbook_id = body["textbook"]["textbook_id"]
    with Session(get_engine()) as session:
        textbook = session.get(Textbook, textbook_id)
        sections = session.exec(
            select(TextbookSectionContent).where(
                TextbookSectionContent.textbook_id == textbook_id
            )
        ).all()

    assert textbook is not None
    assert textbook.ingestion_status == "ready_for_outline_review"
    assert textbook.outline["chapters"][0]["sections"][0]["section_id"] == "sec_1_1"
    assert len(sections) == 1
    assert sections[0].content_original == "Arrays original content."
    assert sections[0].content_zh == "Arrays original content."

    sections_response = client.get(
        f"/api/admin/knowledge-base/textbooks/{textbook_id}/sections",
        headers=headers,
    )
    assert sections_response.status_code == 200
    assert sections_response.json() == [
        {
            "section_content_id": sections[0].section_content_id,
            "textbook_id": textbook_id,
            "section_id": "sec_1_1",
            "parent_section_id": None,
            "order_index": 1,
            "title": "Arrays",
            "original_title": "Arrays",
            "content_original": "Arrays original content.",
            "content_zh": "Arrays original content.",
            "content_char_count": len("Arrays original content."),
        }
    ]


def test_upload_textbook_file_creates_job_and_extracts_uploaded_docx_content(
    tmp_path: Path, monkeypatch
) -> None:
    upload_dir = tmp_path / "uploads"
    monkeypatch.setenv("KNOWLEDGE_BASE_UPLOAD_DIR", str(upload_dir))
    client = make_client(tmp_path, monkeypatch)
    headers = admin_headers(client)
    client.post(
        "/api/admin/knowledge-base/sources",
        headers=headers,
        json=admitted_source_payload(source_id="source-upload"),
    )

    response = client.post(
        "/api/admin/knowledge-base/uploads",
        headers=headers,
        data={
            "title": "数据结构上传教材",
            "language": "zh",
            "description": "管理员上传的 DOCX 教材。",
            "tags": "数据结构,算法",
        },
        files={
            "file": (
                "data-structures.docx",
                uploaded_docx_bytes(tmp_path),
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
    )

    assert response.status_code == 201
    body = response.json()
    textbook_id = body["textbook"]["textbook_id"]
    assert body["textbook"]["title"] == "数据结构上传教材"
    assert body["textbook"]["source_id"] == "source-upload"
    assert body["textbook"]["student_availability_status"] == "draft"
    assert body["textbook"]["download_url"].startswith(str(upload_dir))
    assert body["job"]["status"] == "queued"

    run_response = client.post(
        f"/api/admin/knowledge-base/ingestion-jobs/{body['job']['job_id']}/run",
        headers=headers,
    )
    assert run_response.status_code == 202
    assert run_response.json()["status"] == "queued"
    completed = run_next_ingestion_job()
    read_response = client.get(
        f"/api/admin/knowledge-base/ingestion-jobs/{body['job']['job_id']}",
        headers=headers,
    )
    assert completed.status == "completed"
    assert read_response.status_code == 200
    assert read_response.json()["status"] == "completed"

    sections_response = client.get(
        f"/api/admin/knowledge-base/textbooks/{textbook_id}/sections",
        headers=headers,
    )
    assert sections_response.status_code == 200
    sections = sections_response.json()
    assert sections[0]["title"] == "1.1 栈的抽象数据类型"
    assert (
        "栈是一种后进先出的线性表，本段来自上传 DOCX 文件。"
        in sections[0]["content_zh"]
    )


def test_textbook_upload_limit_is_exactly_100_mib() -> None:
    assert knowledge_base_api.MAX_TEXTBOOK_UPLOAD_BYTES == 100 * 1024 * 1024


def test_upload_textbook_file_allows_exact_limit_to_reach_file_validation(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    headers = admin_headers(client)
    monkeypatch.setattr(knowledge_base_api, "MAX_TEXTBOOK_UPLOAD_BYTES", 4)
    received_file_bytes: list[bytes] = []

    def reject_during_file_validation(*_: object, **kwargs: object) -> None:
        file_bytes = kwargs["file_bytes"]
        assert isinstance(file_bytes, bytes)
        received_file_bytes.append(file_bytes)
        raise ValueError("file validation reached")

    monkeypatch.setattr(
        knowledge_base_api,
        "create_uploaded_textbook",
        reject_during_file_validation,
    )

    response = client.post(
        "/api/admin/knowledge-base/uploads",
        headers=headers,
        data={"title": "边界教材"},
        files={"file": ("boundary.pdf", b"1234", "application/pdf")},
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "file validation reached"
    assert received_file_bytes == [b"1234"]


def test_upload_textbook_file_rejects_byte_over_limit_before_create(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    headers = admin_headers(client)
    monkeypatch.setattr(knowledge_base_api, "MAX_TEXTBOOK_UPLOAD_BYTES", 4)
    create_calls: list[object] = []
    read_calls: list[object] = []

    async def record_read_call(file: object) -> bytes:
        read_calls.append(file)
        raise AssertionError("oversized UploadFile must not be read")

    def record_create_call(*args: object, **kwargs: object) -> None:
        create_calls.append((args, kwargs))
        raise AssertionError("create_uploaded_textbook must not be called")

    monkeypatch.setattr(
        knowledge_base_api,
        "_read_textbook_upload",
        record_read_call,
    )
    monkeypatch.setattr(
        knowledge_base_api,
        "create_uploaded_textbook",
        record_create_call,
    )

    response = client.post(
        "/api/admin/knowledge-base/uploads",
        headers=headers,
        data={"title": "超限教材"},
        files={"file": ("too-large.pdf", b"12345", "application/pdf")},
    )

    assert response.status_code == 413
    assert response.json()["detail"] == "教材文件不能超过 100 MB。"
    assert read_calls == []
    assert create_calls == []


def test_upload_updates_gap_material_found_without_publishing_textbook(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    headers = admin_headers(client)
    client.post(
        "/api/admin/knowledge-base/sources",
        headers=headers,
        json=admitted_source_payload(),
    )
    create_gap(normalized_topic="矩阵")

    response = client.post(
        "/api/admin/knowledge-base/gaps/gap-api/upload",
        headers=headers,
        json=structured_textbook_payload(textbook_id="textbook-gap-upload-api"),
    )

    assert response.status_code == 201
    assert response.json()["gap"]["status"] == "material_found"
    assert response.json()["textbook"]["student_availability_status"] == "draft"
    with Session(get_engine()) as session:
        gap = session.get(KnowledgeGap, "gap-api")
        textbook = session.get(Textbook, "textbook-gap-upload-api")
        assert gap is not None
        assert gap.status == "material_found"
        assert textbook is not None
        assert textbook.student_availability_status == "draft"
        assert textbook.published_at is None


def test_upload_rejects_textbook_that_does_not_cover_gap(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    headers = admin_headers(client)
    client.post(
        "/api/admin/knowledge-base/sources",
        headers=headers,
        json=admitted_source_payload(),
    )
    create_gap(normalized_topic="概率论")

    response = client.post(
        "/api/admin/knowledge-base/gaps/gap-api/upload",
        headers=headers,
        json=structured_textbook_payload(textbook_id="textbook-gap-mismatch-api"),
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "上传教材未覆盖该知识缺口。"
    with Session(get_engine()) as session:
        gap = session.get(KnowledgeGap, "gap-api")
        textbook = session.get(Textbook, "textbook-gap-mismatch-api")
        assert gap is not None
        assert gap.status == "open"
        assert textbook is None


def test_unpublish_archives_non_draft_and_delete_removes_draft_rows(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    headers = admin_headers(client)
    client.post(
        "/api/admin/knowledge-base/sources",
        headers=headers,
        json=admitted_source_payload(),
    )
    client.post(
        "/api/admin/knowledge-base/textbooks",
        headers=headers,
        json=structured_textbook_payload(
            textbook_id="textbook-draft-delete-api",
            outline_review_status="unreviewed",
        ),
    )
    client.post(
        "/api/admin/knowledge-base/textbooks/textbook-draft-delete-api/extension-resources",
        headers=headers,
        json={
            "resource_id": "resource-draft-delete-api",
            "section_id": "1.1",
            "resource_type": "webpage",
            "title_zh": "草稿扩展资料",
            "render_mode": "webpage",
            "status": "published",
        },
    )
    organize_response = client.post(
        "/api/admin/knowledge-base/textbooks/textbook-draft-delete-api/agent-organize",
        headers=headers,
    )
    assert organize_response.status_code == 201
    job_id = organize_response.json()["job_id"]

    draft_delete_response = client.delete(
        "/api/admin/knowledge-base/textbooks/textbook-draft-delete-api",
        headers=headers,
    )
    assert draft_delete_response.status_code == 204
    with Session(get_engine()) as session:
        assert session.get(Textbook, "textbook-draft-delete-api") is None
        assert session.get(KnowledgeBaseIngestionJob, job_id) is None

    client.post(
        "/api/admin/knowledge-base/textbooks",
        headers=headers,
        json=structured_textbook_payload(textbook_id="textbook-archive-api"),
    )
    client.post(
        "/api/admin/knowledge-base/textbooks/textbook-archive-api/publish",
        headers=headers,
    )

    unpublish_response = client.post(
        "/api/admin/knowledge-base/textbooks/textbook-archive-api/unpublish",
        headers=headers,
    )
    assert unpublish_response.status_code == 200
    assert unpublish_response.json()["student_availability_status"] == "unpublished"
    assert unpublish_response.json()["unpublished_at"] is not None

    repeated_unpublish_response = client.post(
        "/api/admin/knowledge-base/textbooks/textbook-archive-api/unpublish",
        headers=headers,
    )
    assert repeated_unpublish_response.status_code == 400
    assert repeated_unpublish_response.json()["detail"] == "只有已发布教材可以下架。"

    archive_response = client.delete(
        "/api/admin/knowledge-base/textbooks/textbook-archive-api",
        headers=headers,
    )
    assert archive_response.status_code == 204
    with Session(get_engine()) as session:
        archived_textbook = session.get(Textbook, "textbook-archive-api")
        assert archived_textbook is not None
        assert archived_textbook.student_availability_status == "archived"
        assert archived_textbook.archived_at is not None


def test_delete_archives_draft_textbook_when_student_binding_exists(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    headers = admin_headers(client)
    client.post(
        "/api/admin/knowledge-base/sources",
        headers=headers,
        json=admitted_source_payload(),
    )
    client.post(
        "/api/admin/knowledge-base/textbooks",
        headers=headers,
        json=structured_textbook_payload(textbook_id="textbook-bound-api"),
    )
    student = register_student(client, "student-bound@example.com", "绑定学生")
    user_uid = student["user"]["uid"]
    with Session(get_engine()) as session:
        session.add(
            UserYearLearningPath(
                user_uid=user_uid,
                grade_year="year_2",
                learning_topic="线性代数",
                path_data={
                    "grade_plans": {
                        "year_2": {
                            "course_nodes": [
                                {
                                    "course_node_id": "year_2_course_1",
                                    "source_textbook_id": "textbook-bound-api",
                                }
                            ]
                        }
                    }
                },
            )
        )
        session.add(
            UserCourseKnowledgeOutline(
                user_uid=user_uid,
                course_id="year_2_course_1",
                grade_year="year_2",
                course_name="线性代数",
                outline_data={
                    "sections": [
                        {
                            "section_id": "section-1",
                            "source_textbook_id": "textbook-bound-api",
                        }
                    ]
                },
            )
        )
        session.commit()

    response = client.delete(
        "/api/admin/knowledge-base/textbooks/textbook-bound-api",
        headers=headers,
    )

    assert response.status_code == 204
    with Session(get_engine()) as session:
        textbook = session.get(Textbook, "textbook-bound-api")
        assert textbook is not None
        assert textbook.student_availability_status == "archived"
        assert textbook.archived_at is not None


def test_extension_resource_create_and_flat_list(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    headers = admin_headers(client)
    client.post(
        "/api/admin/knowledge-base/sources",
        headers=headers,
        json=admitted_source_payload(),
    )
    client.post(
        "/api/admin/knowledge-base/textbooks",
        headers=headers,
        json=structured_textbook_payload(textbook_id="textbook-extension-api"),
    )

    create_response = client.post(
        "/api/admin/knowledge-base/textbooks/textbook-extension-api/extension-resources",
        headers=headers,
        json=extension_resource_payload(
            extension_resource(
                resource_id="resource-extension-api",
                textbook_id="textbook-extension-api",
                section_id="1.1",
                title_zh="矩阵乘法扩展阅读",
                status="published",
            )
        ),
    )
    assert create_response.status_code == 201
    for index, status_value in enumerate(
        ["draft", "published", "published", "published", "published"], start=1
    ):
        with Session(get_engine()) as session:
            session.add(
                extension_resource(
                    resource_id=f"resource-admin-visible-{index}",
                    textbook_id="textbook-extension-api",
                    section_id="1.1",
                    title_zh=f"管理扩展资料 {index}",
                    status=status_value,
                )
            )
            session.commit()

    list_response = client.get(
        "/api/admin/knowledge-base/textbooks/textbook-extension-api/extension-resources",
        headers=headers,
        params=[("section_id", "1.1"), ("section_id", "1.2")],
    )

    assert list_response.status_code == 200
    assert [resource["resource_id"] for resource in list_response.json()] == [
        "resource-admin-visible-1",
        "resource-admin-visible-2",
        "resource-admin-visible-3",
        "resource-admin-visible-4",
        "resource-admin-visible-5",
        "resource-extension-api",
    ]

    missing_list_response = client.get(
        "/api/admin/knowledge-base/textbooks/missing-textbook/extension-resources",
        headers=headers,
    )
    assert missing_list_response.status_code == 404
    assert missing_list_response.json()["detail"] == "教材不存在。"

    missing_create_response = client.post(
        "/api/admin/knowledge-base/textbooks/missing-textbook/extension-resources",
        headers=headers,
        json=extension_resource_payload(
            extension_resource(
                resource_id="resource-missing-textbook",
                textbook_id="missing-textbook",
                section_id="1.1",
                title_zh="缺失教材扩展资料",
                status="published",
            )
        ),
    )
    assert missing_create_response.status_code == 404
    assert missing_create_response.json()["detail"] == "教材不存在。"


def test_student_follow_is_idempotent_and_notice_visibility_is_user_scoped(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    first_student = register_student(
        client, "student-gap-one@example.com", "关注学生一"
    )
    second_student = register_student(
        client, "student-gap-two@example.com", "关注学生二"
    )
    create_gap()

    first_response = client.post(
        "/api/knowledge-base/gaps/gap-api/follow",
        headers=auth_headers(first_student["access_token"]),
    )
    repeated_response = client.post(
        "/api/knowledge-base/gaps/gap-api/follow",
        headers=auth_headers(first_student["access_token"]),
    )
    assert first_response.status_code == 200
    assert repeated_response.status_code == 200
    assert repeated_response.json()["follow_id"] == first_response.json()["follow_id"]
    with Session(get_engine()) as session:
        gap = session.get(KnowledgeGap, "gap-api")
        assert gap is not None
        assert gap.follow_count == 1

    create_notice("notice-first-student", "gap-api", first_student["user"]["uid"])

    first_notices = client.get(
        "/api/knowledge-base/notices",
        headers=auth_headers(first_student["access_token"]),
    )
    second_notices = client.get(
        "/api/knowledge-base/notices",
        headers=auth_headers(second_student["access_token"]),
    )

    assert [notice["notice_id"] for notice in first_notices.json()] == [
        "notice-first-student"
    ]
    assert second_notices.json() == []


def test_follow_handles_unique_constraint_conflict_as_idempotent_success(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    student = register_student(
        client, "student-follow-conflict@example.com", "关注冲突学生"
    )
    create_gap()
    with Session(get_engine()) as session:
        session.add(
            KnowledgeGapFollow(
                follow_id="gap-follow-conflict",
                gap_id="gap-api",
                user_uid=student["user"]["uid"],
            )
        )
        session.commit()

    def raise_unique_conflict(*_args: object, **_kwargs: object) -> object:
        raise IntegrityError("INSERT", {}, Exception("duplicate follow"))

    monkeypatch.setattr(
        "app.api.knowledge_base.follow_knowledge_gap",
        raise_unique_conflict,
    )

    response = client.post(
        "/api/knowledge-base/gaps/gap-api/follow",
        headers=auth_headers(student["access_token"]),
    )

    assert response.status_code == 200
    assert response.json()["follow_id"] == "gap-follow-conflict"


def test_notice_read_only_marks_owned_notice(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    first_student = register_student(
        client, "student-notice-one@example.com", "提醒学生一"
    )
    second_student = register_student(
        client, "student-notice-two@example.com", "提醒学生二"
    )
    create_gap()
    create_notice("notice-owned-by-first", "gap-api", first_student["user"]["uid"])
    create_notice("notice-owned-by-second", "gap-api", second_student["user"]["uid"])

    forbidden_response = client.post(
        "/api/knowledge-base/notices/notice-owned-by-first/read",
        headers=auth_headers(second_student["access_token"]),
    )
    assert forbidden_response.status_code == 404

    read_response = client.post(
        "/api/knowledge-base/notices/notice-owned-by-first/read",
        headers=auth_headers(first_student["access_token"]),
    )

    assert read_response.status_code == 200
    assert read_response.json()["notice_id"] == "notice-owned-by-first"
    assert read_response.json()["read_at"] is not None
    with Session(get_engine()) as session:
        first_notice = session.get(KnowledgeGapNotice, "notice-owned-by-first")
        second_notice = session.get(KnowledgeGapNotice, "notice-owned-by-second")
        assert first_notice is not None
        assert first_notice.read_at is not None
        assert second_notice is not None
        assert second_notice.read_at is None


def test_admin_update_textbook_outline(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    headers = admin_headers(client)

    client.post(
        "/api/admin/knowledge-base/sources",
        headers=headers,
        json=admitted_source_payload(),
    )
    create_res = client.post(
        "/api/admin/knowledge-base/textbooks",
        headers=headers,
        json=structured_textbook_payload(textbook_id="textbook-outline-test"),
    )
    assert create_res.status_code == 201

    new_outline = {
        "chapters": [
            {
                "chapter_number": 1,
                "title": "更新后的第一章",
                "sections": [{"section_id": "sec_1_1", "title": "更新后的1.1小节"}],
            }
        ]
    }

    put_res = client.put(
        "/api/admin/knowledge-base/textbooks/textbook-outline-test/outline",
        headers=headers,
        json=new_outline,
    )
    assert put_res.status_code == 200
    assert put_res.json()["outline"] == new_outline
    assert put_res.json()["outline_review_status"] == "approved"

    with Session(get_engine()) as session:
        tb = session.get(Textbook, "textbook-outline-test")
        assert tb is not None
        assert tb.outline == new_outline
        assert tb.outline_review_status == "approved"


def test_admin_generate_textbook_outline_route_is_not_exposed(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    headers = admin_headers(client)

    response = client.post(
        "/api/admin/knowledge-base/generate-outline",
        headers=headers,
        json={"prompt": "生成一本AI教材", "tags": ["AI", "测试"]},
    )

    assert response.status_code == 404


def test_admin_generate_textbook_contents_and_progress_routes_are_not_exposed(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    headers = admin_headers(client)

    progress_response = client.get(
        "/api/admin/knowledge-base/textbooks/textbook-1/generation-progress",
        headers=headers,
    )
    assert progress_response.status_code == 404

    generate_response = client.post(
        "/api/admin/knowledge-base/textbooks/textbook-1/generate-content",
        headers=headers,
    )
    assert generate_response.status_code == 404
