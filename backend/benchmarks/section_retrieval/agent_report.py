"""Score the log written by ``ai-gateway/evals/textbook-agent``, as ``PLAN.md`` says.

``uv run python -m benchmarks.section_retrieval.agent_report <runs.jsonl>`` recomputes
every number from the log and writes ``<runs>.summary.json`` and ``<runs>.md``.
"""

from __future__ import annotations

import argparse
import json
import random
from collections import Counter
from collections.abc import Sequence
from pathlib import Path
from statistics import mean, median

from benchmarks.section_retrieval.dataset import (
    ANSWERABLE_TYPES,
    Query,
    load_queries,
    queries_digest,
)
from benchmarks.section_retrieval.metrics import hit_at, reciprocal_rank

GROUPS = ("B", "E")
QUALITY = ("hit@5", "hit@1", "mrr")
"""The first one is the primary metric; only it decides the verdict."""
RESAMPLES = 10_000
SEED = 0


def load_log(path: Path) -> tuple[dict, list[dict], list[dict]]:
    """Configuration, finished runs and discarded attempts."""
    header, *lines = path.read_text(encoding="utf-8").splitlines()
    entries = [json.loads(line) for line in lines]
    return (
        json.loads(header)["config"],
        [entry for entry in entries if entry["type"] == "run"],
        [entry for entry in entries if entry["type"] == "retry"],
    )


def measure(run: dict, query: Query) -> dict:
    """Numbers of one run. A run that did not submit found nothing."""
    submitted = run["status"] == "submitted"
    ranked = [(s["textbook_id"], s["section_id"]) for s in run["selected"]]
    row = {
        "failed": not submitted,
        "input_tokens": sum(
            turn["input"] + turn["cache_read"] + turn["cache_write"]
            for turn in run["turns"]
        ),
        "tool_calls": sum(step["tool"] != "submit_sections" for step in run["steps"]),
        "elapsed_ms": run["elapsed_ms"],
    }
    if not query.labels:
        row["refused"] = submitted and not ranked
        return row
    found = ranked if submitted else []
    return row | {
        "hit@5": hit_at(found, query.relevant, 5),
        "hit@1": hit_at(found, query.relevant, 1),
        "mrr": reciprocal_rank(found, query.relevant),
    }


def bootstrap_interval(
    values: Sequence[float], resamples: int = RESAMPLES, seed: int = SEED
) -> tuple[float, float]:
    """95% percentile interval of the mean.

    One value per query, so resampling the values resamples whole queries: both groups
    and all repeats of a query stay together.
    """
    generator = random.Random(seed)
    means = sorted(
        mean(generator.choices(values, k=len(values))) for _ in range(resamples)
    )
    tail = int(resamples * 0.025)
    return means[tail], means[-tail - 1]


def verdict(low: float, high: float) -> str:
    if low > 0:
        return "命中率提高"
    return "命中率下降" if high < 0 else "分不出差别"


def summarize(
    config: dict, runs: list[dict], retries: list[dict], queries: dict[str, Query]
) -> dict:
    keys = Counter((r["group"], r["query_id"], r["repeat"]) for r in runs)
    if any(count > 1 for count in keys.values()):
        raise ValueError("日志里同一次运行出现了两次")
    expected = {
        (group, query_id, repeat)
        for group in GROUPS
        for query_id in queries
        for repeat in range(1, config["repeats"] + 1)
    }
    if keys.keys() - expected:
        raise ValueError("日志里有计划之外的运行")
    measured = {
        key: [
            measure(run, queries[run["query_id"]])
            for run in runs
            if (run["group"], run["query_id"]) == key
        ]
        for key in {(r["group"], r["query_id"]) for r in runs}
    }
    # Only queries both groups have run can be paired.
    paired = [
        query for query in queries.values()
        if all((group, query.id) in measured for group in GROUPS)
    ]  # fmt: skip
    answerable = [query for query in paired if query.labels]
    if not answerable:
        raise ValueError("还没有两组都跑过的有答案查询")

    def per_query(group: str, name: str, chosen: list[Query]) -> list[float]:
        return [mean(r[name] for r in measured[group, q.id]) for q in chosen]

    groups = {}
    for group in GROUPS:
        rows = [
            row
            for (name, _), found in measured.items()
            if name == group
            for row in found
        ]
        refusals = [row["refused"] for row in rows if "refused" in row]
        by_type = {
            kind: mean(values)
            for kind in ANSWERABLE_TYPES
            if (
                values := per_query(
                    group, "hit@5", [q for q in answerable if q.type == kind]
                )
            )
        }
        hits = sum(per_query(group, "hit@5", answerable))
        groups[group] = {
            **{name: mean(per_query(group, name, answerable)) for name in QUALITY},
            "queries_hit@5": hits,
            "hit@5_by_type": by_type,
            "runs": len(rows),
            "failed_runs": sum(row["failed"] for row in rows),
            "model_errors": sum(
                r["group"] == group and r["status"] == "model_error" for r in runs
            ),
            "input_tokens": mean(row["input_tokens"] for row in rows),
            "tool_calls": mean(row["tool_calls"] for row in rows),
            "elapsed_ms_median": median(row["elapsed_ms"] for row in rows),
            "correct_refusals": sum(refusals),
            "no_answer_runs": len(refusals),
        }

    differences = {}
    for name in QUALITY:
        pairs = [
            e - b
            for b, e in zip(
                per_query("B", name, answerable),
                per_query("E", name, answerable),
                strict=True,
            )
        ]
        low, high = bootstrap_interval(pairs)
        differences[name] = {
            "difference": mean(pairs),
            "low": low,
            "high": high,
            "queries_better": sum(value > 0 for value in pairs),
            "queries_worse": sum(value < 0 for value in pairs),
        }

    complete = keys.keys() == expected
    primary = differences["hit@5"]
    return {
        "config": config,
        "sent": sorted(
            {json.dumps(t["sent"], sort_keys=True) for r in runs for t in r["turns"]}
        ),
        "dates": sorted({r["started_at"][:10] for r in runs}),
        "runs": len(runs),
        "expected_runs": len(expected),
        "complete": complete,
        "verdict": verdict(primary["low"], primary["high"]) if complete else None,
        "answerable_queries": len(answerable),
        "groups": groups,
        "differences": differences,
        "retries": dict(Counter(entry["kind"] for entry in retries)),
        "retry_input_tokens": sum(entry["input_tokens"] for entry in retries),
    }


