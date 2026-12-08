"""Automatic scoring of RAG answers with an LLM judge.

Pure Python (no dependency on the service or on LangChain) so it can be unit
tested in isolation: the judge is any callable ``prompt -> raw text``.

Three metrics per question, in the spirit of RAGAS but kept transparent:

* **correctness** (0, 0.5, 1) – does the answer match the expected answer?
* **faithfulness** (0 or 1) – is every claim in the answer supported by the
  retrieved context? (i.e. no hallucination)
* **context_recall** (0 or 1) – did retrieval bring back the information
  needed to answer? Separates retrieval failures from generation failures.

Out-of-scope questions are scored on **refusal** instead: the RAG must say it
does not know. In-scope questions that get a refusal are counted as
``false_refusal``.
"""

from __future__ import annotations

import json
import re
from collections import defaultdict
from statistics import mean, median
from typing import Any, Callable

REFUSAL_PATTERNS = (
    "don't have enough information",
    "do not have enough information",
    "not enough information",
    "cannot answer",
    "can't answer",
    "not mentioned in the",
    "does not contain",
    "doesn't contain",
    "no information",
)

JUDGE_PROMPT = """You are a strict evaluator of a retrieval-augmented question answering system.

QUESTION:
{question}

EXPECTED ANSWER (ground truth):
{expected}

RETRIEVED CONTEXT (what the system was given):
{context}

SYSTEM ANSWER:
{answer}

Score the system on three criteria:
1. "correctness": 1 if the system answer contains the key facts of the expected answer, 0.5 if it is partially correct or incomplete, 0 if wrong or missing.
2. "faithfulness": 1 if every factual claim in the system answer is supported by the retrieved context, 0 if it states anything not supported by the context.
3. "context_recall": 1 if the retrieved context contains the information needed to produce the expected answer, 0 otherwise.

Reply with ONLY a JSON object, no other text:
{{"correctness": <0|0.5|1>, "faithfulness": <0|1>, "context_recall": <0|1>, "reason": "<one short sentence>"}}"""

MAX_CONTEXT_CHARS = 12_000

_THINK_RE = re.compile(r"<think>.*?</think>", re.DOTALL | re.IGNORECASE)
_JSON_RE = re.compile(r"\{.*\}", re.DOTALL)


def is_refusal(answer: str) -> bool:
    text = (answer or "").lower().replace("’", "'")
    return any(p in text for p in REFUSAL_PATTERNS)


def format_context(retrieved: list[dict[str, Any]], max_chars: int = MAX_CONTEXT_CHARS) -> str:
    parts = []
    for r in retrieved:
        pages = ",".join(str(p) for p in r.get("pages") or [])
        body = r.get("content") or r.get("raw_text") or ""
        parts.append(f"[chunk {r.get('rank', '?')}, pages {pages or '?'}]\n{body}")
    text = "\n\n".join(parts)
    return text if len(text) <= max_chars else text[:max_chars] + "\n[...truncated]"


def build_judge_prompt(question: str, expected: str, answer: str, retrieved: list[dict[str, Any]]) -> str:
    return JUDGE_PROMPT.format(
        question=question,
        expected=expected,
        context=format_context(retrieved) or "(nothing retrieved)",
        answer=answer,
    )


def _snap(value: Any, allowed: tuple[float, ...]) -> float:
    v = float(value)
    return min(allowed, key=lambda a: abs(a - v))


def parse_verdict(raw: str) -> dict[str, Any]:
    """Extract the judge's JSON verdict; tolerant of <think> blocks and prose around it."""
    text = _THINK_RE.sub("", raw or "")
    match = _JSON_RE.search(text)
    if not match:
        raise ValueError(f"No JSON object in judge output: {raw[:200]!r}")
    data = json.loads(match.group(0))
    return {
        "correctness": _snap(data["correctness"], (0.0, 0.5, 1.0)),
        "faithfulness": _snap(data["faithfulness"], (0.0, 1.0)),
        "context_recall": _snap(data["context_recall"], (0.0, 1.0)),
        "reason": str(data.get("reason", ""))[:300],
    }


def score_row(row: dict[str, Any], judge: Callable[[str], str]) -> dict[str, Any]:
    """Score one evaluated question. ``row`` needs category, question, expected, answer, retrieved."""
    refused = is_refusal(row["answer"])
    if row["category"] == "out_of_scope":
        return {**row, "refused": refused, "refusal_ok": refused, "judge": None}

    try:
        verdict = parse_verdict(judge(build_judge_prompt(row["question"], row["expected"], row["answer"], row["retrieved"])))
    except Exception as exc:  # judge failure is recorded, never silently scored
        verdict = {"error": f"{type(exc).__name__}: {exc}"}
    return {**row, "refused": refused, "false_refusal": refused, "judge": verdict}


