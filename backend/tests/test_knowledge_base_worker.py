from __future__ import annotations

import threading
from concurrent.futures import ThreadPoolExecutor, wait
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import text
from sqlmodel import Session, SQLModel, create_engine, select

from app.api import knowledge_base as knowledge_base_api
from app.models import KnowledgeBaseIngestionJob, Textbook, TextbookSectionContent
from app.services import knowledge_base_service as kb_service
from app.services.knowledge_base_service import (
    IngestionJobOwnershipLost,
    TextbookIngestionConflictError,
    complete_knowledge_base_ingestion_job,
    create_knowledge_base_ingestion_job,
    publish_textbook,
    queue_textbook_source_ingestion_for_textbook,
    run_claimed_textbook_source_ingestion,
    run_textbook_source_ingestion,
)
from app.workers.knowledge_base_worker import (
    claim_next_ingestion_job,
    renew_ingestion_job_lease,
)
from tests.fixtures.knowledge_base import enabled_source, textbook
from tests.postgres import postgresql_test_url


def _engine(tmp_path: Path):
    engine = create_engine(postgresql_test_url(tmp_path, "knowledge-base-worker"))
    SQLModel.metadata.create_all(engine)
    return engine


def _seed_job(session: Session) -> KnowledgeBaseIngestionJob:
    session.add(enabled_source())
    session.add(textbook(textbook_id="textbook-worker", title="Worker 教材"))
    session.commit()
    return create_knowledge_base_ingestion_job(session, "textbook-worker")


def _parsed_textbook() -> tuple[dict, dict[str, str]]:
    return (
        {
            "chapters": [
                {
                    "chapter_number": 1,
                    "title": "Worker chapter",
                    "sections": [{"section_id": "sec_1", "title": "Worker section"}],
                }
            ]
        },
        {"sec_1": "Worker content"},
    )


def test_claim_uses_skip_locked_and_only_one_worker_gets_job(tmp_path: Path) -> None:
    engine = _engine(tmp_path)
    now = datetime.now(timezone.utc) + timedelta(minutes=1)
    with Session(engine) as seed_session:
        job = _seed_job(seed_session)

    with Session(engine) as locking_session, Session(engine) as claiming_session:
        locked = locking_session.exec(
            select(KnowledgeBaseIngestionJob)
            .where(KnowledgeBaseIngestionJob.job_id == job.job_id)
            .with_for_update()
        ).one()
        assert locked.job_id == job.job_id

        assert claim_next_ingestion_job(claiming_session, "worker-2", now) is None

    with Session(engine) as first_session, Session(engine) as second_session:
        claimed = claim_next_ingestion_job(first_session, "worker-1", now)
        repeated = claim_next_ingestion_job(second_session, "worker-2", now)

    assert claimed is not None
    assert claimed.job_id == job.job_id
    assert claimed.worker_id == "worker-1"
    assert claimed.attempt_count == 1
    assert claimed.lease_expires_at is not None
    assert repeated is None


def test_claim_reclaims_expired_lease_before_attempt_limit(tmp_path: Path) -> None:
    engine = _engine(tmp_path)
    now = datetime.now(timezone.utc) + timedelta(minutes=1)
    with Session(engine) as session:
        job = _seed_job(session)
        job.status = "running"
        job.worker_id = "dead-worker"
        job.attempt_count = 1
        job.max_attempts = 3
        job.lease_expires_at = now - timedelta(seconds=1)
        session.add(job)
        session.commit()

        reclaimed = claim_next_ingestion_job(session, "worker-new", now)

    assert reclaimed is not None
    assert reclaimed.worker_id == "worker-new"
    assert reclaimed.attempt_count == 2
    assert reclaimed.status == "running"


def test_claim_does_not_take_over_unexpired_running_job(tmp_path: Path) -> None:
    engine = _engine(tmp_path)
    now = datetime.now(timezone.utc) + timedelta(minutes=1)
    with Session(engine) as session:
        job = _seed_job(session)
        job.status = "running"
        job.worker_id = "active-worker"
        job.attempt_count = 1
        job.lease_expires_at = now + timedelta(seconds=1)
        session.add(job)
        session.commit()

        claimed = claim_next_ingestion_job(session, "worker-new", now)

    assert claimed is None


def test_claimed_job_execution_completes_and_clears_lease(
    tmp_path: Path, monkeypatch
) -> None:
    engine = _engine(tmp_path)
    now = datetime.now(timezone.utc) + timedelta(minutes=1)
    with Session(engine) as session:
        _seed_job(session)
        claimed = claim_next_ingestion_job(session, "worker-1", now)
        assert claimed is not None
        monkeypatch.setattr(
            "app.services.knowledge_base_service.parse_textbook_source_to_sections",
            lambda *_args: _parsed_textbook(),
        )

        completed = run_claimed_textbook_source_ingestion(session, claimed)

    assert completed.status == "completed"
    assert completed.lease_expires_at is None
    assert completed.updated_at == completed.finished_at


