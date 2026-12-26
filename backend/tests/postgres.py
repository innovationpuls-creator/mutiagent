from __future__ import annotations

import os
import re
import uuid
from collections.abc import Mapping
from pathlib import Path

import sqlalchemy
from sqlalchemy import text
from sqlalchemy.engine import make_url

SCHEMA_PREFIX = "onetree_pytest_"
SCHEMA_MARKER_PREFIX = "onetree-pytest:"
SCHEMA_NAME_PATTERN = re.compile(r"^onetree_pytest_[a-z0-9_]+$")
SCHEMA_MARKER_PATTERN = re.compile(r"^onetree-pytest:([a-z0-9]+)$")
RUN_ID = uuid.uuid4().hex[:12]

_POSTGRES_IDENTIFIER_LIMIT = 63
_SCHEMA_SUFFIX_LENGTH = 8
_RUN_ID_PATTERN = re.compile(r"^[a-z0-9]+$")

_schema_by_key: dict[tuple[str, str], str] = {}
_owned_schemas: dict[str, tuple[str, str]] = {}


def resolve_test_database_url(environ: Mapping[str, str] | None = None) -> str:
    env = os.environ if environ is None else environ
    explicit = (env.get("TEST_DATABASE_URL") or "").strip()
    if explicit:
        url = make_url(explicit)
        if not (url.database or "").strip():
            raise RuntimeError(
                "Refusing to run PostgreSQL tests: TEST_DATABASE_URL must specify a "
                "database name."
            )
        return explicit

    fallback = (env.get("DATABASE_URL") or "").strip()
    if not fallback:
        raise RuntimeError(
            "Refusing to run PostgreSQL tests: set TEST_DATABASE_URL to a dedicated "
            "test database URL, or set DATABASE_URL to a database whose name ends "
            "with '_test'."
        )

    url = make_url(fallback)
    database_name = (url.database or "").strip()
    if not database_name.endswith("_test"):
        raise RuntimeError(
            f"Refusing to run PostgreSQL tests against database {database_name!r}: "
            "set TEST_DATABASE_URL explicitly or point DATABASE_URL at a database "
            "whose name ends with '_test'."
        )
    return fallback


def is_owned_pytest_schema(
    schema_name: str,
    comment: str | None,
    *,
    run_id: str | None = None,
) -> bool:
    if not SCHEMA_NAME_PATTERN.fullmatch(schema_name):
        return False
    if comment is None:
        return False
    if run_id is not None:
        if not _RUN_ID_PATTERN.fullmatch(run_id):
            return False
        expected_comment = f"{SCHEMA_MARKER_PREFIX}{run_id}"
        return comment == expected_comment and schema_name.startswith(
            f"{SCHEMA_PREFIX}{run_id}_"
        )
    match = SCHEMA_MARKER_PATTERN.fullmatch(comment)
    if match is None:
        return False
    marker_run_id = match.group(1)
    return schema_name.startswith(f"{SCHEMA_PREFIX}{marker_run_id}_")


def postgresql_test_url(tmp_path: Path, database_name: str) -> str:
    key = (str(tmp_path), database_name)
    if key in _schema_by_key:
        schema_name = _schema_by_key[key]
        base_url_str = _owned_schemas[schema_name][0]
    else:
        base_url_str = resolve_test_database_url()
        schema_name = _schema_name(database_name, run_id=RUN_ID)
        comment = _schema_comment(RUN_ID)
        engine = sqlalchemy.create_engine(base_url_str)
        try:
            with engine.begin() as conn:
                conn.execute(text(f'CREATE SCHEMA "{schema_name}"'))
                conn.execute(
                    text(f"COMMENT ON SCHEMA \"{schema_name}\" IS '{comment}'")
                )
        finally:
            engine.dispose()
        _schema_by_key[key] = schema_name
        _owned_schemas[schema_name] = (base_url_str, RUN_ID)

    base_url = make_url(base_url_str)
    query = dict(base_url.query)
    query["options"] = f"-c search_path={schema_name}"
    return base_url.set(query=query).render_as_string(hide_password=False)


