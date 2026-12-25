"""Tiered reading, the section index, search and how search degrades."""

from __future__ import annotations

import json
import math
import os
import threading
from collections.abc import Callable, Iterator
from concurrent.futures import ThreadPoolExecutor, wait
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.engine import Engine
from sqlmodel import Session, SQLModel, create_engine, select

from app.api.internal import create_internal_router
from app.api.knowledge_base import _delete_draft_textbook
from app.models import (
    KnowledgeBaseIngestionJob,
    Textbook,
    TextbookIndexState,
    TextbookSectionContent,
    TextbookSectionIndex,
    WorkerHeartbeat,
)
from app.services import knowledge_base_service as kb_service
from app.services import section_index_service as index_service
from app.services.document_parser_service import extract_outline_from_markdown
from app.services.embedding_client import (
    EmbeddingClient,
    EmbeddingSettings,
    EmbeddingUnavailable,
    load_embedding_settings,
)
from app.services.knowledge_base_service import (
    create_knowledge_base_ingestion_job,
    outline_summary,
    publish_textbook,
    queue_textbook_source_ingestion_for_textbook,
    upsert_structured_textbook,
)
from app.services.section_index_text import (
    build_chapters,
    is_back_matter,
    plain_text,
    split_chunks,
)
from app.services.section_search_service import search_sections
from app.workers import knowledge_base_worker as worker
from app.workers.knowledge_base_worker import _SectionIndexer
from tests.fixtures.knowledge_base import enabled_source, textbook
from tests.postgres import postgresql_test_url

CONTRACT = json.loads(
    (
        Path(__file__).resolve().parents[2] / "contracts/internal/textbook-tools.json"
    ).read_text("utf8")
)

SECTIONS = [
    ("s0", "Preface", "Welcome to the book."),
    ("s1", "1.1 Queues", "A queue serves the first element first."),
    ("s2", "1.2 Stacks", "A stack serves the last element first."),
    ("s3", "Footnotes", "A stack stack stack note."),
    ("s4", "8.5 seconds, and they are slow", "Prose mistaken for a heading."),
    ("s5", "2.1 Trees", "A tree has a root. " * 200),
]
WORDS = ("queue", "stack", "tree", "welcome")


class FakeEmbeddings:
    """Counts words, so that similar texts really have similar vectors."""

    def __init__(self) -> None:
        self.down = False
        self.refused = ""
        self.spoiled = ""
        """Texts containing this get ``spoiled_vector``."""
        self.spoiled_vector: object = None
        self.on_request: Callable[[], None] = lambda: None
        self.inputs: list[str] = []

    def client(self, model_id: str = "fake@1") -> EmbeddingClient:
        def answer(request: httpx.Request) -> httpx.Response:
            self.on_request()
            if self.down:
                raise httpx.ConnectError("down")
            texts = json.loads(request.content)["input"]
            if self.refused and any(self.refused in t for t in texts):
                return httpx.Response(500)
            self.inputs += texts
            rows = [
                {"index": n, "embedding": self._vector(t)} for n, t in enumerate(texts)
            ]
            # Not ``json=``, which refuses the NaN a broken server can send.
            return httpx.Response(200, content=json.dumps({"data": rows[::-1]}))

        settings = EmbeddingSettings("http://model", model_id, 4, "Q: ", "")
        return EmbeddingClient(settings, httpx.MockTransport(answer))

    def _vector(self, text: str) -> object:
        if self.spoiled and self.spoiled in text:
            return self.spoiled_vector
        return [text.lower().count(word) + 0.01 for word in WORDS]


@pytest.fixture
def engine(tmp_path: Path) -> Iterator[Engine]:
    engine = create_engine(postgresql_test_url(tmp_path, "section-search"))
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        _add_textbook(session, "tb", "published")
        _add_textbook(session, "tb-draft", "draft")
        session.commit()
    yield engine
    engine.dispose()


@pytest.fixture
def pgvector(engine: Engine) -> None:
    with engine.connect() as connection:
        found = "SELECT 1 FROM pg_extension WHERE extname = 'vector'"
        if connection.execute(text(found)).scalar() is None:
            # CI installs it, so a skip there would hide every vector test.
            give_up = pytest.fail if os.environ.get("CI") else pytest.skip
            give_up("数据库没有启用 pgvector")


def _add_textbook(session: Session, textbook_id: str, status: str) -> None:
    rows = [{"section_id": sid, "title": title} for sid, title, _ in SECTIONS]
    outline = {
        "chapters": [
            {"title": "Chapter 1 Lists"},
            {"title": "2. after which it stops."},
        ],
        "sections": rows,
    }
    session.add(
        Textbook(
            textbook_id=textbook_id,
            source_id="source",
            title="Structures",
            outline=outline,
            student_availability_status=status,
        )
    )
    for order, (section_id, title, content) in enumerate(SECTIONS):
        session.add(
            TextbookSectionContent(
                section_content_id=f"{textbook_id}-{section_id}",
                textbook_id=textbook_id,
                section_id=section_id,
                order_index=order,
                title=title,
                content_original=content,
                content_zh=content,
            )
        )


def _index(engine: Engine, client: EmbeddingClient | None) -> list[str]:
    outcomes = []
    with Session(engine) as session:
        while not outcomes or outcomes[-1] == "indexed":
            outcomes.append(index_service.refresh_next_textbook(session, client))
    return outcomes


def _search(engine: Engine, client: EmbeddingClient | None, query: str) -> dict:
    with Session(engine) as session:
        return search_sections(session, client, query)


