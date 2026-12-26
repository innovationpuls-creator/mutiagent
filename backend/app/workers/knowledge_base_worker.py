from __future__ import annotations

import logging
import threading
import time
import uuid
from collections.abc import Callable
from datetime import datetime, timedelta, timezone

from sqlalchemy import and_, or_
from sqlalchemy.engine import Connection, Engine
from sqlmodel import Session, select

from app.database import get_engine
from app.models import KnowledgeBaseIngestionJob, Textbook
from app.services.embedding_client import EmbeddingClient, embedding_client_from_env
from app.services.knowledge_base_service import (
    IngestionJobOwnershipLost,
    lock_textbook_for_update,
    mark_ingestion_job_failed_without_textbook_mutation,
    run_claimed_textbook_source_ingestion,
    textbook_ingestion_block_reason,
)
from app.services.section_index_service import refresh_next_textbook
from app.services.worker_health_service import (
    record_worker_heartbeat,
)

LEASE_DURATION = timedelta(minutes=10)
INDEX_RETRY_SECONDS = 60.0
logger = logging.getLogger("app.worker.knowledge_base")


def claim_next_ingestion_job(
    session: Session, worker_id: str, now: datetime
) -> KnowledgeBaseIngestionJob | None:
    while True:
        job = session.exec(
            select(KnowledgeBaseIngestionJob)
            .where(
                or_(
                    and_(
                        KnowledgeBaseIngestionJob.status == "queued",
                        KnowledgeBaseIngestionJob.available_at <= now,
                    ),
                    and_(
                        KnowledgeBaseIngestionJob.status == "running",
                        KnowledgeBaseIngestionJob.lease_expires_at <= now,
                    ),
                )
            )
            .order_by(
                KnowledgeBaseIngestionJob.available_at,
                KnowledgeBaseIngestionJob.created_at,
            )
            .limit(1)
            .with_for_update(skip_locked=True)
            .execution_options(populate_existing=True)
        ).first()
        if job is None:
            session.rollback()
            return None

        # Lock order: ingestion job -> textbook -> index state.
        textbook = lock_textbook_for_update(session, job.textbook_id)
        block_reason = textbook_ingestion_block_reason(textbook)
        if block_reason is not None:
            mark_ingestion_job_failed_without_textbook_mutation(
                session, job, block_reason, now
            )
            continue
        assert textbook is not None
        if job.attempt_count >= job.max_attempts:
            _mark_exhausted_job_failed(session, job, textbook, now)
            continue

        job.status = "running"
        job.attempt_count += 1
        job.worker_id = worker_id
        job.started_at = now
        job.finished_at = None
        job.lease_expires_at = now + LEASE_DURATION
        job.updated_at = now
        job.error_message = ""
        textbook.ingestion_status = "processing"
        textbook.ingestion_error_message = ""
        session.add(textbook)
        session.add(job)
        session.commit()
        session.refresh(job)
        return job


def run_worker(poll_seconds: float) -> None:
    worker_id = f"worker-{uuid.uuid4().hex}"
    indexer = _SectionIndexer(embedding_client_from_env(), worker_id)
    while True:
        with Session(get_engine()) as session:
            _record_worker_heartbeat_safely(session, worker_id)
            job = claim_next_ingestion_job(
                session, worker_id, datetime.now(timezone.utc)
            )
            if job is not None:
                logger.info(
                    "ingestion_job_claimed",
                    extra={"job_id": job.job_id, "request_id": job.request_id},
                )
                try:
                    process_claimed_ingestion_job(session, job)
                except IngestionJobOwnershipLost:
                    logger.warning(
                        "ingestion_job_ownership_lost",
                        extra={"job_id": job.job_id, "request_id": job.request_id},
                    )
                continue
            if indexer.run_once(session):
                continue
        time.sleep(poll_seconds)


