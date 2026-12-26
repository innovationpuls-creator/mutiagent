"""Loopback HTTP server the agent evaluation in ``ai-gateway/evals`` reads from.

Serves the product's internal API unchanged. The database session is read-only, so
the write routes of the internal API fail. The first line of output is JSON with the
URL and a fingerprint of the search index.
"""

from __future__ import annotations

import json
import os
import socket
from hashlib import sha256

import uvicorn
from fastapi import FastAPI
from sqlalchemy.engine import Engine
from sqlmodel import Session, select

from app.api.internal import create_internal_router
from app.models import TextbookIndexState, TextbookSectionIndex
from app.services.embedding_client import embedding_client_from_env
from benchmarks.section_retrieval.corpus import (
    load_sections,
    read_only_engine,
    verify_corpus,
)


def index_fingerprint(engine: Engine) -> dict:
    """What search answers from: chunk texts, vectors and the model that made them."""
    digest = sha256()
    with Session(engine) as session:
        chunks = session.exec(
            select(TextbookSectionIndex).order_by(
                TextbookSectionIndex.textbook_id,
                TextbookSectionIndex.section_id,
                TextbookSectionIndex.chunk_index,
            )
        ).all()
        for chunk in chunks:
            row = (chunk.textbook_id, chunk.section_id, chunk.chunk_index)
            digest.update(json.dumps([*row, chunk.content, chunk.embedding]).encode())
        states = session.exec(select(TextbookIndexState)).all()
        built_with = sorted({(s.index_version, s.embedding_model) for s in states})
    return {
        "chunks": len(chunks),
        "chunks_sha256": digest.hexdigest(),
        "built_with": built_with,
    }


def main() -> None:
    # No .env fallback: the database must be named explicitly for every evaluation.
    engine = read_only_engine(os.environ["DATABASE_URL"])
    with Session(engine) as session:
        verify_corpus(load_sections(session))
    embedding = embedding_client_from_env()
    if embedding is None:
        raise SystemExit("没有配置嵌入服务（EMBEDDING_*），搜索组无法评测")
    app = FastAPI()
    token = os.environ["EVAL_INTERNAL_TOKEN"]
    app.include_router(create_internal_router(engine, token, embedding))
    index = {
        **index_fingerprint(engine),
        "query_model": embedding.settings.model_id,
        "query_prefix_sha256": sha256(
            embedding.settings.query_prefix.encode()
        ).hexdigest(),
    }
    with socket.create_server(("127.0.0.1", 0)) as listener:
        url = f"http://127.0.0.1:{listener.getsockname()[1]}"
        print(json.dumps({"url": url, "index": index}), flush=True)
        config = uvicorn.Config(app, log_level="warning")
        uvicorn.Server(config).run(sockets=[listener])


if __name__ == "__main__":
    main()
