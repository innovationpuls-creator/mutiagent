"""Per-chapter generation lease, held in memory by the gateway run that generates it.

The gateway renews the lease every 30 seconds while the run is alive. A run that
dies (gateway crash or redeploy) stops renewing, so the chapter frees itself after
``LEASE_TTL_SECONDS`` instead of staying locked. Renew and release must present the
lease id handed out at start, so a stale run can never touch a newer run's lease.
"""

from __future__ import annotations

import time
import uuid
from dataclasses import dataclass, field, replace
from threading import Lock

# Four missed renewals (every 30s) before a silent run is considered gone.
LEASE_TTL_SECONDS = 120

BUSY_MESSAGE = (
    "这一章正在生成中，请等它完成后再试；如果生成意外中断，约 2 分钟后可以重新发起。"
)


@dataclass(frozen=True)
class CourseGenerationStatus:
    user_uid: str
    course_node_id: str
    chapter_section_id: str
    message: str
    lease_id: str = field(default_factory=lambda: uuid.uuid4().hex)
    renewed_at: float = field(default_factory=time.monotonic)

    def expired(self, now: float) -> bool:
        return now - self.renewed_at >= LEASE_TTL_SECONDS


_LOCK = Lock()
_RUNNING: dict[tuple[str, str, str], CourseGenerationStatus] = {}


def start_course_generation(
    user_uid: str, course_node_id: str, chapter_section_id: str
) -> CourseGenerationStatus:
    """Take the chapter lease; raises ``ValueError`` while a live run holds it."""
    key = (user_uid, course_node_id, chapter_section_id)
    status = CourseGenerationStatus(
        user_uid=user_uid,
        course_node_id=course_node_id,
        chapter_section_id=chapter_section_id,
        message="AI 正在生成本章教学内容。",
    )
    with _LOCK:
        running = _RUNNING.get(key)
        if running is not None and not running.expired(time.monotonic()):
            raise ValueError(BUSY_MESSAGE)
        _RUNNING[key] = status
    return status


def renew_course_generation(
    user_uid: str, course_node_id: str, chapter_section_id: str, lease_id: str
) -> bool:
    """Keep this run's lease alive; ``False`` only when another live run holds it.

    A free chapter (no lease, or an expired one) is taken back under the same id:
    a backend restart forgets every lease, and that must not stop healthy runs.
    """
    key = (user_uid, course_node_id, chapter_section_id)
    now = time.monotonic()
    with _LOCK:
        running = _RUNNING.get(key)
        if running is not None and running.lease_id == lease_id:
            _RUNNING[key] = replace(running, renewed_at=now)
            return True
        if running is not None and not running.expired(now):
            return False
        _RUNNING[key] = CourseGenerationStatus(
            user_uid=user_uid,
            course_node_id=course_node_id,
            chapter_section_id=chapter_section_id,
            message="AI 正在生成本章教学内容。",
            lease_id=lease_id,
            renewed_at=now,
        )
    return True


def finish_course_generation(
    user_uid: str, course_node_id: str, chapter_section_id: str, lease_id: str
) -> bool:
    """Release the lease if it is still this run's; ``False`` when it was not."""
    key = (user_uid, course_node_id, chapter_section_id)
    with _LOCK:
        running = _RUNNING.get(key)
        if running is None or running.lease_id != lease_id:
            return False
        del _RUNNING[key]
    return True


def get_course_generation_status(
    user_uid: str, course_node_id: str
) -> CourseGenerationStatus | None:
    """The live run of a course, if any; expired leases do not count as running."""
    now = time.monotonic()
    with _LOCK:
        for (running_user, running_course, _chapter), status in _RUNNING.items():
            if (
                running_user == user_uid
                and running_course == course_node_id
                and not status.expired(now)
            ):
                return status
    return None