class _SectionIndexer:
    """Builds missing section indexes between ingestion jobs, one textbook a time."""

    def __init__(
        self,
        client: EmbeddingClient | None,
        worker_id: str,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._client = client
        self._worker_id = worker_id
        self._clock = clock
        self._not_before = float("-inf")

    def run_once(self, session: Session) -> bool:
        """Whether a textbook was completed and another may be waiting."""
        if self._clock() < self._not_before:
            return False
        try:
            outcome = refresh_next_textbook(
                session, self._client, lambda: self._beat(session)
            )
        except Exception:
            session.rollback()
            logger.exception("section_index_refresh_failed")
            outcome = "retry"
        if outcome == "retry":
            self._not_before = self._clock() + INDEX_RETRY_SECONDS
        return outcome == "indexed"

    def _beat(self, session: Session) -> None:
        """A long textbook must not make the worker look dead."""
        _record_worker_heartbeat_safely(session, self._worker_id)


def process_claimed_ingestion_job(
    session: Session,
    job: KnowledgeBaseIngestionJob,
) -> KnowledgeBaseIngestionJob:
    bind = session.get_bind()
    engine = bind.engine if isinstance(bind, Connection) else bind
    heartbeat = _LeaseHeartbeat(engine, job, LEASE_DURATION)
    heartbeat.start()
    try:
        return run_claimed_textbook_source_ingestion(session, job)
    finally:
        heartbeat.stop()


def renew_ingestion_job_lease(
    session: Session,
    job_id: str,
    worker_id: str,
    attempt_count: int,
    now: datetime,
    lease_duration: timedelta,
) -> bool:
    job = session.exec(
        select(KnowledgeBaseIngestionJob)
        .where(
            KnowledgeBaseIngestionJob.job_id == job_id,
            KnowledgeBaseIngestionJob.status == "running",
            KnowledgeBaseIngestionJob.worker_id == worker_id,
            KnowledgeBaseIngestionJob.attempt_count == attempt_count,
            KnowledgeBaseIngestionJob.lease_expires_at > now,
        )
        .with_for_update()
    ).first()
    if job is None:
        session.rollback()
        return False
    job.lease_expires_at = now + lease_duration
    job.updated_at = now
    session.add(job)
    session.commit()
    return True


class _LeaseHeartbeat:
    def __init__(
        self,
        engine: Engine,
        job: KnowledgeBaseIngestionJob,
        lease_duration: timedelta,
    ) -> None:
        if job.worker_id is None:
            raise RuntimeError("ingestion worker ownership missing")
        self._engine = engine
        self._job_id = job.job_id
        self._worker_id = job.worker_id
        self._attempt_count = job.attempt_count
        self._lease_duration = lease_duration
        self._stop_event = threading.Event()
        self._thread = threading.Thread(
            target=self._run,
            name=f"ingestion-heartbeat-{job.job_id}",
            daemon=True,
        )

    def start(self) -> None:
        self._thread.start()

    def stop(self) -> None:
        self._stop_event.set()
        self._thread.join()

    def _run(self) -> None:
        interval_seconds = max(self._lease_duration.total_seconds() / 3, 0.01)
        while not self._stop_event.wait(interval_seconds):
            try:
                with Session(self._engine) as session:
                    renewed = renew_ingestion_job_lease(
                        session,
                        self._job_id,
                        self._worker_id,
                        self._attempt_count,
                        datetime.now(timezone.utc),
                        self._lease_duration,
                    )
                    _record_worker_heartbeat_safely(session, self._worker_id)
                if not renewed:
                    return
            except Exception:
                logger.exception(
                    "ingestion_job_lease_renewal_failed",
                    extra={"job_id": self._job_id},
                )
                return


def _record_worker_heartbeat_safely(session: Session, worker_id: str) -> None:
    try:
        record_worker_heartbeat(session, worker_id, datetime.now(timezone.utc))
    except Exception:
        logger.exception(
            "knowledge_base_worker_heartbeat_write_failed",
            extra={"worker_id": worker_id},
        )


def _mark_exhausted_job_failed(
    session: Session,
    job: KnowledgeBaseIngestionJob,
    textbook: Textbook,
    now: datetime,
) -> None:
    message = "教材整理任务已达到最大尝试次数。"
    job.status = "failed"
    job.finished_at = now
    job.lease_expires_at = None
    job.updated_at = now
    job.error_message = message
    textbook.ingestion_status = "failed"
    textbook.ingestion_error_message = message
    session.add(textbook)
    session.add(job)
    session.commit()
