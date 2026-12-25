"""Text embeddings from any server with an OpenAI-compatible ``/v1/embeddings``."""

from __future__ import annotations

import os
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass

import httpx

BATCH_SIZE = 16
QUERY_TIMEOUT_SECONDS = 3.0
PASSAGE_TIMEOUT_SECONDS = 60.0
"""Per batch. The worker beats only between batches, so this stays well under
``WORKER_HEARTBEAT_MAX_AGE``."""


class EmbeddingUnavailable(RuntimeError):
    """The server is down, slow, or not the configured model."""


@dataclass(frozen=True)
class EmbeddingSettings:
    base_url: str
    model_id: str
    """Identifies model, file and quantization. Vectors of different ids never mix."""
    dimensions: int
    query_prefix: str
    passage_prefix: str


def load_embedding_settings(
    environ: Mapping[str, str] | None = None,
) -> EmbeddingSettings | None:
    """``None`` when no embedding server is configured: search is then full text."""
    values = os.environ if environ is None else environ
    base_url = values.get("EMBEDDING_BASE_URL", "").strip().rstrip("/")
    if not base_url:
        return None
    model_id = values.get("EMBEDDING_MODEL_ID", "").strip()
    if not model_id:
        raise RuntimeError(
            "配置了 EMBEDDING_BASE_URL 时必须同时配置 EMBEDDING_MODEL_ID"
        )
    return EmbeddingSettings(
        base_url=base_url,
        model_id=model_id,
        dimensions=int(values.get("EMBEDDING_DIMENSIONS", "1024")),
        # A prefix may end in a line break, written as \n in an env file.
        query_prefix=values.get("EMBEDDING_QUERY_PREFIX", "").replace("\\n", "\n"),
        passage_prefix=values.get("EMBEDDING_PASSAGE_PREFIX", ""),
    )


def embedding_client_from_env() -> EmbeddingClient | None:
    settings = load_embedding_settings()
    return EmbeddingClient(settings) if settings else None


class EmbeddingClient:
    def __init__(
        self,
        settings: EmbeddingSettings,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self.settings = settings
        self._http = httpx.Client(base_url=settings.base_url, transport=transport)

    def embed_query(self, query: str) -> list[float]:
        text = self.settings.query_prefix + query
        return self._embed([text], QUERY_TIMEOUT_SECONDS)[0]

    def embed_passages(
        self, passages: Sequence[str], on_batch: Callable[[], None] = lambda: None
    ) -> list[list[float]]:
        """``on_batch`` runs after each batch: a whole textbook takes minutes."""
        vectors: list[list[float]] = []
        for start in range(0, len(passages), BATCH_SIZE):
            batch = passages[start : start + BATCH_SIZE]
            texts = [self.settings.passage_prefix + text for text in batch]
            vectors += self._embed(texts, PASSAGE_TIMEOUT_SECONDS)
            on_batch()
        return vectors

    def _embed(self, texts: list[str], timeout: float) -> list[list[float]]:
        body = {"model": self.settings.model_id, "input": texts}
        try:
            response = self._http.post("/v1/embeddings", json=body, timeout=timeout)
            response.raise_for_status()
            rows = sorted(response.json()["data"], key=lambda row: row["index"])
            vectors = [row["embedding"] for row in rows]
        except (httpx.HTTPError, ValueError, KeyError, TypeError) as error:
            raise EmbeddingUnavailable(type(error).__name__) from error
        expected = self.settings.dimensions
        if len(vectors) != len(texts) or any(len(v) != expected for v in vectors):
            raise EmbeddingUnavailable("向量数量或维度与配置不一致")
        return vectors