def test_text_rules() -> None:
    markdown = (
        "# 2.2 Title\n\n![$ \\mathrm{add}(i)$](img1.png) and [text](x.html)\n"
        "**Next:** [2.4 Other](y.html)\n   **[Contents](Contents.html)**\nThe end"
    )
    assert plain_text(markdown) == "2.2 Title\n\nadd (i) and text\nThe end"
    assert is_back_matter("5.13 Exercises") and is_back_matter("Footnotes")
    assert not is_back_matter("2.3.1 Summary") and not is_back_matter("6.1 Indexing")
    long = "Sentence one is here. " * 300
    ranges = split_chunks(long)
    assert "".join(long[a:b] for a, b in ranges) == long
    assert max(b - a for a, b in ranges) <= 1800
    assert split_chunks("") == []


def test_chapters_ignore_prose_and_unnumbered_books_fall_back_to_runs() -> None:
    sections = [{"section_id": s, "title": title} for s, title, _ in SECTIONS]
    chapters = build_chapters(sections, {"chapters": [{"title": "Chapter 1 Lists"}]})
    assert [(c.number, c.title, c.section_ids) for c in chapters] == [
        (0, "", ("s0",)),
        (1, "Lists", ("s1", "s2", "s3", "s4")),
        (2, "", ("s5",)),
    ]
    plain = [{"section_id": str(n), "title": "Some title"} for n in range(70)]
    runs = build_chapters(plain, {})
    assert [len(c.section_ids) for c in runs] == [30, 30, 10]
    assert not any(c.numbered for c in runs)


def _chapters_of(markdown: str) -> list[tuple[int, str, list[str]]]:
    """Grouping of a book parsed the way ingestion parses it."""
    outline = extract_outline_from_markdown(markdown)
    rows = outline_summary(outline)
    titles = {row["section_id"]: row["title"] for row in rows}
    return [
        (c.number, c.title, [titles[section_id] for section_id in c.section_ids])
        for c in build_chapters(rows, outline)
    ]


def test_a_missing_first_section_does_not_merge_the_following_chapters() -> None:
    markdown = """
# Chapter 1 Lists
## 1.1 Arrays
# Chapter 2 Queues
## 2.1 Ring
## 2.2 Deque
# Chapter 3 Trees
## 3.2 Heaps
## 3.3 Tries
# Chapter 4 Graphs
## 4.1 Walks
"""
    expected = [
        (1, "Lists", ["1.1 Arrays"]),
        (2, "Queues", ["2.1 Ring", "2.2 Deque"]),
        (3, "Trees", ["3.2 Heaps", "3.3 Tries"]),
        (4, "Graphs", ["4.1 Walks"]),
    ]
    assert _chapters_of(markdown) == expected
    # The next numbered title is enough when no chapter heading was found.
    unheaded = "\n".join(x for x in markdown.splitlines() if "Chapter 3" not in x)
    assert _chapters_of(unheaded) == [
        *expected[:2],
        (3, "", ["3.2 Heaps", "3.3 Tries"]),
        expected[3],
    ]
    # Subsections of one section confirm each other too.
    nested = unheaded.replace("## 3.3 Tries", "## 3.2.1 Sifting")
    assert _chapters_of(nested)[2] == (3, "", ["3.2 Heaps", "3.2.1 Sifting"])


def test_a_chapter_without_numbered_sections_starts_at_its_heading() -> None:
    markdown = """
# Chapter 1 Lists
## 1.1 Arrays
# Chapter 2 History
## Early machines
## Later machines
# Chapter 3 Trees
## 3.1 Heaps
"""
    assert _chapters_of(markdown) == [
        (1, "Lists", ["1.1 Arrays"]),
        (2, "History", ["Early machines", "Later machines"]),
        (3, "Trees", ["3.1 Heaps"]),
    ]


def test_section_numbers_may_end_with_a_dot() -> None:
    markdown = """
# Lists
## 1.1. Arrays
## 1.2. Links
## 2.1. Heaps
"""
    assert _chapters_of(markdown) == [
        (1, "", ["1.1. Arrays", "1.2. Links"]),
        (2, "", ["2.1. Heaps"]),
    ]


def test_unnumbered_titles_are_grouped_by_their_chapter_headings() -> None:
    markdown = """
# Chapter 1 Lists
## Arrays
## Links
# Chapter 2 Trees
## Heaps
"""
    assert _chapters_of(markdown) == [
        (1, "Lists", ["Arrays", "Links"]),
        (2, "Trees", ["Heaps"]),
    ]


def test_prose_posing_as_a_chapter_or_section_opens_nothing() -> None:
    markdown = """
# Chapter 1 Lists
## 1.1 Arrays
7 Bytes are read
## Aside
## 1.2 Links
5 Copy the node
## 1.3 Skips
## 8.5 seconds, and they are slow
2 is larger than one.
## Remarks
## 1.4 Sorting
# Chapter 2 Trees
## 2.1 Heaps
"""
    assert [(number, titles) for number, _, titles in _chapters_of(markdown)] == [
        (
            1,
            [
                "1.1 Arrays",
                "Aside",
                "1.2 Links",
                "1.3 Skips",
                "8.5 seconds, and they are slow",
                "Remarks",
                "1.4 Sorting",
            ],
        ),
        (2, ["2.1 Heaps"]),
    ]


def _book_of(markdown: str) -> list[tuple[int, list[str]]]:
    return [(number, titles) for number, _, titles in _chapters_of(markdown)]


def test_a_bare_number_opens_no_chapter_without_numbered_sections() -> None:
    markdown = """
## 1.1 Arrays
2 Copy the node
## Aside
3 Free the node
## 1.2 Links
## 1.3 Skips
"""
    titles = ["1.1 Arrays", "Aside", "1.2 Links", "1.3 Skips"]
    assert _book_of(markdown) == [(1, titles)]
    # Nor when the numbered section under it belongs to another chapter.
    other = "## 1.1 Arrays\n2 Copy the node\n## Aside\n## 1.2 Links\n"
    assert _book_of(other) == [(1, ["1.1 Arrays", "Aside", "1.2 Links"])]
    higher = "## 1.1 Arrays\n2 Copy the node\n## Aside\n## 3.2 Heaps\n## 3.3 Tries\n"
    assert [number for number, _ in _book_of(higher)] == [1, 3]
    # Nor after the last numbered section of the book.
    last = "## 1.1 Arrays\n2 Copy the node\n## Aside\n"
    assert _book_of(last) == [(1, ["1.1 Arrays", "Aside"])]
    # A real chapter without numbered sections says that it is one.
    real = """
# 1 Lists
## 1.1 Arrays
# Chapter 2 History
## Early machines
# 3 Trees
## 3.1 Heaps
"""
    assert [number for number, _ in _book_of(real)] == [1, 2, 3]


