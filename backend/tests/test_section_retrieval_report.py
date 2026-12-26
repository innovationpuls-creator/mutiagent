"""Metrics, bootstrap and report of the textbook navigation evaluation.

Every log here is made up: no model and no database are involved.
"""

from __future__ import annotations

import json
import random

import pytest

from benchmarks.section_retrieval import agent_report
from benchmarks.section_retrieval.agent_report import (
    bootstrap_interval,
    render,
    summarize,
)
from benchmarks.section_retrieval.dataset import (
    Label,
    Query,
    load_queries,
    queries_digest,
)
from benchmarks.section_retrieval.metrics import hit_at, reciprocal_rank

CONFIG = {
    "provider": "p",
    "model": "m",
    "thinking_requested": "medium",
    "pi_ai_version": "1",
    "product_commit": "abc",
    "harness_commit": "def",
    "queries_sha256": "0",
    "repeats": 2,
}


def query(query_id: str, *relevant: str, kind: str = "concept") -> Query:
    labels = tuple(Label(("book", s), "q", (0, 1)) for s in relevant)
    return Query(query_id, kind if labels else "no_answer", "?", "", labels)


def run(group, query_id, repeat, *sections, status="submitted", book="book") -> dict:
    turn = {"input": 100, "cache_read": 20, "cache_write": 0, "sent": None}
    return {
        "type": "run",
        "group": group,
        "query_id": query_id,
        "repeat": repeat,
        "status": status,
        "selected": [{"textbook_id": book, "section_id": s} for s in sections],
        "turns": [turn, turn],
        "steps": [{"tool": "search_sections"}, {"tool": "submit_sections"}],
        "elapsed_ms": 1000,
        "started_at": "2026-01-01T00:00:00Z",
    }


def test_metrics_look_only_at_the_first_k() -> None:
    ranked = ["a", "b", "c", "d", "e", "f"]
    assert hit_at(ranked, {"f"}, 5) == 0
    assert hit_at(ranked, {"e"}, 5) == 1
    assert hit_at(ranked, {"b"}, 1) == 0
    assert reciprocal_rank(ranked, {"c", "f"}) == pytest.approx(1 / 3)
    assert reciprocal_rank([], {"c"}) == 0
    with pytest.raises(ValueError):
        hit_at(ranked, set(), 5)


def test_bootstrap_of_a_constant_has_no_width() -> None:
    assert bootstrap_interval([0.5] * 20) == (0.5, 0.5)


def test_bootstrap_matches_the_normal_approximation() -> None:
    values = [1.0] * 75 + [0.0] * 75
    random.Random(1).shuffle(values)

    low, high = bootstrap_interval(values)

    half_width = 1.96 * 0.5 / len(values) ** 0.5
    assert low == pytest.approx(0.5 - half_width, abs=0.01)
    assert high == pytest.approx(0.5 + half_width, abs=0.01)
    assert bootstrap_interval(values) == (low, high)


def test_repeats_are_averaged_before_queries_and_failures_are_misses() -> None:
    queries = {q.id: q for q in (query("q1", "x"), query("q2", "y"), query("n1"))}
    runs = [
        run("B", "q1", 1, "x"),
        run("B", "q1", 2, "z"),
        run("B", "q2", 1, "y", status="model_error"),
        run("B", "q2", 2, "y", status="not_submitted"),
        run("E", "q1", 1, "z", "x"),
        run("E", "q1", 2, "x"),
        run("E", "q2", 1, "y"),
        # The same section id of another textbook is not the answer.
        run("E", "q2", 2, "y", book="other"),
        run("B", "n1", 1),
        run("B", "n1", 2, status="not_submitted"),
        run("E", "n1", 1),
        run("E", "n1", 2, "x"),
    ]

    summary = summarize(CONFIG, runs, [], queries)

    b, e = summary["groups"]["B"], summary["groups"]["E"]
    assert (b["hit@5"], e["hit@5"]) == (0.25, 0.75)
    assert (b["hit@1"], e["hit@1"]) == (0.25, 0.5)
    assert (b["mrr"], e["mrr"]) == (0.25, 0.625)
    assert e["queries_hit@5"] == 1.5
    assert b["failed_runs"] == 3
    assert b["model_errors"] == 1
    # A run that failed is not a correct refusal, and neither is picking something.
    assert (b["correct_refusals"], e["correct_refusals"]) == (1, 1)
    assert b["input_tokens"] == 240
    assert e["tool_calls"] == 1
    assert summary["differences"]["hit@5"]["difference"] == 0.5
    assert summary["complete"]


def paired_log(queries: dict[str, Query]) -> list[dict]:
    """E always finds the first labelled section; B only for every second query."""
    runs = []
    for index, item in enumerate(queries.values()):
        found = [item.labels[0].key] if item.labels else []
        for repeat in (1, 2):
            for group in ("B", "E"):
                row = run(group, item.id, repeat)
                if group == "E" or index % 2:
                    row["selected"] = [
                        {"textbook_id": t, "section_id": s} for t, s in found
                    ]
                runs.append(row)
    return runs


def test_no_verdict_until_every_run_is_there() -> None:
    queries = {q.id: q for q in (query(f"q{i}", "x") for i in range(20))}
    runs = paired_log(queries)

    complete = summarize(CONFIG, runs, [], queries)
    partial = summarize(CONFIG, runs[:-1], [], queries)

    assert complete["verdict"] == "命中率提高"
    assert complete["differences"]["hit@5"]["low"] > 0
    assert partial["verdict"] is None
    assert "不给判定" in render(partial)


def test_a_log_with_the_same_run_twice_is_refused() -> None:
    queries = {"q1": query("q1", "x")}
    runs = [run("B", "q1", 1), run("B", "q1", 1), run("E", "q1", 1)]

    with pytest.raises(ValueError):
        summarize(CONFIG, runs, [], queries)


def test_the_command_recomputes_everything_from_the_log(
    tmp_path, monkeypatch, capsys
) -> None:
    queries = {q.id: q for q in load_queries()}
    config = CONFIG | {"queries_sha256": queries_digest()}
    retry = {"type": "retry", "kind": "rate_limit", "input_tokens": 7}
    entries = [{"type": "config", "config": config}, retry, *paired_log(queries)]
    log = tmp_path / "runs.jsonl"
    log.write_text("".join(json.dumps(e) + "\n" for e in entries), encoding="utf-8")
    monkeypatch.setattr("sys.argv", ["agent_report", str(log)])

    agent_report.main()

    summary = json.loads(log.with_suffix(".summary.json").read_text("utf-8"))
    assert summary["runs"] == 660
    assert summary["answerable_queries"] == 150
    assert summary["groups"]["E"]["queries_hit@5"] == 150
    assert summary["groups"]["B"]["queries_hit@5"] == 75
    assert summary["groups"]["E"]["correct_refusals"] == 30
    assert summary["retries"] == {"rate_limit": 1}
    assert "150.0 条" in log.with_suffix(".md").read_text("utf-8")
    assert "命中率提高" in capsys.readouterr().out
