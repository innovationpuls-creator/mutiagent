from __future__ import annotations

import pytest

from tests.postgres import cleanup_registered_test_schemas


@pytest.fixture(autouse=True)
def cleanup_registered_postgres_test_schemas() -> None:
    yield
    cleanup_registered_test_schemas()