def test_an_explicit_line_is_no_chapter_when_lower_numbers_follow() -> None:
    # A wrapped cross-reference, parted from 1.2 by another line like a heading.
    markdown = """
## 1.1 Arrays
Chapter 2 AVL trees are discussed later
## Aside
3 Free the node
## 1.2 Links
## 1.3 Skips
"""
    titles = ["1.1 Arrays", "Aside", "1.2 Links", "1.3 Skips"]
    assert _book_of(markdown) == [(1, titles)]


def test_a_bare_number_counts_when_its_own_sections_agree() -> None:
    # Nothing but the heading says that the single section 3.2 opens chapter 3.
    markdown = """
# 1 Lists
## 1.1 Arrays
# 3 Trees
## 3.2 Heaps
"""
    assert _chapters_of(markdown) == [
        (1, "Lists", ["1.1 Arrays"]),
        (3, "Trees", ["3.2 Heaps"]),
    ]
    # A later line in the explicit form does not rename that chapter.
    renamed = markdown + "Chapter 3 Shows Results\n## Aside\n"
    assert _chapters_of(renamed)[1][1] == "Trees"


@pytest.mark.parametrize(
    ("headings", "names"),
    [
        (("Chapter 1: Lists", "Chapter 2: Trees"), ("Lists", "Trees")),
        (("第1章：链表", "第2章：树"), ("链表", "树")),
    ],
    ids=["english", "chinese"],
)
def test_chapter_headings_may_use_a_colon(
    headings: tuple[str, str], names: tuple[str, str]
) -> None:
    markdown = f"""
# {headings[0]}
## Arrays
1 Allocate the node
## Allocation
2 Link the node
## Linking
# {headings[1]}
## Heaps
"""
    assert _chapters_of(markdown) == [
        (1, names[0], ["Arrays", "Allocation", "Linking"]),
        (2, names[1], ["Heaps"]),
    ]


def test_a_list_item_is_not_a_chapter_in_a_book_that_names_its_chapters() -> None:
    markdown = """
# Chapter 1 Lists
## Arrays
1 Allocate the node
## Allocation
2 Link the node
## Linking
# Chapter 2 Trees
## Heaps
"""
    assert _chapters_of(markdown) == [
        (1, "Lists", ["Arrays", "Allocation", "Linking"]),
        (2, "Trees", ["Heaps"]),
    ]


def test_arabic_chinese_chapter_headings_name_their_chapters() -> None:
    markdown = """
# 第1章 链表
## 数组
1 分配节点
## 说明
2 复制节点
## 连接
# 第 2 章 树
## 堆
3 第三步 复制节点
第3章 将介绍图。
## 遍历
"""
    assert _chapters_of(markdown) == [
        (1, "链表", ["数组", "说明", "连接"]),
        (2, "树", ["堆", "遍历"]),
    ]


def test_reading_goes_from_textbook_to_chapter_to_section(engine: Engine) -> None:
    app = FastAPI()
    app.include_router(create_internal_router(engine, "token"))
    http = TestClient(app, headers={"X-Internal-Token": "token"})
    base = "/internal/knowledge-base/published-textbooks"
    book = http.get(f"{base}/tb/chapters").json()
    assert [(c["label"], c["section_count"]) for c in book["chapters"]] == [
        ("正文前", 1),
        ("第 1 章 Lists", 4),
        ("第 2 章", 1),
    ]
    assert book["chapters"][2]["first_section_title"] == "2.1 Trees"
    chapter = http.get(f"{base}/tb/chapters/1", params={"offset": 1}).json()
    assert [s["section_id"] for s in chapter["sections"]] == ["s2", "s3", "s4"]
    assert chapter["total"] == 4 and chapter["sections"][1]["back_matter"]
    excerpt = http.get(f"{base}/tb/sections/s5", params={"offset": 2000}).json()
    assert excerpt["chapter"] == 2 and len(excerpt["text"]) == 1799
    assert excerpt["textbook_title"] == "Structures"
    for path in ("tb-draft/chapters", "tb/chapters/9", "tb/sections/none"):
        assert http.get(f"{base}/{path}").status_code == 404
    found = http.get("/internal/knowledge-base/section-search", params={"query": "x"})
    assert found.json() == {
        "mode": "full_text",
        "results": [],
        "published_total": 1,
        "searchable_total": 0,
    }


def test_vector_search_ranks_back_matter_lower(engine: Engine, pgvector: None) -> None:
    fake = FakeEmbeddings()
    client = fake.client()
    assert _index(engine, client) == ["indexed", "indexed", "idle"]
    found = _search(engine, client, "stack")
    assert fake.inputs[-1] == "Q: stack"
    assert found["mode"] == "vector" and found["searchable_total"] == 1
    assert [row["section_id"] for row in found["results"][:2]] == ["s2", "s3"]
    top = found["results"][0]
    assert top["chapter"] == 1 and top["chapter_label"] == "第 1 章 Lists"
    assert top["section_title"] == "1.2 Stacks" and "last element" in top["snippet"]
    ids = [row["section_id"] for row in found["results"]]
    assert len(ids) == len(set(ids))


