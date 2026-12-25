"""Add the search index of textbook sections.

The index is derived data, so ``upgrade`` drops tables that are already there and
the worker fills them again. They can exist before this revision runs: ``init_db``
runs ``create_all`` on a development start (so does the baseline revision), and
``pg_restore --clean`` only drops what the older backup knows, which leaves newer
tables behind after a rollback.
"""

import logging

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import ARRAY, TSVECTOR

revision = "0010_textbook_section_index"
down_revision = "0009_kb_job_triggered_by"
branch_labels = None
depends_on = None

logger = logging.getLogger("alembic.runtime.migration")


def upgrade() -> None:
    _drop_tables()
    op.create_table(
        "textbooksectionindex",
        sa.Column("textbook_id", sa.String(length=64), primary_key=True),
        sa.Column("section_id", sa.String(length=128), primary_key=True),
        sa.Column("chunk_index", sa.Integer(), primary_key=True, autoincrement=False),
        sa.Column("back_matter", sa.Boolean(), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("embedding", ARRAY(sa.REAL()), nullable=True),
        sa.Column(
            "search_vector",
            TSVECTOR(),
            sa.Computed("to_tsvector('english'::regconfig, content)", persisted=True),
            nullable=True,
        ),
    )
    op.create_index(
        "ix_textbooksectionindex_search_vector",
        "textbooksectionindex",
        ["search_vector"],
        postgresql_using="gin",
    )
    op.create_table(
        "textbookindexstate",
        sa.Column("textbook_id", sa.String(length=64), primary_key=True),
        sa.Column("index_version", sa.Integer(), nullable=False),
        sa.Column("embedding_model", sa.String(length=128), nullable=False),
        sa.Column("attempted_at", sa.DateTime(), nullable=False),
    )
    _create_extension_if_possible()


def downgrade() -> None:
    # The extension stays: other objects may use it, and it is harmless.
    _drop_tables()


def _drop_tables() -> None:
    op.execute("DROP TABLE IF EXISTS textbookindexstate")
    op.execute("DROP TABLE IF EXISTS textbooksectionindex")


def _create_extension_if_possible() -> None:
    """Without pgvector the search falls back to full text, so never fail here."""
    connection = op.get_bind()
    status = connection.execute(
        sa.text(
            "SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector'),"
            " EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'vector'),"
            " (SELECT rolsuper FROM pg_roles WHERE rolname = current_user)"
        )
    ).one()
    installed, available, superuser = status
    if installed:
        return
    if available and superuser:
        # Without a schema it lands in the first one on the search_path.
        op.execute("CREATE EXTENSION IF NOT EXISTS vector SCHEMA public")
    else:
        logger.warning(
            "pgvector is not installed (available=%s, superuser=%s); "
            "section search will use full text",
            available,
            superuser,
        )