def test_old_worker_cannot_complete_after_job_is_reclaimed(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    engine = _engine(tmp_path)
    first_claim_time = datetime.now(timezone.utc) + timedelta(minutes=1)
    with Session(engine) as session:
        _seed_job(session)
        old_claim = claim_next_ingestion_job(session, "worker-old", first_claim_time)
        assert old_claim is not None

    reclaim_time = first_claim_time + timedelta(minutes=11)
    with Session(engine) as session:
        reclaimed = claim_next_ingestion_job(session, "worker-new", reclaim_time)
        assert reclaimed is not None
        assert reclaimed.attempt_count == 2
        new_worker_lease = reclaimed.lease_expires_at

    with Session(engine) as session:
        renewed = renew_ingestion_job_lease(
            session,
            old_claim.job_id,
            "worker-old",
            1,
            reclaim_time,
            timedelta(minutes=10),
        )
        stored_after_renewal = session.get(KnowledgeBaseIngestionJob, old_claim.job_id)
    assert renewed is False
    assert stored_after_renewal is not None
    assert stored_after_renewal.lease_expires_at == new_worker_lease

    monkeypatch.setattr(
        "app.services.knowledge_base_service.parse_textbook_source_to_sections",
        lambda *_args: _parsed_textbook(),
    )
    with Session(engine) as session:
        with pytest.raises(RuntimeError, match="worker ownership"):
            run_claimed_textbook_source_ingestion(session, old_claim)

    with Session(engine) as session:
        stored_job = session.get(KnowledgeBaseIngestionJob, old_claim.job_id)
        stored_textbook = session.get(Textbook, old_claim.textbook_id)
    assert stored_job is not None
    assert stored_job.status == "running"
    assert stored_job.worker_id == "worker-new"
    assert stored_job.attempt_count == 2
    assert stored_textbook is not None
    assert stored_textbook.outline == {}
    assert stored_textbook.ingestion_status == "processing"


def test_old_worker_cannot_fail_after_job_is_reclaimed(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    engine = _engine(tmp_path)
    first_claim_time = datetime.now(timezone.utc) + timedelta(minutes=1)
    with Session(engine) as session:
        _seed_job(session)
        old_claim = claim_next_ingestion_job(session, "worker-old", first_claim_time)
        assert old_claim is not None

    reclaim_time = first_claim_time + timedelta(minutes=11)
    with Session(engine) as session:
        reclaimed = claim_next_ingestion_job(session, "worker-new", reclaim_time)
        assert reclaimed is not None

    monkeypatch.setattr(
        "app.services.knowledge_base_service.parse_textbook_source_to_sections",
        lambda *_args: (_ for _ in ()).throw(ValueError("parse failed")),
    )
    with Session(engine) as session:
        with pytest.raises(RuntimeError, match="worker ownership"):
            run_claimed_textbook_source_ingestion(session, old_claim)

    with Session(engine) as session:
        stored_job = session.get(KnowledgeBaseIngestionJob, old_claim.job_id)
        stored_textbook = session.get(Textbook, old_claim.textbook_id)
    assert stored_job is not None
    assert stored_job.status == "running"
    assert stored_job.worker_id == "worker-new"
    assert stored_job.error_message == ""
    assert stored_textbook is not None
    assert stored_textbook.ingestion_status == "processing"
    assert stored_textbook.ingestion_error_message == ""


def test_long_running_job_renews_lease_during_synchronous_parse(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.workers import knowledge_base_worker as worker_module

    engine = _engine(tmp_path)
    lease_duration = timedelta(milliseconds=600)
    monkeypatch.setattr(worker_module, "LEASE_DURATION", lease_duration)
    renewed_event = threading.Event()
    renew_lease = worker_module.renew_ingestion_job_lease

    def track_renewal(*args, **kwargs) -> bool:
        renewed = renew_lease(*args, **kwargs)
        if renewed:
            renewed_event.set()
        return renewed

    monkeypatch.setattr(worker_module, "renew_ingestion_job_lease", track_renewal)
    with Session(engine) as session:
        _seed_job(session)
        claimed = claim_next_ingestion_job(
            session,
            "worker-heartbeat",
            datetime.now(timezone.utc) + timedelta(milliseconds=10),
        )
        assert claimed is not None
        initial_lease = claimed.lease_expires_at
        assert initial_lease is not None

        def slow_parse(*_args) -> tuple[dict, dict[str, str]]:
            assert renewed_event.wait(timeout=2)
            with Session(engine) as check_session:
                renewed = check_session.get(KnowledgeBaseIngestionJob, claimed.job_id)
            assert renewed is not None
            assert renewed.lease_expires_at is not None
            assert renewed.lease_expires_at > initial_lease
            return _parsed_textbook()

        monkeypatch.setattr(
            "app.services.knowledge_base_service.parse_textbook_source_to_sections",
            slow_parse,
        )
        completed = worker_module.process_claimed_ingestion_job(session, claimed)

    assert completed.status == "completed"


def test_claim_marks_exhausted_expired_job_failed(tmp_path: Path) -> None:
    engine = _engine(tmp_path)
    now = datetime.now(timezone.utc) + timedelta(minutes=1)
    with Session(engine) as session:
        job = _seed_job(session)
        job.status = "running"
        job.worker_id = "dead-worker"
        job.attempt_count = 3
        job.max_attempts = 3
        job.lease_expires_at = now - timedelta(seconds=1)
        session.add(job)
        session.commit()

        claimed = claim_next_ingestion_job(session, "worker-new", now)
        stored_job = session.get(KnowledgeBaseIngestionJob, job.job_id)
        stored_textbook = session.get(Textbook, "textbook-worker")

    with engine.connect() as connection:
        db_timezone = connection.execute(text("SHOW TIME ZONE")).scalar_one()
    try:
        expected_finished_at = now.astimezone(ZoneInfo(str(db_timezone))).replace(
            tzinfo=None
        )
    except Exception:
        expected_finished_at = now.astimezone().replace(tzinfo=None)

    assert claimed is None
    assert stored_job is not None
    assert stored_job.status == "failed"
    assert stored_job.finished_at == expected_finished_at
    assert stored_textbook is not None
    assert stored_textbook.ingestion_status == "failed"


def _seed_protected_textbook(
    session: Session,
    textbook_id: str,
    *,
    student_availability_status: str,
    outline_review_status: str,
    ingestion_status: str = "ready_for_outline_review",
    ingestion_error_message: str = "",
) -> tuple[Textbook, dict, str]:
    original_outline = {
        "chapters": [
            {
                "chapter_number": 1,
                "title": "Original chapter",
                "sections": [{"section_id": "orig_1", "title": "Original section"}],
            }
        ]
    }
    original_content = "Original protected textbook content."
    book = textbook(
        textbook_id=textbook_id,
        title="受保护教材",
        outline=original_outline,
        ingestion_status=ingestion_status,
        outline_review_status=outline_review_status,
        student_availability_status=student_availability_status,
    )
    book.ingestion_error_message = ingestion_error_message
    if student_availability_status == "published":
        book.published_at = datetime.now(timezone.utc)
    if student_availability_status == "archived":
        book.archived_at = datetime.now(timezone.utc)
    if student_availability_status == "unpublished":
        book.unpublished_at = datetime.now(timezone.utc)
    session.add(book)
    session.add(
        TextbookSectionContent(
            section_content_id=f"section-{textbook_id}-orig",
            textbook_id=textbook_id,
            section_id="orig_1",
            order_index=1,
            title="Original section",
            original_title="Original section",
            content_original=original_content,
            content_zh=original_content,
            content_char_count=len(original_content),
        )
    )
    session.commit()
    return book, original_outline, original_content


def _assert_textbook_untouched(
    session: Session,
    textbook_id: str,
    *,
    expected_outline: dict,
    expected_content: str,
    expected_ingestion_status: str,
    expected_ingestion_error_message: str,
    expected_outline_review_status: str,
    expected_availability_status: str,
) -> None:
    session.expire_all()
    stored = session.get(Textbook, textbook_id)
    assert stored is not None
    assert stored.outline == expected_outline
    assert stored.ingestion_status == expected_ingestion_status
    assert stored.ingestion_error_message == expected_ingestion_error_message
    assert stored.outline_review_status == expected_outline_review_status
    assert stored.student_availability_status == expected_availability_status
    sections = session.exec(
        select(TextbookSectionContent).where(
            TextbookSectionContent.textbook_id == textbook_id
        )
    ).all()
    assert len(sections) == 1
    assert sections[0].section_id == "orig_1"
    assert sections[0].content_zh == expected_content
    assert sections[0].content_original == expected_content


@pytest.mark.parametrize(
    ("availability", "outline_review", "expected_reason"),
    [
        ("published", "approved", "已发布"),
        ("archived", "approved", "已归档"),
        ("unpublished", "approved", "已下架"),
        ("draft", "approved", "大纲已确认"),
    ],
)
def test_claim_rejects_non_draft_or_approved_textbook_and_claims_next_draft(
    tmp_path: Path,
    availability: str,
    outline_review: str,
    expected_reason: str,
) -> None:
    engine = _engine(tmp_path)
    now = datetime.now(timezone.utc) + timedelta(minutes=1)
    with Session(engine) as session:
        session.add(enabled_source())
        _, original_outline, original_content = _seed_protected_textbook(
            session,
            "textbook-protected",
            student_availability_status=availability,
            outline_review_status=outline_review,
        )
        session.add(textbook(textbook_id="textbook-draft-next", title="后续草稿教材"))
        stale_job = KnowledgeBaseIngestionJob(
            job_id="job-stale",
            textbook_id="textbook-protected",
            job_type="agent_organize",
            status="queued",
            available_at=now - timedelta(seconds=10),
        )
        valid_job = KnowledgeBaseIngestionJob(
            job_id="job-valid",
            textbook_id="textbook-draft-next",
            job_type="agent_organize",
            status="queued",
            available_at=now - timedelta(seconds=5),
        )
        session.add(stale_job)
        session.add(valid_job)
        session.commit()

        claimed = claim_next_ingestion_job(session, "worker-1", now)

        assert claimed is not None
        assert claimed.job_id == "job-valid"
        stored_stale = session.get(KnowledgeBaseIngestionJob, "job-stale")
        assert stored_stale is not None
        assert stored_stale.status == "failed"
        assert stored_stale.finished_at is not None
        assert expected_reason in stored_stale.error_message
        _assert_textbook_untouched(
            session,
            "textbook-protected",
            expected_outline=original_outline,
            expected_content=original_content,
            expected_ingestion_status="ready_for_outline_review",
            expected_ingestion_error_message="",
            expected_outline_review_status=outline_review,
            expected_availability_status=availability,
        )


def test_claim_does_not_overwrite_published_textbook_when_expired_job_is_exhausted(
    tmp_path: Path,
) -> None:
    engine = _engine(tmp_path)
    now = datetime.now(timezone.utc) + timedelta(minutes=1)
    with Session(engine) as session:
        session.add(enabled_source())
        _, original_outline, original_content = _seed_protected_textbook(
            session,
            "textbook-exhausted-published",
            student_availability_status="published",
            outline_review_status="approved",
            ingestion_status="completed",
        )
        job = KnowledgeBaseIngestionJob(
            job_id="job-exhausted-published",
            textbook_id="textbook-exhausted-published",
            job_type="agent_organize",
            status="running",
            worker_id="dead-worker",
            attempt_count=3,
            max_attempts=3,
            lease_expires_at=now - timedelta(seconds=1),
        )
        session.add(job)
        session.commit()

        assert claim_next_ingestion_job(session, "worker-new", now) is None
        stored_job = session.get(KnowledgeBaseIngestionJob, "job-exhausted-published")
        assert stored_job is not None
        assert stored_job.status == "failed"
        assert "已发布" in stored_job.error_message
        _assert_textbook_untouched(
            session,
            "textbook-exhausted-published",
            expected_outline=original_outline,
            expected_content=original_content,
            expected_ingestion_status="completed",
            expected_ingestion_error_message="",
            expected_outline_review_status="approved",
            expected_availability_status="published",
        )


@pytest.mark.parametrize(
    ("availability", "outline_review", "expected_reason"),
    [
        ("published", "approved", "已发布"),
        ("archived", "approved", "已归档"),
        ("draft", "approved", "大纲已确认"),
    ],
)
@pytest.mark.parametrize("owned", [True, False])
def test_completion_refuses_to_overwrite_textbook_changed_during_parse(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    availability: str,
    outline_review: str,
    expected_reason: str,
    owned: bool,
) -> None:
    engine = _engine(tmp_path)
    now = datetime.now(timezone.utc) + timedelta(minutes=1)
    with Session(engine) as session:
        session.add(enabled_source())
        _, original_outline, original_content = _seed_protected_textbook(
            session,
            "textbook-race",
            student_availability_status="draft",
            outline_review_status="unreviewed",
            ingestion_status="processing",
        )
        session.add(
            KnowledgeBaseIngestionJob(
                job_id="job-race",
                textbook_id="textbook-race",
                job_type="agent_organize",
                status="running",
                worker_id="worker-1" if owned else None,
                attempt_count=1 if owned else 0,
                started_at=now,
                lease_expires_at=(now + timedelta(minutes=10)) if owned else None,
            )
        )
        session.commit()

    def mutate_during_parse(*_args) -> tuple[dict, dict[str, str]]:
        with Session(engine) as side_session:
            stored = side_session.get(Textbook, "textbook-race")
            assert stored is not None
            stored.student_availability_status = availability
            stored.outline_review_status = outline_review
            stored.ingestion_status = "completed"
            stored.ingestion_error_message = ""
            side_session.add(stored)
            side_session.commit()
        return _parsed_textbook()

    monkeypatch.setattr(
        "app.services.knowledge_base_service.parse_textbook_source_to_sections",
        mutate_during_parse,
    )
    with Session(engine) as session:
        job = session.get(KnowledgeBaseIngestionJob, "job-race")
        assert job is not None
        if owned:
            finished = run_claimed_textbook_source_ingestion(session, job)
        else:
            finished = run_textbook_source_ingestion(
                session, job.job_id, start_job=False
            )

        assert finished.status == "failed"
        assert finished.finished_at is not None
        assert finished.lease_expires_at is None
        assert expected_reason in finished.error_message
        _assert_textbook_untouched(
            session,
            "textbook-race",
            expected_outline=original_outline,
            expected_content=original_content,
            expected_ingestion_status="completed",
            expected_ingestion_error_message="",
            expected_outline_review_status=outline_review,
            expected_availability_status=availability,
        )


def test_standalone_complete_and_fail_preserve_published_textbook(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    engine = _engine(tmp_path)
    now = datetime.now(timezone.utc) + timedelta(minutes=1)
    with Session(engine) as session:
        session.add(enabled_source())
        _, original_outline, original_content = _seed_protected_textbook(
            session,
            "textbook-direct-paths",
            student_availability_status="draft",
            outline_review_status="unreviewed",
            ingestion_status="processing",
        )
        session.add(
            KnowledgeBaseIngestionJob(
                job_id="job-complete",
                textbook_id="textbook-direct-paths",
                job_type="agent_organize",
                status="running",
                started_at=now,
            )
        )
        session.add(
            KnowledgeBaseIngestionJob(
                job_id="job-fail",
                textbook_id="textbook-direct-paths",
                job_type="agent_organize",
                status="running",
                started_at=now,
            )
        )
        session.commit()

    def publish_during_parse(*_args) -> tuple[dict, dict[str, str]]:
        with Session(engine) as side_session:
            stored = side_session.get(Textbook, "textbook-direct-paths")
            assert stored is not None
            stored.student_availability_status = "published"
            stored.outline_review_status = "approved"
            stored.ingestion_status = "completed"
            side_session.add(stored)
            side_session.commit()
        raise ValueError("parse blew up")

    monkeypatch.setattr(
        "app.services.knowledge_base_service.parse_textbook_source_to_sections",
        publish_during_parse,
    )
    with Session(engine) as session:
        failed = run_textbook_source_ingestion(session, "job-fail", start_job=False)
        assert failed.status == "failed"
        assert failed.error_message == "parse blew up"

        blocked_complete = complete_knowledge_base_ingestion_job(
            session, "job-complete"
        )
        assert blocked_complete.status == "failed"
        assert "已发布" in blocked_complete.error_message
        _assert_textbook_untouched(
            session,
            "textbook-direct-paths",
            expected_outline=original_outline,
            expected_content=original_content,
            expected_ingestion_status="completed",
            expected_ingestion_error_message="",
            expected_outline_review_status="approved",
            expected_availability_status="published",
        )


def test_concurrent_complete_waits_for_textbook_lock_and_respects_published_state(
    tmp_path: Path,
) -> None:
    engine = _engine(tmp_path)
    now = datetime.now(timezone.utc) + timedelta(minutes=1)
    with Session(engine) as session:
        session.add(enabled_source())
        _, original_outline, original_content = _seed_protected_textbook(
            session,
            "textbook-lock-wait",
            student_availability_status="draft",
            outline_review_status="unreviewed",
            ingestion_status="processing",
        )
        session.add(
            KnowledgeBaseIngestionJob(
                job_id="job-lock-wait",
                textbook_id="textbook-lock-wait",
                job_type="agent_organize",
                status="running",
                worker_id="worker-1",
                attempt_count=1,
                started_at=now,
                lease_expires_at=now + timedelta(minutes=10),
            )
        )
        session.commit()

    textbook_locked = threading.Event()
    release_publisher = threading.Event()

    def publisher() -> None:
        with Session(engine) as pub_session:
            locked = kb_service.lock_textbook_for_update(
                pub_session, "textbook-lock-wait"
            )
            assert locked is not None
            textbook_locked.set()
            assert release_publisher.wait(timeout=5)
            locked.student_availability_status = "published"
            locked.outline_review_status = "approved"
            locked.ingestion_status = "completed"
            pub_session.add(locked)
            pub_session.commit()

    def completer() -> KnowledgeBaseIngestionJob:
        with Session(engine) as comp_session:
            # Pre-load the stale draft textbook into the identity map to prove
            # lock_textbook_for_update refreshes via populate_existing=True.
            stale = comp_session.get(Textbook, "textbook-lock-wait")
            assert stale is not None
            assert stale.student_availability_status == "draft"
            outline, sections = _parsed_textbook()
            prepared = [
                {
                    "order_index": 1,
                    "section_id": "sec_1",
                    "title": "Worker section",
                    "content_original": sections["sec_1"],
                    "content_zh": sections["sec_1"],
                    "content_char_count": len(sections["sec_1"]),
                }
            ]
            return kb_service._complete_owned_ingestion_job(
                comp_session,
                "job-lock-wait",
                ("worker-1", 1),
                outline,
                prepared,
            )

    with ThreadPoolExecutor(max_workers=2) as pool:
        pub_future = pool.submit(publisher)
        assert textbook_locked.wait(timeout=5)
        comp_future = pool.submit(completer)
        # Completer holds the job lock and must wait on the textbook row lock.
        assert not wait([comp_future], timeout=0.3).done
        release_publisher.set()
        pub_future.result(timeout=5)
        finished = comp_future.result(timeout=5)

    assert finished.status == "failed"
    assert "已发布" in finished.error_message
    with Session(engine) as session:
        _assert_textbook_untouched(
            session,
            "textbook-lock-wait",
            expected_outline=original_outline,
            expected_content=original_content,
            expected_ingestion_status="completed",
            expected_ingestion_error_message="",
            expected_outline_review_status="approved",
            expected_availability_status="published",
        )


def test_concurrent_publish_and_complete_have_no_deadlock_when_complete_locks_first(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    engine = _engine(tmp_path)
    now = datetime.now(timezone.utc) + timedelta(minutes=1)
    with Session(engine) as session:
        session.add(enabled_source())
        _seed_protected_textbook(
            session,
            "textbook-pub-comp-1",
            student_availability_status="draft",
            outline_review_status="unreviewed",
            ingestion_status="processing",
        )
        session.add(
            KnowledgeBaseIngestionJob(
                job_id="job-pub-comp-1",
                textbook_id="textbook-pub-comp-1",
                job_type="agent_organize",
                status="running",
                worker_id="worker-1",
                attempt_count=1,
                started_at=now,
                lease_expires_at=now + timedelta(minutes=10),
            )
        )
        session.commit()

    real_lock_owned = kb_service._lock_owned_ingestion_job
    job_locked = threading.Event()
    release_completer = threading.Event()

    def paused_lock_owned(*args, **kwargs):
        locked = real_lock_owned(*args, **kwargs)
        job_locked.set()
        assert release_completer.wait(timeout=5)
        return locked

    monkeypatch.setattr(kb_service, "_lock_owned_ingestion_job", paused_lock_owned)

    def completer() -> KnowledgeBaseIngestionJob:
        with Session(engine) as session:
            outline, sections = _parsed_textbook()
            prepared = [
                {
                    "order_index": 1,
                    "section_id": "sec_1",
                    "title": "Worker section",
                    "content_original": sections["sec_1"],
                    "content_zh": sections["sec_1"],
                    "content_char_count": len(sections["sec_1"]),
                }
            ]
            return kb_service._complete_owned_ingestion_job(
                session,
                "job-pub-comp-1",
                ("worker-1", 1),
                outline,
                prepared,
            )

    def publisher() -> Textbook:
        with Session(engine) as session:
            return publish_textbook(session, "textbook-pub-comp-1")

    with ThreadPoolExecutor(max_workers=2) as pool:
        comp_future = pool.submit(completer)
        assert job_locked.wait(timeout=5)
        pub_future = pool.submit(publisher)
        # Publisher follows job -> textbook lock order and waits for the job lock.
        assert not wait([pub_future], timeout=0.3).done
        release_completer.set()
        completed_job = comp_future.result(timeout=5)
        published_book = pub_future.result(timeout=5)

    assert completed_job.status == "completed"
    assert published_book.student_availability_status == "published"
    assert published_book.outline_review_status == "approved"
    with Session(engine) as session:
        sections = session.exec(
            select(TextbookSectionContent).where(
                TextbookSectionContent.textbook_id == "textbook-pub-comp-1"
            )
        ).all()
        assert [s.section_id for s in sections] == ["sec_1"]
        assert sections[0].content_zh == "Worker content"


def test_concurrent_publish_and_complete_have_no_deadlock_when_publish_locks_first(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    engine = _engine(tmp_path)
    now = datetime.now(timezone.utc) + timedelta(minutes=1)
    with Session(engine) as session:
        session.add(enabled_source())
        _seed_protected_textbook(
            session,
            "textbook-pub-comp-2",
            student_availability_status="draft",
            outline_review_status="unreviewed",
            ingestion_status="processing",
        )
        session.add(
            KnowledgeBaseIngestionJob(
                job_id="job-pub-comp-2",
                textbook_id="textbook-pub-comp-2",
                job_type="agent_organize",
                status="running",
                worker_id="worker-1",
                attempt_count=1,
                started_at=now,
                lease_expires_at=now + timedelta(minutes=10),
            )
        )
        session.commit()

    real_lock_jobs = kb_service.lock_ingestion_jobs_for_textbook
    publish_locked_job = threading.Event()
    release_publisher = threading.Event()

    def paused_lock_jobs(*args, **kwargs):
        jobs = real_lock_jobs(*args, **kwargs)
        publish_locked_job.set()
        assert release_publisher.wait(timeout=5)
        return jobs

    monkeypatch.setattr(
        kb_service, "lock_ingestion_jobs_for_textbook", paused_lock_jobs
    )

    def publisher() -> None:
        with Session(engine) as session:
            with pytest.raises(TextbookIngestionConflictError):
                publish_textbook(session, "textbook-pub-comp-2")

    def completer() -> KnowledgeBaseIngestionJob:
        with Session(engine) as session:
            outline, sections = _parsed_textbook()
            prepared = [
                {
                    "order_index": 1,
                    "section_id": "sec_1",
                    "title": "Worker section",
                    "content_original": sections["sec_1"],
                    "content_zh": sections["sec_1"],
                    "content_char_count": len(sections["sec_1"]),
                }
            ]
            return kb_service._complete_owned_ingestion_job(
                session,
                "job-pub-comp-2",
                ("worker-1", 1),
                outline,
                prepared,
            )

    with ThreadPoolExecutor(max_workers=2) as pool:
        pub_future = pool.submit(publisher)
        assert publish_locked_job.wait(timeout=5)
        comp_future = pool.submit(completer)
        assert not wait([comp_future], timeout=0.3).done
        release_publisher.set()
        pub_future.result(timeout=5)
        completed_job = comp_future.result(timeout=5)

    assert completed_job.status == "completed"
    with Session(engine) as session:
        stored = session.get(Textbook, "textbook-pub-comp-2")
        assert stored is not None
        assert stored.student_availability_status == "draft"
        assert stored.ingestion_status == "ready_for_outline_review"


def test_concurrent_publish_and_claim_have_no_deadlock(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    engine = _engine(tmp_path)
    now = datetime.now(timezone.utc) + timedelta(minutes=1)
    with Session(engine) as session:
        session.add(enabled_source())
        _seed_protected_textbook(
            session,
            "textbook-pub-claim",
            student_availability_status="draft",
            outline_review_status="unreviewed",
            ingestion_status="not_started",
        )
        session.add(
            KnowledgeBaseIngestionJob(
                job_id="job-pub-claim",
                textbook_id="textbook-pub-claim",
                job_type="agent_organize",
                status="queued",
                available_at=now - timedelta(seconds=5),
            )
        )
        session.commit()

    real_lock_jobs = kb_service.lock_ingestion_jobs_for_textbook
    publish_locked_job = threading.Event()
    release_publisher = threading.Event()

    def paused_lock_jobs(*args, **kwargs):
        jobs = real_lock_jobs(*args, **kwargs)
        publish_locked_job.set()
        assert release_publisher.wait(timeout=5)
        return jobs

    monkeypatch.setattr(
        kb_service, "lock_ingestion_jobs_for_textbook", paused_lock_jobs
    )

    def publisher() -> None:
        with Session(engine) as session:
            with pytest.raises(TextbookIngestionConflictError):
                publish_textbook(session, "textbook-pub-claim")

    def claimer() -> KnowledgeBaseIngestionJob | None:
        with Session(engine) as session:
            return claim_next_ingestion_job(session, "worker-1", now)

    with ThreadPoolExecutor(max_workers=2) as pool:
        pub_future = pool.submit(publisher)
        assert publish_locked_job.wait(timeout=5)
        # SKIP LOCKED lets claim return immediately without waiting on publish.
        assert claimer() is None
        release_publisher.set()
        pub_future.result(timeout=5)

    # Once publish rolled back, claim acquires the job cleanly.
    with Session(engine) as session:
        claimed = claim_next_ingestion_job(session, "worker-1", now)
    assert claimed is not None
    assert claimed.job_id == "job-pub-claim"
    assert claimed.status == "running"


def test_concurrent_publish_catches_job_created_while_waiting_on_textbook_lock(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    engine = _engine(tmp_path)
    with Session(engine) as session:
        session.add(enabled_source())
        _seed_protected_textbook(
            session,
            "textbook-pub-create",
            student_availability_status="draft",
            outline_review_status="unreviewed",
            ingestion_status="ready_for_outline_review",
        )
        session.commit()

    real_create = kb_service._create_ingestion_job_for_locked_textbook
    creator_locked_textbook = threading.Event()
    release_creator = threading.Event()

    def paused_create(*args, **kwargs):
        creator_locked_textbook.set()
        assert release_creator.wait(timeout=5)
        return real_create(*args, **kwargs)

    monkeypatch.setattr(
        kb_service, "_create_ingestion_job_for_locked_textbook", paused_create
    )

    def creator() -> KnowledgeBaseIngestionJob:
        with Session(engine) as session:
            return create_knowledge_base_ingestion_job(session, "textbook-pub-create")

    def publisher() -> None:
        with Session(engine) as session:
            with pytest.raises(TextbookIngestionConflictError):
                publish_textbook(session, "textbook-pub-create")

    with ThreadPoolExecutor(max_workers=2) as pool:
        create_future = pool.submit(creator)
        assert creator_locked_textbook.wait(timeout=5)
        pub_future = pool.submit(publisher)
        # Publisher saw no jobs before locking textbook, then waits on textbook.
        assert not wait([pub_future], timeout=0.3).done
        release_creator.set()
        created_job = create_future.result(timeout=5)
        pub_future.result(timeout=5)

    assert created_job.status == "queued"
    with Session(engine) as session:
        stored = session.get(Textbook, "textbook-pub-create")
        assert stored is not None
        assert stored.student_availability_status == "draft"
        assert stored.outline_review_status == "unreviewed"


def test_ownership_loss_rolls_back_session_transaction(tmp_path: Path) -> None:
    engine = _engine(tmp_path)
    now = datetime.now(timezone.utc) + timedelta(minutes=1)
    with Session(engine) as session:
        job = _seed_job(session)
        with pytest.raises(IngestionJobOwnershipLost):
            kb_service._lock_owned_ingestion_job(session, job.job_id, ("wrong", 1), now)
        assert not session.in_transaction()


def test_queue_ingestion_refreshes_cached_queued_job_status(tmp_path: Path) -> None:
    engine = _engine(tmp_path)
    now = datetime.now(timezone.utc) + timedelta(minutes=1)
    with Session(engine) as session:
        job = _seed_job(session)
        assert job.status == "queued"
        with Session(engine) as side_session:
            claimed = claim_next_ingestion_job(side_session, "worker-1", now)
            assert claimed is not None
            assert claimed.status == "running"
        with pytest.raises(ValueError, match="教材整理任务正在运行。"):
            queue_textbook_source_ingestion_for_textbook(session, "textbook-worker")


def test_concurrent_delete_create_and_claim_have_no_deadlock(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    engine = _engine(tmp_path)
    with Session(engine) as session:
        session.add(enabled_source())
        session.add(textbook(textbook_id="textbook-dcw", title="DCW 教材"))
        session.commit()

    real_api_lock_jobs = knowledge_base_api.lock_ingestion_jobs_for_textbook
    real_api_lock_textbook = knowledge_base_api.lock_textbook_for_update
    real_service_lock_textbook = kb_service.lock_textbook_for_update

    delete_saw_no_jobs = threading.Event()
    creator_committed = threading.Event()
    delete_locked_textbook = threading.Event()
    worker_locked_job = threading.Event()
    release_delete_after_worker_blocks = threading.Event()

    delete_lock_calls = 0

    def paused_delete_lock_jobs(session: Session, textbook_id: str, **kwargs):
        nonlocal delete_lock_calls
        delete_lock_calls += 1
        jobs = real_api_lock_jobs(session, textbook_id, **kwargs)
        if delete_lock_calls == 1:
            assert jobs == []
            delete_saw_no_jobs.set()
            assert creator_committed.wait(timeout=5)
        return jobs

    def paused_delete_lock_textbook(session: Session, textbook_id: str):
        locked = real_api_lock_textbook(session, textbook_id)
        if delete_lock_calls == 1:
            delete_locked_textbook.set()
            assert release_delete_after_worker_blocks.wait(timeout=5)
        return locked

    def tracked_worker_lock_textbook(session: Session, textbook_id: str):
        if delete_locked_textbook.is_set() and not worker_locked_job.is_set():
            worker_locked_job.set()
        return real_service_lock_textbook(session, textbook_id)

    monkeypatch.setattr(
        knowledge_base_api, "lock_ingestion_jobs_for_textbook", paused_delete_lock_jobs
    )
    monkeypatch.setattr(
        knowledge_base_api, "lock_textbook_for_update", paused_delete_lock_textbook
    )
    monkeypatch.setattr(
        kb_service, "lock_textbook_for_update", tracked_worker_lock_textbook
    )

    def deleter() -> None:
        with Session(engine) as session:
            knowledge_base_api._delete_or_archive_textbook(session, "textbook-dcw")

    def creator() -> str:
        assert delete_saw_no_jobs.wait(timeout=5)
        with Session(engine) as session:
            created = create_knowledge_base_ingestion_job(session, "textbook-dcw")
        creator_committed.set()
        return created.job_id

    def worker_start(job_id: str) -> None:
        with Session(engine) as session:
            kb_service.start_knowledge_base_ingestion_job(session, job_id)

    with ThreadPoolExecutor(max_workers=3) as pool:
        delete_future = pool.submit(deleter)
        create_future = pool.submit(creator)
        created_job_id = create_future.result(timeout=5)
        assert delete_locked_textbook.wait(timeout=5)
        worker_future = pool.submit(worker_start, created_job_id)
        # Worker holds job lock and waits on textbook lock held by deleter.
        assert worker_locked_job.wait(timeout=5)
        assert not wait([worker_future], timeout=0.3).done
        # Releasing deleter must roll back and retry rather than deadlocking.
        release_delete_after_worker_blocks.set()
        delete_future.result(timeout=5)
        # Once deleter commits deletion (after worker finishes), worker succeeded
        # on the draft before deletion removed both rows cleanly.
        worker_future.result(timeout=5)

    assert delete_lock_calls == 2
    with Session(engine) as session:
        assert session.get(Textbook, "textbook-dcw") is None
        assert session.get(KnowledgeBaseIngestionJob, created_job_id) is None