def test_vectors_of_another_model_are_never_used(
    engine: Engine, pgvector: None
) -> None:
    fake = FakeEmbeddings()
    _index(engine, fake.client("fake@1"))
    newer = fake.client("fake@2")
    assert _search(engine, newer, "stack")["mode"] == "full_text"
    assert _index(engine, newer) == ["indexed", "idle"]
    assert _search(engine, newer, "stack")["mode"] == "vector"


def test_search_degrades_to_words_and_recovers(engine: Engine, pgvector: None) -> None:
    fake = FakeEmbeddings()
    client = fake.client()
    fake.down = True
    assert _index(engine, client) == ["indexed", "retry"]
    assert _index(engine, client) == ["retry"]
    found = _search(engine, client, "Which stack?")
    assert found["mode"] == "full_text"
    assert {row["section_id"] for row in found["results"]} == {"s2", "s3"}
    fake.down = False
    assert _index(engine, client) == ["indexed", "idle"]
    assert _search(engine, client, "stack")["mode"] == "vector"
    fake.down = True
    assert _search(engine, client, "stack")["mode"] == "full_text"


def test_missing_extension_degrades_to_words(
    engine: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    client = FakeEmbeddings().client()
    _index(engine, client)
    monkeypatch.setattr(
        "app.services.section_search_service._EXTENSION", "no-such-extension"
    )
    assert _search(engine, client, "stack")["mode"] == "full_text"


def test_changed_content_is_indexed_again(engine: Engine) -> None:
    assert _index(engine, None) == ["indexed", "idle"]
    with Session(engine) as session:
        section = session.get(TextbookSectionContent, "tb-s1")
        section.content_original = "Now about graphs."
        session.add(section)
        index_service.invalidate_section_index(session, "tb")
        session.commit()
    assert _index(engine, None) == ["indexed", "idle"]
    found = _search(engine, None, "graphs")
    assert [row["section_id"] for row in found["results"]] == ["s1"]
    with Session(engine) as session:
        index_service.delete_section_index(session, "tb")
        session.commit()
        assert session.exec(select(TextbookSectionIndex)).all() == []


def test_content_changed_while_embedding_is_not_stored(engine: Engine) -> None:
    fake = FakeEmbeddings()
    client = fake.client()
    embed = client.embed_passages

    def change_then_embed(passages: list[str], on_batch) -> list[list[float]]:
        with Session(engine) as other:
            section = other.get(TextbookSectionContent, "tb-s1")
            section.content_original = "Changed."
            other.add(section)
            other.commit()
        return embed(passages)

    client.embed_passages = change_then_embed  # type: ignore[method-assign]
    with Session(engine) as session:
        index_service.refresh_next_textbook(session, client)
        index_service.refresh_next_textbook(session, client)
        assert session.exec(select(TextbookIndexState)).one().embedding_model == ""
        chunks = session.exec(select(TextbookSectionIndex)).all()
        assert all(chunk.embedding is None for chunk in chunks)


def test_worker_waits_before_retrying(engine: Engine) -> None:
    fake = FakeEmbeddings()
    fake.down = True
    now = [0.0]
    indexer = _SectionIndexer(fake.client(), "worker-1", clock=lambda: now[0])
    with Session(engine) as session:
        assert indexer.run_once(session) is True  # the text needs no model
        assert indexer.run_once(session) is False
        fake.down = False
        assert indexer.run_once(session) is False
        assert session.exec(select(TextbookIndexState)).one().embedding_model == ""
        now[0] = 61.0
        assert indexer.run_once(session) is True
        state = session.exec(select(TextbookIndexState)).one()
        assert state.embedding_model == "fake@1"
        heartbeat = session.exec(select(WorkerHeartbeat)).one()
        assert heartbeat.worker_id == "worker-1"


def _more_textbooks(engine: Engine) -> None:
    """``tb`` comes first by id and is the only one that mentions "poison"."""
    with Session(engine) as session:
        for textbook_id in ("tb-2", "tb-3"):
            _add_textbook(session, textbook_id, "published")
        section = session.get(TextbookSectionContent, "tb-s1")
        section.content_original = "A poison queue."
        session.add(section)
        session.commit()


def _models(engine: Engine) -> dict[str, str]:
    """Searchable textbooks and the model of their vectors."""
    with Session(engine) as session:
        return {
            state.textbook_id: state.embedding_model
            for state in session.exec(select(TextbookIndexState)).all()
            if state.index_version == index_service.INDEX_VERSION
        }


def _refresh(engine: Engine, client: EmbeddingClient | None, times: int) -> list[str]:
    with Session(engine) as session:
        return [
            index_service.refresh_next_textbook(session, client) for _ in range(times)
        ]


def test_outage_leaves_every_textbook_searchable_by_words(engine: Engine) -> None:
    _more_textbooks(engine)
    fake = FakeEmbeddings()
    fake.down = True
    client = fake.client()
    outcomes = _refresh(engine, client, 6)
    assert _models(engine) == {"tb": "", "tb-2": "", "tb-3": ""}
    assert outcomes == ["indexed"] * 3 + ["retry"] * 3
    fake.down = False
    assert _refresh(engine, client, 4) == ["indexed"] * 3 + ["idle"]
    assert set(_models(engine).values()) == {"fake@1"}


def test_one_failing_textbook_does_not_block_the_others(engine: Engine) -> None:
    _more_textbooks(engine)
    fake = FakeEmbeddings()
    fake.refused = "poison"
    client = fake.client()
    outcomes = _refresh(engine, client, 6)
    assert _models(engine) == {"tb": "", "tb-2": "fake@1", "tb-3": "fake@1"}
    assert outcomes.count("retry") == 1
    fake.refused = ""
    assert _refresh(engine, client, 2) == ["indexed", "idle"]
    assert _models(engine)["tb"] == "fake@1"


@pytest.mark.parametrize("with_model", [True, False])
def test_an_unexpected_error_moves_on_to_the_next_textbook(
    engine: Engine, monkeypatch: pytest.MonkeyPatch, with_model: bool
) -> None:
    _more_textbooks(engine)
    clean = index_service.plain_text
    broken = [True]

    def fail_on_poison(markdown: str) -> str:
        if broken[0] and "poison" in markdown:
            raise RuntimeError("bug")
        return clean(markdown)

    monkeypatch.setattr(index_service, "plain_text", fail_on_poison)
    client = FakeEmbeddings().client() if with_model else None
    model = "fake@1" if with_model else ""
    _refresh(engine, client, 7)
    assert _models(engine) == {"tb-2": model, "tb-3": model}
    broken[0] = False
    assert _refresh(engine, client, 4)[-1] == "idle"
    assert _models(engine) == {"tb": model, "tb-2": model, "tb-3": model}


def test_worker_pauses_after_each_failure_and_then_moves_on(engine: Engine) -> None:
    _more_textbooks(engine)
    fake = FakeEmbeddings()
    fake.refused = "poison"
    now = [0.0]
    indexer = _SectionIndexer(fake.client(), "worker-1", clock=lambda: now[0])
    with Session(engine) as session:
        assert [indexer.run_once(session) for _ in range(4)] == [True] * 3 + [False]
        asked = len(fake.inputs)
        now[0] = 59.0
        assert indexer.run_once(session) is False
        assert len(fake.inputs) == asked
        now[0] = 60.0
        assert [indexer.run_once(session) for _ in range(3)] == [True, True, False]
    assert _models(engine) == {"tb": "", "tb-2": "fake@1", "tb-3": "fake@1"}


def test_a_failed_try_keeps_the_old_index_but_not_an_outdated_one(
    engine: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake = FakeEmbeddings()
    _index(engine, fake.client("fake@1"))
    fake.down = True
    assert _refresh(engine, fake.client("fake@2"), 2) == ["retry", "retry"]
    assert _models(engine) == {"tb": "fake@1"}
    monkeypatch.setattr(index_service, "INDEX_VERSION", 2)
    assert _refresh(engine, fake.client("fake@2"), 2) == ["indexed", "retry"]
    assert _models(engine) == {"tb": ""}


def test_worker_pauses_when_a_refresh_raises(
    engine: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls = []

    def broken(*_: object) -> str:
        calls.append(1)
        raise RuntimeError("database is gone")

    monkeypatch.setattr(
        "app.workers.knowledge_base_worker.refresh_next_textbook", broken
    )
    now = [0.0]
    indexer = _SectionIndexer(None, "worker-1", clock=lambda: now[0])
    with Session(engine) as session:
        for now[0] in (0.0, 1.0, 59.0, 60.0):
            assert indexer.run_once(session) is False
    assert len(calls) == 2


def test_textbook_without_sections_is_done_once(engine: Engine) -> None:
    with Session(engine) as session:
        session.add(
            Textbook(
                textbook_id="empty",
                source_id="source",
                title="Empty",
                student_availability_status="published",
            )
        )
        session.commit()
    assert _refresh(engine, FakeEmbeddings().client(), 5)[-1] == "idle"


def test_embedding_settings_and_answers_are_checked() -> None:
    assert load_embedding_settings({}) is None
    with pytest.raises(RuntimeError, match="EMBEDDING_MODEL_ID"):
        load_embedding_settings({"EMBEDDING_BASE_URL": "http://model"})
    settings = load_embedding_settings(
        {
            "EMBEDDING_BASE_URL": "http://model/",
            "EMBEDDING_MODEL_ID": "m",
            "EMBEDDING_QUERY_PREFIX": "Instruct: x\\nQuery:",
        }
    )
    assert settings.query_prefix == "Instruct: x\nQuery:"
    short = httpx.MockTransport(
        lambda _: httpx.Response(200, json={"data": [{"index": 0, "embedding": [1.0]}]})
    )
    with pytest.raises(EmbeddingUnavailable, match="维度"):
        EmbeddingClient(settings, short).embed_query("q")


def _draft(content: str) -> tuple[Textbook, list[TextbookSectionContent]]:
    """What the structured import hands to ``upsert_structured_textbook``."""
    outline = {"sections": [{"section_id": "1.1", "title": "1.1 Only"}]}
    section = TextbookSectionContent(
        section_content_id="tb-life-1",
        textbook_id="tb-life",
        section_id="1.1",
        order_index=1,
        title="1.1 Only",
        content_zh=content,
    )
    return textbook(textbook_id="tb-life", title="Life", outline=outline), [section]


def _publish_and_index(engine: Engine, *, with_job: bool = False) -> None:
    with Session(engine) as session:
        session.add(enabled_source())
        upsert_structured_textbook(session, *_draft("aardvark"))
        if with_job:  # only drafts accept one
            create_knowledge_base_ingestion_job(session, "tb-life")
        publish_textbook(session, "tb-life")
    _index(engine, None)


def _back_to_draft(session: Session, content: str) -> None:
    """Unpublished, then imported again, which makes it a draft."""
    session.get(Textbook, "tb-life").student_availability_status = "unpublished"
    session.commit()
    upsert_structured_textbook(session, *_draft(content))


def _found(engine: Engine, word: str) -> list[str]:
    return [row["textbook_id"] for row in _search(engine, None, word)["results"]]


def test_publishing_changed_content_indexes_it_again(engine: Engine) -> None:
    _publish_and_index(engine)
    assert _found(engine, "aardvark") == ["tb-life"]
    with Session(engine) as session:
        _back_to_draft(session, "zeppelin")
        publish_textbook(session, "tb-life")
    _index(engine, None)
    assert _found(engine, "zeppelin") == ["tb-life"]
    assert _found(engine, "aardvark") == []


def test_ingesting_a_published_textbook_again_invalidates_its_index(
    engine: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    _publish_and_index(engine, with_job=True)
    outline = {"sections": [{"section_id": "1.1", "title": "1.1 Only"}]}
    monkeypatch.setattr(
        kb_service,
        "parse_textbook_source_to_sections",
        lambda *_: (outline, {"1.1": "zeppelin"}),
    )
    with Session(engine) as session:
        later = datetime.now(timezone.utc) + timedelta(minutes=1)
        job = worker.claim_next_ingestion_job(session, "worker-1", later)
        assert worker.process_claimed_ingestion_job(session, job).status == "completed"
    assert "tb-life" not in _models(engine)
    _index(engine, None)
    assert _found(engine, "zeppelin") == ["tb-life"]


def _organize(
    engine: Engine,
    monkeypatch: pytest.MonkeyPatch,
    rows: list[tuple[str, str, str]],
) -> KnowledgeBaseIngestionJob:
    """Queue a job and let the worker run it on a source that parses into ``rows``."""
    outline = {"sections": [{"section_id": s, "title": t} for s, t, _ in rows]}
    contents = {section_id: content for section_id, _, content in rows}
    monkeypatch.setattr(
        kb_service,
        "parse_textbook_source_to_sections",
        lambda *_: (outline, contents),
    )
    with Session(engine) as session:
        queue_textbook_source_ingestion_for_textbook(session, "tb-again")
        later = datetime.now(timezone.utc) + timedelta(minutes=1)
        job = worker.claim_next_ingestion_job(session, "worker-1", later)
        return worker.process_claimed_ingestion_job(session, job)


def _organized_draft(engine: Engine, monkeypatch: pytest.MonkeyPatch) -> None:
    with Session(engine) as session:
        session.add(enabled_source())
        session.add(textbook(textbook_id="tb-again", title="Again"))
        session.commit()
    rows = [("sec_1_1", "Arrays", "aardvark"), ("sec_1_2", "Lists", "badger")]
    assert _organize(engine, monkeypatch, rows).status == "completed"
    with Session(engine) as session:  # left over from when it was published
        session.add(
            TextbookIndexState(
                textbook_id="tb-again",
                index_version=index_service.INDEX_VERSION,
                attempted_at=datetime.now(timezone.utc),
            )
        )
        session.commit()


def _stored_sections(engine: Engine) -> list[tuple[str, str]]:
    with Session(engine) as session:
        rows = session.exec(
            select(TextbookSectionContent)
            .where(TextbookSectionContent.textbook_id == "tb-again")
            .order_by(TextbookSectionContent.order_index)
        ).all()
        return [(row.section_id, row.content_zh) for row in rows]


def test_organizing_a_draft_again_replaces_sections_with_the_same_ids(
    engine: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    _organized_draft(engine, monkeypatch)
    rows = [("sec_1_1", "Arrays", "zeppelin"), ("sec_1_2", "Lists", "yak")]
    job = _organize(engine, monkeypatch, rows)
    assert job.status == "completed", job.error_message
    assert _stored_sections(engine) == [("sec_1_1", "zeppelin"), ("sec_1_2", "yak")]
    assert "tb-again" not in _models(engine)


def test_organizing_again_and_failing_keeps_the_old_sections(
    engine: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    _organized_draft(engine, monkeypatch)
    # The second title does not fit its column: the insert fails, which is after
    # the old rows were deleted.
    rows = [("sec_1_1", "Arrays", "zeppelin"), ("sec_1_2", "x" * 257, "yak")]
    job = _organize(engine, monkeypatch, rows)
    assert job.status == "failed" and "value too long" in job.error_message
    assert _stored_sections(engine) == [("sec_1_1", "aardvark"), ("sec_1_2", "badger")]
    assert "tb-again" in _models(engine)


def test_deleting_a_draft_removes_its_index(engine: Engine) -> None:
    _publish_and_index(engine)

    def rows(session: Session) -> list[int]:
        return [
            len(session.exec(select(table).where(table.textbook_id == "tb-life")).all())
            for table in (TextbookSectionIndex, TextbookIndexState)
        ]

    with Session(engine) as session:
        _back_to_draft(session, "aardvark")
        assert rows(session) == [1, 1]
        _delete_draft_textbook(session, session.get(Textbook, "tb-life"))
        assert rows(session) == [0, 0]


@pytest.mark.parametrize("rebuild", [False, True])
def test_invalidating_waits_for_an_index_being_stored(
    engine: Engine, rebuild: bool
) -> None:
    client = None
    if rebuild:  # an index is there already, and vectors replace it
        _index(engine, None)
        client = FakeEmbeddings().client()
    written, release = threading.Event(), threading.Event()

    def store() -> str:
        with Session(engine) as session:
            commit = session.commit

            def commit_later() -> None:
                session.flush()
                written.set()
                release.wait(10)
                commit()

            session.commit = commit_later  # type: ignore[method-assign]
            return index_service.refresh_next_textbook(session, client)

    def invalidate() -> None:
        with Session(engine) as session:
            index_service.invalidate_section_index(session, "tb")
            session.commit()

    with ThreadPoolExecutor(2) as pool:
        storing = pool.submit(store)
        assert written.wait(10)
        invalidating = pool.submit(invalidate)
        waited = not wait([invalidating], timeout=1).done
        release.set()
        assert storing.result(10) == "indexed"
        invalidating.result(10)
    assert _models(engine) == {}
    assert waited


class _Idle(Exception):
    """Ends ``run_worker``, which otherwise never returns."""


def test_run_worker_takes_queued_ingestion_jobs_before_indexing(
    engine: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    with Session(engine) as session:
        for job_id in ("job-1", "job-2"):
            session.add(
                KnowledgeBaseIngestionJob(
                    job_id=job_id, textbook_id="tb-draft", job_type="agent_organize"
                )
            )
            session.commit()
    events: list[str] = []
    refresh = worker.refresh_next_textbook

    def index(*args: object) -> str:
        events.append(refresh(*args))
        return events[-1]

    def sleep(_: float) -> None:
        raise _Idle

    monkeypatch.delenv("EMBEDDING_BASE_URL", raising=False)
    monkeypatch.setattr(worker, "get_engine", lambda: engine)
    monkeypatch.setattr(
        worker,
        "process_claimed_ingestion_job",
        lambda _, job: events.append(job.job_id),
    )
    monkeypatch.setattr(worker, "refresh_next_textbook", index)
    monkeypatch.setattr(worker, "time", SimpleNamespace(sleep=sleep))
    with pytest.raises(_Idle):
        worker.run_worker(poll_seconds=0)
    assert events == ["job-1", "job-2", "indexed", "idle"]


def test_new_routes_need_the_token_and_answer_with_these_keys(engine: Engine) -> None:
    _index(engine, None)
    app = FastAPI()
    app.include_router(create_internal_router(engine, "token"))
    http = TestClient(app)
    base = "/internal/knowledge-base"
    book = f"{base}/published-textbooks/tb"
    paths = [
        f"{book}/chapters",
        f"{book}/chapters/1",
        f"{book}/sections/s1",
        f"{base}/section-search?query=stack",
    ]
    assert [http.get(path).status_code for path in paths] == [401] * 4
    http.headers["X-Internal-Token"] = "token"
    chapters, chapter, section, search = (http.get(path).json() for path in paths)
    assert set(chapters) == {"textbook_id", "title", "numbered", "chapters"}
    assert set(chapters["chapters"][0]) == {
        "chapter",
        "label",
        "has_title",
        "first_section_title",
        "section_count",
    }
    assert set(chapter) == {
        "textbook_id",
        "title",
        "chapter",
        "label",
        "sections",
        "total",
        "offset",
    }
    assert set(chapter["sections"][0]) == {"section_id", "title", "back_matter"}
    assert set(section) == {
        "textbook_id",
        "textbook_title",
        "section_id",
        "title",
        "chapter",
        "text",
        "total_chars",
        "offset",
    }
    assert set(search) == {"mode", "results", "published_total", "searchable_total"}
    assert set(search["results"][0]) == {
        "textbook_id",
        "textbook_title",
        "chapter",
        "chapter_label",
        "section_id",
        "section_title",
        "snippet",
        "score",
    }
    # The gateway reads the same file.
    answers = dict(chapters=chapters, chapter=chapter, section=section, search=search)
    assert _keys(CONTRACT) == _keys(answers)


def _keys(value: object) -> object:
    """The field names of an answer; a list stands for its first entry."""
    if isinstance(value, dict):
        return {key: _keys(item) for key, item in value.items()}
    return [_keys(item) for item in value[:1]] if isinstance(value, list) else None


UNUSABLE = [
    None,
    [None, 1, 1, 1],
    [math.nan, 1, 1, 1],
    [0, 0, 0, 0],
]
UNUSABLE_IDS = ["no_vector", "null_value", "nan", "all_zero"]


@pytest.mark.parametrize(
    "embedding",
    [
        *UNUSABLE,
        5,
        "abcd",
        ["1", 1, 1, 1],
        [True, 1, 1, 1],
        [math.inf, 1, 1, 1],
        [10**400, 1, 1, 1],
    ],
    ids=[
        *UNUSABLE_IDS,
        "number",
        "text",
        "string_value",
        "boolean",
        "infinite",
        "too_large",
    ],
)
def test_unusable_vectors_are_refused(embedding: object) -> None:
    body = json.dumps({"data": [{"index": 0, "embedding": embedding}]})
    transport = httpx.MockTransport(lambda _: httpx.Response(200, content=body))
    settings = EmbeddingSettings("http://model", "fake@1", 4, "", "")
    with pytest.raises(EmbeddingUnavailable):
        EmbeddingClient(settings, transport).embed_query("q")


@pytest.mark.parametrize("embedding", UNUSABLE, ids=UNUSABLE_IDS)
def test_one_textbook_with_unusable_vectors_does_not_spoil_the_search(
    engine: Engine, pgvector: None, embedding: object
) -> None:
    _more_textbooks(engine)
    fake = FakeEmbeddings()
    fake.spoiled, fake.spoiled_vector = "poison", embedding
    client = fake.client()
    _refresh(engine, client, 6)
    assert _models(engine) == {"tb": "", "tb-2": "fake@1", "tb-3": "fake@1"}
    found = _search(engine, client, "stack")
    assert found["mode"] == "vector" and found["searchable_total"] == 2
    assert {row["textbook_id"] for row in found["results"]} == {"tb-2", "tb-3"}
    assert all(math.isfinite(row["score"]) for row in found["results"])
    fake.spoiled = ""
    assert _refresh(engine, client, 2) == ["indexed", "idle"]
    assert _models(engine)["tb"] == "fake@1"
    assert _search(engine, client, "stack")["searchable_total"] == 3


@pytest.mark.parametrize("embedding", UNUSABLE, ids=UNUSABLE_IDS)
def test_an_unusable_query_vector_falls_back_to_words(
    engine: Engine, pgvector: None, embedding: object
) -> None:
    fake = FakeEmbeddings()
    client = fake.client()
    _index(engine, client)
    fake.spoiled, fake.spoiled_vector = "stack", embedding
    found = _search(engine, client, "stack")
    assert found["mode"] == "full_text" and found["results"]


def test_no_connection_is_held_while_the_query_is_embedded(
    engine: Engine, pgvector: None
) -> None:
    fake = FakeEmbeddings()
    client = fake.client()
    _index(engine, client)
    held: list[int] = []
    fake.on_request = lambda: held.append(engine.pool.checkedout())
    assert _search(engine, client, "stack")["mode"] == "vector"
    assert held == [0]


def test_the_worker_holds_no_transaction_during_any_batch(
    engine: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("app.services.embedding_client.BATCH_SIZE", 2)
    fake = FakeEmbeddings()
    held: list[int] = []
    fake.on_request = lambda: held.append(engine.pool.checkedout())
    indexer = _SectionIndexer(fake.client(), "worker-1")
    with Session(engine) as session:
        assert indexer.run_once(session)  # the text
        assert indexer.run_once(session)  # the vectors, several batches
        assert session.exec(select(WorkerHeartbeat)).one().worker_id == "worker-1"
    assert len(held) > 2 and set(held) == {0}


CHINESE = [
    ("c1", "栈", "栈按照后进先出的顺序处理元素。"),
    ("c2", "队列", "队列按照先进先出的顺序处理元素。"),
    ("c3", "树", "树从一个根节点开始。"),
]


def _add_chinese_textbook(engine: Engine) -> None:
    rows = [{"section_id": sid, "title": title} for sid, title, _ in CHINESE]
    with Session(engine) as session:
        session.add(
            textbook(
                textbook_id="tb-zh",
                title="数据结构",
                language="zh",
                outline={"sections": rows},
                student_availability_status="published",
            )
        )
        for order, (section_id, title, content) in enumerate(CHINESE):
            session.add(
                TextbookSectionContent(
                    section_content_id=f"tb-zh-{section_id}",
                    textbook_id="tb-zh",
                    section_id=section_id,
                    order_index=order,
                    title=title,
                    content_original=content,
                    content_zh=content,
                )
            )
        session.commit()


def test_outage_leaves_a_chinese_textbook_searchable(engine: Engine) -> None:
    _add_chinese_textbook(engine)
    fake = FakeEmbeddings()
    fake.down = True
    client = fake.client()
    _index(engine, client)

    def found(query: str) -> list[str]:
        answer = _search(engine, client, query)
        assert answer["mode"] == "full_text"
        return [row["section_id"] for row in answer["results"]]

    assert found("先进先出") == ["c2", "c1"]  # the one matching more pieces first
    assert found("根") == ["c3"]
    assert found("哈希表") == []
    assert found("queue") == ["s1"]
    assert {"c3", "s2"} <= set(found("stack 根节点"))


def test_a_nul_character_in_the_query_is_dropped(engine: Engine) -> None:
    _index(engine, None)
    app = FastAPI()
    app.include_router(create_internal_router(engine, "token"))
    http = TestClient(app, headers={"X-Internal-Token": "token"})
    path = "/internal/knowledge-base/section-search"
    answer = http.get(path, params={"query": "sta\x00ck"})
    assert answer.status_code == 200 and answer.json()["results"]
    assert answer.json() == http.get(path, params={"query": "stack"}).json()


def test_empty_dimensions_count_as_unset() -> None:
    for value in ("", "  "):
        settings = load_embedding_settings(
            {
                "EMBEDDING_BASE_URL": "http://model",
                "EMBEDDING_MODEL_ID": "m",
                "EMBEDDING_DIMENSIONS": value,
            }
        )
        assert settings.dimensions == 1024


def _textbooks_found(engine: Engine, client: EmbeddingClient | None) -> set[str]:
    answer = _search(engine, client, "stack")
    assert answer["mode"] == ("vector" if client else "full_text")
    return {row["textbook_id"] for row in answer["results"]}


def test_an_unpublished_textbook_never_appears(engine: Engine, pgvector: None) -> None:
    _more_textbooks(engine)
    _add_chinese_textbook(engine)
    client = FakeEmbeddings().client()
    _index(engine, client)
    with Session(engine) as session:
        for textbook_id in ("tb", "tb-zh"):
            session.get(
                Textbook, textbook_id
            ).student_availability_status = "unpublished"
        session.commit()
    for route in (client, None):
        assert _textbooks_found(engine, route) == {"tb-2", "tb-3"}
        answer = _search(engine, route, "stack")
        assert answer["published_total"] == answer["searchable_total"] == 2
    assert _search(engine, None, "先进先出")["results"] == []


def test_an_index_of_another_version_is_not_searched(
    engine: Engine, pgvector: None
) -> None:
    _more_textbooks(engine)
    _add_chinese_textbook(engine)
    client = FakeEmbeddings().client()
    _index(engine, client)
    # What a failed rebuild after a version change leaves: old chunks, old state.
    with Session(engine) as session:
        for textbook_id in ("tb", "tb-zh"):
            state = session.get(TextbookIndexState, textbook_id)
            state.index_version = index_service.FAILED
        session.commit()
    for route in (client, None):
        assert _textbooks_found(engine, route) == {"tb-2", "tb-3"}
        assert _search(engine, route, "stack")["searchable_total"] == 2
    assert _search(engine, None, "先进先出")["results"] == []


def test_a_half_finished_model_change_searches_only_the_new_vectors(
    engine: Engine, pgvector: None
) -> None:
    _more_textbooks(engine)
    fake = FakeEmbeddings()
    _index(engine, fake.client("fake@1"))
    newer = fake.client("fake@2")
    assert _refresh(engine, newer, 1) == ["indexed"]
    assert sorted(_models(engine).values()) == ["fake@1", "fake@1", "fake@2"]
    assert _textbooks_found(engine, newer) == {"tb"}
    assert _search(engine, newer, "stack")["searchable_total"] == 1


def test_a_database_error_in_the_vector_query_falls_back_to_words(
    engine: Engine, pgvector: None
) -> None:
    client = FakeEmbeddings().client()
    _index(engine, client)
    with Session(engine) as session:  # vectors of a dimension the query cannot use
        session.execute(text("UPDATE textbooksectionindex SET embedding = '{1}'"))
        session.commit()
    answer = _search(engine, client, "stack")
    assert answer["mode"] == "full_text"
    assert {row["textbook_id"] for row in answer["results"]} == {"tb"}
