from __future__ import annotations

import uuid
from pathlib import Path

import pytest
import sqlalchemy
from sqlalchemy import text

from tests import postgres as pg_test_support
from tests.postgres import (
    SCHEMA_MARKER_PREFIX,
    SCHEMA_PREFIX,
    cleanup_orphaned_test_schemas,
    cleanup_registered_test_schemas,
    is_owned_pytest_schema,
    postgresql_test_url,
    resolve_test_database_url,
)


def test_resolve_test_database_url_prefers_explicit_test_database_url() -> None:
    resolved = resolve_test_database_url(
        {
            "TEST_DATABASE_URL": "postgresql://ci:ci@localhost:5432/ci_scratch",
            "DATABASE_URL": "postgresql://user:pass@localhost:5432/mutiagent",
        }
    )

    assert resolved == "postgresql://ci:ci@localhost:5432/ci_scratch"


def test_resolve_test_database_url_accepts_database_url_ending_with_test() -> None:
    resolved = resolve_test_database_url(
        {"DATABASE_URL": "postgresql://user:pass@localhost:5432/onetree_local_test"}
    )

    assert resolved == "postgresql://user:pass@localhost:5432/onetree_local_test"


@pytest.mark.parametrize(
    "env",
    [
        {},
        {"TEST_DATABASE_URL": "   "},
        {"DATABASE_URL": "postgresql://user:pass@localhost:5432/mutiagent"},
        {"DATABASE_URL": "postgresql://user:pass@localhost:5432/dom_dev"},
        {"DATABASE_URL": "postgresql://user:pass@localhost:5432/test_db"},
        {"TEST_DATABASE_URL": "postgresql://user:pass@localhost:5432/"},
    ],
)
def test_resolve_test_database_url_rejects_unsafe_or_missing_urls(
    env: dict[str, str],
) -> None:
    with pytest.raises(RuntimeError):
        resolve_test_database_url(env)