def _percent(value: float) -> str:
    return f"{value * 100:.1f}%"


def _points(value: float) -> str:
    return f"{value * 100:+.1f} 个百分点"


def _table(header: list[str], rows: list[list[str]]) -> list[str]:
    return [
        f"| {' | '.join(header)} |",
        f"| --- |{' ---: |' * (len(header) - 1)}",
        *(f"| {' | '.join(row)} |" for row in rows),
        "",
    ]


def render(summary: dict) -> str:
    config, groups = summary["config"], summary["groups"]
    total = summary["answerable_queries"]
    b, e = groups["B"], groups["E"]
    primary = summary["differences"]["hit@5"]
    if summary["complete"]:
        headline = f"判定：**{summary['verdict']}**。"
    else:
        headline = (
            f"**没有跑齐（{summary['runs']}/{summary['expected_runs']} 次），"
            "不给判定，下面的数字只用于检查流程。**"
        )
    lines = [
        "# 教材查找对比评测结果",
        "",
        "由 `benchmarks.section_retrieval.agent_report` 从运行日志生成，不要手改。"
        "判定规则见 `PLAN.md`。查询和标注由 AI 起草，运行前人工抽查了 12 条。",
        "",
        headline,
        "",
        f"Hit@5：B {_percent(b['hit@5'])}（{total} 条里相当于命中 "
        f"{b['queries_hit@5']:.1f} 条），E {_percent(e['hit@5'])}"
        f"（{e['queries_hit@5']:.1f} 条）。E 减 B：{_points(primary['difference'])}，"
        f"95% 区间 {_points(primary['low'])} 至 {_points(primary['high'])}。"
        f"逐条比较，E 更好 {primary['queries_better']} 条，"
        f"更差 {primary['queries_worse']} 条。",
        "",
        f"- 模型：{config['provider']} / {config['model']}，"
        f"请求思考强度 {config['thinking_requested']}；"
        f"日期（UTC）：{'、'.join(summary['dates'])}；Pi SDK {config['pi_ai_version']}",
        f"- 请求里实际发出的参数：{'；'.join(f'`{s}`' for s in summary['sent'])}",
        f"- 产品代码提交 `{config['product_commit']}`，"
        f"评测代码提交 `{config['harness_commit']}`，"
        f"查询文件 SHA-256 `{config['queries_sha256']}`",
        "",
    ]
    lines += _table(
        ["指标", "B", "E", "E 减 B", "95% 区间"],
        [
            [
                label,
                show(b[name]),
                show(e[name]),
                change(summary["differences"][name]["difference"]),
                f"{change(summary['differences'][name]['low'])} 至 "
                f"{change(summary['differences'][name]['high'])}",
            ]
            for name, label, show, change in (
                ("hit@5", "Hit@5（主指标）", _percent, _points),
                ("hit@1", "Hit@1", _percent, _points),
                ("mrr", "MRR", "{:.3f}".format, "{:+.3f}".format),
            )
        ],
    )
    lines += ["按查询类型的 Hit@5：", ""]
    lines += _table(
        ["组", *b["hit@5_by_type"]],
        [[g, *map(_percent, groups[g]["hit@5_by_type"].values())] for g in GROUPS],
    )
    lines += ["每次运行（含无答案查询与失败运行）：", ""]
    lines += _table(
        [
            "组",
            "运行",
            "失败率",
            "其中模型错误",
            "输入 token",
            "工具调用",
            "耗时中位数",
            "无答案查询正确拒答",
        ],  # fmt: skip
        [
            [
                g,
                str(row["runs"]),
                _percent(row["failed_runs"] / row["runs"]),
                str(row["model_errors"]),
                f"{row['input_tokens']:.0f}",
                f"{row['tool_calls']:.1f}",
                f"{row['elapsed_ms_median'] / 1000:.1f} s",
                f"{row['correct_refusals']}/{row['no_answer_runs']}",
            ]
            for g, row in groups.items()
        ],
    )
    retries = "，".join(f"{k} {n} 次" for k, n in summary["retries"].items()) or "无"
    lines += [
        f"丢弃并重试的尝试：{retries}；"
        f"它们另外用了 {summary['retry_input_tokens']} 个输入 token。",
    ]
    return "\n".join(lines) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("runs", type=Path)
    path = parser.parse_args().runs
    config, runs, retries = load_log(path)
    if config["queries_sha256"] != queries_digest():
        raise SystemExit("queries.json 和运行时的不是同一个版本")
    queries = {query.id: query for query in load_queries()}
    summary = summarize(config, runs, retries, queries)
    markdown = render(summary)
    path.with_suffix(".summary.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=1) + "\n", encoding="utf-8"
    )
    path.with_suffix(".md").write_text(markdown, encoding="utf-8")
    print(markdown)


if __name__ == "__main__":
    main()