def cleanup_registered_test_schemas() -> None:
    if not _owned_schemas:
        return
    entries = dict(_owned_schemas)
    _schema_by_key.clear()
    _owned_schemas.clear()
    _drop_owned_schemas(entries)


def cleanup_orphaned_test_schemas(*, run_id: str | None = RUN_ID) -> None:
    """Explicit manual cleanup for schemas carrying the OneTree pytest marker.

    Never called automatically by conftest.py. Defaults to the current process's
    RUN_ID so concurrent pytest runs cannot drop each other's live schemas.
    """
    base_url_str = resolve_test_database_url()
    if run_id is not None and not _RUN_ID_PATTERN.fullmatch(run_id):
        raise ValueError(f"Invalid pytest run_id: {run_id!r}")
    engine = sqlalchemy.create_engine(base_url_str)
    try:
        with engine.connect() as connection:
            rows = connection.execute(
                text(
                    "SELECT n.nspname, "
                    "pg_catalog.obj_description(n.oid, 'pg_namespace') "
                    "FROM pg_catalog.pg_namespace n "
                    "WHERE n.nspname ~ '^onetree_pytest_[a-z0-9_]+$' "
                    "AND pg_catalog.obj_description(n.oid, 'pg_namespace') IS NOT NULL"
                )
            ).all()
    finally:
        engine.dispose()
    entries = {
        schema_name: (
            base_url_str,
            run_id or comment.removeprefix(SCHEMA_MARKER_PREFIX),
        )
        for schema_name, comment in rows
        if is_owned_pytest_schema(schema_name, comment, run_id=run_id)
    }
    _drop_owned_schemas(entries)


def _drop_owned_schemas(entries: Mapping[str, tuple[str, str]]) -> None:
    for schema_name in sorted(entries):
        base_url_str, run_id = entries[schema_name]
        if not SCHEMA_NAME_PATTERN.fullmatch(schema_name):
            continue
        if not _RUN_ID_PATTERN.fullmatch(run_id):
            continue
        engine = sqlalchemy.create_engine(base_url_str)
        try:
            with engine.begin() as connection:
                comment = connection.execute(
                    text(
                        "SELECT pg_catalog.obj_description(n.oid, 'pg_namespace') "
                        "FROM pg_catalog.pg_namespace n "
                        "WHERE n.nspname = :schema_name"
                    ),
                    {"schema_name": schema_name},
                ).scalar_one_or_none()
                if not is_owned_pytest_schema(schema_name, comment, run_id=run_id):
                    continue
                connection.execute(
                    text(f'DROP SCHEMA IF EXISTS "{schema_name}" CASCADE')
                )
        finally:
            engine.dispose()


def _schema_comment(run_id: str) -> str:
    if not _RUN_ID_PATTERN.fullmatch(run_id):
        raise ValueError(f"Invalid pytest run_id: {run_id!r}")
    return f"{SCHEMA_MARKER_PREFIX}{run_id}"


def _schema_name(database_name: str, *, run_id: str = RUN_ID) -> str:
    if not _RUN_ID_PATTERN.fullmatch(run_id):
        raise ValueError(f"Invalid pytest run_id: {run_id!r}")
    normalized_name = re.sub(r"[^A-Za-z0-9_]+", "_", database_name).strip("_").lower()
    if not normalized_name:
        normalized_name = "test"
    fixed_length = len(SCHEMA_PREFIX) + len(run_id) + 1 + 1 + _SCHEMA_SUFFIX_LENGTH
    max_name_length = _POSTGRES_IDENTIFIER_LIMIT - fixed_length
    normalized_name = normalized_name[:max_name_length].rstrip("_") or "test"
    return (
        f"{SCHEMA_PREFIX}{run_id}_{normalized_name}_"
        f"{uuid.uuid4().hex[:_SCHEMA_SUFFIX_LENGTH]}"
    )