def test_postgresql_test_url_refuses_non_test_database_without_ddl(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    engine_called = False

    def fail_create_engine(*_args, **_kwargs):
        nonlocal engine_called
        engine_called = True
        raise AssertionError("create_engine must not be called for unsafe DATABASE_URL")

    monkeypatch.delenv("TEST_DATABASE_URL", raising=False)
    monkeypatch.setenv(
        "DATABASE_URL", "postgresql://user:pass@localhost:5432/mutiagent"
    )
    monkeypatch.setattr(sqlalchemy, "create_engine", fail_create_engine)

    with pytest.raises(RuntimeError, match="mutiagent"):
        postgresql_test_url(tmp_path, "guard-check")

    assert engine_called is False


def test_schema_ownership_matcher_rejects_decoy_and_foreign_schemas() -> None:
    run_id = "abc123def456"
    other_run_id = "999888777666"
    owned_name = f"{SCHEMA_PREFIX}{run_id}_sample_12345678"
    other_name = f"{SCHEMA_PREFIX}{other_run_id}_sample_87654321"
    owned_comment = f"{SCHEMA_MARKER_PREFIX}{run_id}"
    other_comment = f"{SCHEMA_MARKER_PREFIX}{other_run_id}"

    assert is_owned_pytest_schema(owned_name, owned_comment, run_id=run_id) is True
    assert is_owned_pytest_schema(owned_name, owned_comment) is True

    # Decoy schemas using the old test_ prefix must never match, even with a comment.
    assert is_owned_pytest_schema("test_keepme", None) is False
    assert is_owned_pytest_schema("test_keepme", owned_comment, run_id=run_id) is False
    assert is_owned_pytest_schema("testXkeepme", owned_comment) is False

    # Missing, unrelated, or mismatched comments must be rejected.
    assert is_owned_pytest_schema(owned_name, None, run_id=run_id) is False
    assert is_owned_pytest_schema(owned_name, "manual-schema", run_id=run_id) is False
    assert is_owned_pytest_schema(owned_name, other_comment, run_id=run_id) is False
    assert is_owned_pytest_schema(owned_name, other_comment) is False

    # Other runs' live schemas must not match a run-scoped cleanup.
    assert is_owned_pytest_schema(other_name, other_comment, run_id=run_id) is False
    assert is_owned_pytest_schema(other_name, owned_comment, run_id=run_id) is False


def test_schema_name_respects_postgres_identifier_limit() -> None:
    name = pg_test_support._schema_name(
        "test_knowledge_base_textbook_lifecycle_with_a_very_long_name",
        run_id="abcdef123456",
    )

    assert name.startswith(f"{SCHEMA_PREFIX}abcdef123456_")
    assert len(name) <= 63
    assert pg_test_support.SCHEMA_NAME_PATTERN.fullmatch(name)


def test_cleanup_registered_test_schemas_drops_created_schemas(tmp_path: Path) -> None:
    first_url = postgresql_test_url(tmp_path, "cleanup-first")
    second_url = postgresql_test_url(tmp_path, "cleanup-second")
    first_schema = _schema_name(first_url)
    second_schema = _schema_name(second_url)

    assert first_schema.startswith(f"{SCHEMA_PREFIX}{pg_test_support.RUN_ID}_")
    assert second_schema.startswith(f"{SCHEMA_PREFIX}{pg_test_support.RUN_ID}_")

    cleanup_registered_test_schemas()

    remaining_schemas = _existing_schemas(first_url, {first_schema, second_schema})
    assert remaining_schemas == set()


def test_cleanup_preserves_decoy_and_other_run_schemas(tmp_path: Path) -> None:
    base_url = resolve_test_database_url()
    decoy_schema = f"test_keepme_{uuid.uuid4().hex[:8]}"
    other_run_id = uuid.uuid4().hex[:12]
    other_schema = f"{SCHEMA_PREFIX}{other_run_id}_peer_{uuid.uuid4().hex[:8]}"
    other_comment = f"{SCHEMA_MARKER_PREFIX}{other_run_id}"

    engine = sqlalchemy.create_engine(base_url)
    try:
        with engine.begin() as connection:
            connection.execute(text(f'CREATE SCHEMA "{decoy_schema}"'))
            connection.execute(text(f'CREATE SCHEMA "{other_schema}"'))
            connection.execute(
                text(f"COMMENT ON SCHEMA \"{other_schema}\" IS '{other_comment}'")
            )

        own_url = postgresql_test_url(tmp_path, "own-schema")
        own_schema = _schema_name(own_url)

        cleanup_registered_test_schemas()
        cleanup_orphaned_test_schemas()

        remaining = _existing_schemas(
            base_url, {decoy_schema, other_schema, own_schema}
        )
        assert remaining == {decoy_schema, other_schema}

        # Explicit cleanup targeting the other run_id removes only its schema.
        cleanup_orphaned_test_schemas(run_id=other_run_id)
        assert _existing_schemas(base_url, {decoy_schema, other_schema}) == {
            decoy_schema
        }
    finally:
        with engine.begin() as connection:
            connection.execute(text(f'DROP SCHEMA IF EXISTS "{decoy_schema}" CASCADE'))
            connection.execute(text(f'DROP SCHEMA IF EXISTS "{other_schema}" CASCADE'))
        engine.dispose()


def _existing_schemas(database_url: str, schema_names: set[str]) -> set[str]:
    engine = sqlalchemy.create_engine(database_url)
    try:
        with engine.connect() as connection:
            return {
                row[0]
                for row in connection.execute(
                    text(
                        "SELECT schema_name FROM information_schema.schemata "
                        "WHERE schema_name = ANY(:schema_names)"
                    ),
                    {"schema_names": sorted(schema_names)},
                )
            }
    finally:
        engine.dispose()


def _schema_name(database_url: str) -> str:
    options = sqlalchemy.engine.make_url(database_url).query["options"]
    return options.removeprefix("-c search_path=")