def _avg(values: list[float]) -> float | None:
    return round(mean(values), 3) if values else None


def aggregate(scored: list[dict[str, Any]]) -> dict[str, Any]:
    """Overall and per-category averages for one configuration."""
    judged = [r for r in scored if r.get("judge") and "error" not in r["judge"]]
    oos = [r for r in scored if r["category"] == "out_of_scope"]
    in_scope = [r for r in scored if r["category"] != "out_of_scope"]

    by_cat: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for r in judged:
        by_cat[r["category"]].append(r)

    latencies = [r["latency_s"] for r in scored if r.get("latency_s") is not None]
    return {
        "questions": len(scored),
        "correctness": _avg([r["judge"]["correctness"] for r in judged]),
        "faithfulness": _avg([r["judge"]["faithfulness"] for r in judged]),
        "context_recall": _avg([r["judge"]["context_recall"] for r in judged]),
        "refusal_accuracy": _avg([1.0 if r["refusal_ok"] else 0.0 for r in oos]),
        "false_refusal_rate": _avg([1.0 if r["false_refusal"] else 0.0 for r in in_scope]),
        "judge_errors": sum(1 for r in scored if r.get("judge") and "error" in r["judge"]),
        "median_latency_s": round(median(latencies), 2) if latencies else None,
        "by_category": {
            cat: {
                "n": len(rows),
                "correctness": _avg([r["judge"]["correctness"] for r in rows]),
                "context_recall": _avg([r["judge"]["context_recall"] for r in rows]),
            }
            for cat, rows in sorted(by_cat.items())
        },
    }


def _pct(v: float | None) -> str:
    return "–" if v is None else f"{v * 100:.0f}%"


def render_report(summaries: dict[str, dict[str, Any]], meta: dict[str, Any]) -> str:
    """Markdown report comparing configurations."""
    lines = [
        "# DocMind RAG evaluation report",
        "",
        f"- **Document:** {meta['document']}",
        f"- **Questions:** {meta['questions']} ({meta['in_scope']} answerable + {meta['out_of_scope']} out of scope), see `queries.py`",
        f"- **Generation model:** `{meta['generation_model']}` · **Judge model:** `{meta['judge_model']}`",
        f"- **Run:** {meta['run_at']}",
        "",
        "## Results by retrieval configuration",
        "",
        "| Retrieval | Correctness | Faithfulness | Context recall | Refusal accuracy | False refusals | Median latency |",
        "|---|---|---|---|---|---|---|",
    ]
    for name, s in summaries.items():
        lat = "–" if s["median_latency_s"] is None else f"{s['median_latency_s']} s"
        lines.append(
            f"| `{name}` | {_pct(s['correctness'])} | {_pct(s['faithfulness'])} | {_pct(s['context_recall'])} "
            f"| {_pct(s['refusal_accuracy'])} | {_pct(s['false_refusal_rate'])} | {lat} |"
        )

    cats = sorted({c for s in summaries.values() for c in s["by_category"]})
    lines += ["", "## Correctness by question type", "", "| Retrieval | " + " | ".join(cats) + " |", "|---" * (len(cats) + 1) + "|"]
    for name, s in summaries.items():
        cells = [_pct(s["by_category"].get(c, {}).get("correctness")) for c in cats]
        lines.append(f"| `{name}` | " + " | ".join(cells) + " |")

    lines += [
        "",
        "## How to read this",
        "",
        "- **Correctness**: answer matches the expected answer (1 / 0.5 / 0, judged by an LLM).",
        "- **Faithfulness**: every claim in the answer is supported by the retrieved chunks (no hallucination).",
        "- **Context recall**: retrieval returned the information needed. Low recall with high faithfulness means retrieval, not the LLM, is the bottleneck.",
        "- **Refusal accuracy**: out-of-scope questions correctly answered with \"I don't have enough information\".",
        "- **False refusals**: answerable questions where the system wrongly refused.",
    ]
    if any(s["judge_errors"] for s in summaries.values()):
        lines.append(f"- Judge errors (excluded from averages): " + ", ".join(f"`{n}`: {s['judge_errors']}" for n, s in summaries.items()))
    lines += ["", "Reproduce: `cd rag-service && python -m evaluation.score_eval`", ""]
    return "\n".join(lines)
