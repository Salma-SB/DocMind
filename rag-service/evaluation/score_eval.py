"""Automatically score the RAG pipeline on ``queries.py`` and compare retrieval settings.

    python -m evaluation.score_eval [--configs mmr:3,similarity:3,mmr:5] [--skip-ingest] [--limit N]

Needs GROQ_API_KEY (same .env as the service). The judge model defaults to the
generation model; set JUDGE_MODEL to use a different (ideally stronger) one.

Writes:
* ``evaluation/REPORT.md`` – the comparison table (committed, shown in the README);
* ``evaluation/results/scored_<timestamp>.json`` – every answer, chunk and verdict.
"""

from __future__ import annotations

import argparse
import json
import os
import time
from datetime import datetime
from pathlib import Path

from app.core.config import get_settings
from app.llm.factory import clean_llm_text
from app.pipeline.ingest import run_ingestion
from app.pipeline.query import run_query
from app.pipeline.tracker import PipelineTracker
from evaluation.queries import QUERIES
from evaluation.scoring import aggregate, render_report, score_row

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
DEFAULT_PDF = ROOT / "docs" / "NIPS-2017-attention-is-all-you-need-Paper.pdf"


def make_judge(model: str):
    from langchain_openai import ChatOpenAI

    s = get_settings()
    if not s.groq_api_key:
        raise SystemExit("GROQ_API_KEY is not set (rag-service/.env).")
    llm = ChatOpenAI(
        model=model,
        api_key=s.groq_api_key,
        base_url=s.llm_base_url,
        temperature=0,
        max_tokens=800,
        timeout=s.llm_timeout_seconds,
        max_retries=4,
    )
    return lambda prompt: clean_llm_text(llm.invoke(prompt).content)[0]


def parse_configs(spec: str) -> list[tuple[str, int]]:
    out = []
    for item in spec.split(","):
        search_type, k = item.strip().split(":")
        if search_type not in {"mmr", "similarity"}:
            raise SystemExit(f"Unknown search type {search_type!r}")
        out.append((search_type, int(k)))
    return out


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--pdf", type=Path, default=DEFAULT_PDF)
    ap.add_argument("--project", default="eval")
    ap.add_argument("--skip-ingest", action="store_true", help="reuse a project already ingested by a previous run")
    ap.add_argument("--configs", default="mmr:3,similarity:3,mmr:5", help="comma-separated search_type:k")
    ap.add_argument("--limit", type=int, help="only the first N questions (quick smoke run)")
    ap.add_argument("--pause", type=float, default=1.0, help="seconds between LLM calls (rate limits)")
    args = ap.parse_args()

    settings = get_settings()
    judge_model = os.getenv("JUDGE_MODEL") or settings.llm_model
    judge = make_judge(judge_model)
    queries = QUERIES[: args.limit] if args.limit else QUERIES

    if not args.skip_ingest:
        t = PipelineTracker("ingestion")
        res = run_ingestion(t, str(args.pdf), args.project, "evaldoc", args.pdf.name)
        print("Ingestion:", res["status"], res.get("chunk_count"), "chunks")
        if res["status"] != "completed":
            raise SystemExit(res.get("error"))

    all_rows, summaries = {}, {}
    for search_type, k in parse_configs(args.configs):
        name = f"{search_type} k={k}"
        print(f"\n=== {name} ===")
        rows = []
        for q in queries:
            started = time.perf_counter()
            out = run_query(args.project, q["question"], search_type=search_type, k=k)
            latency = round(time.perf_counter() - started, 2)
            row = {
                **q,
                "answer": out["answer"],
                "status": out["status"],
                "latency_s": latency,
                "retrieved": [
                    {"rank": r["rank"], "pages": r["pages"], "similarity": r["similarity"], "content": r["content"]}
                    for r in out["retrieved"]
                ],
            }
            scored = score_row(row, judge)
            verdict = scored["judge"] or {"refusal_ok": scored["refusal_ok"]}
            print(f"[{q['category']}] {q['question'][:70]} -> {verdict}")
            rows.append(scored)
            time.sleep(args.pause)
        all_rows[name] = rows
        summaries[name] = aggregate(rows)

    meta = {
        "document": args.pdf.name,
        "questions": len(queries),
        "in_scope": sum(q["category"] != "out_of_scope" for q in queries),
        "out_of_scope": sum(q["category"] == "out_of_scope" for q in queries),
        "generation_model": settings.active_llm_model,
        "judge_model": judge_model,
        "run_at": f"{datetime.now():%Y-%m-%d %H:%M}",
    }
    (HERE / "REPORT.md").write_text(render_report(summaries, meta), encoding="utf-8")

    out_dir = HERE / "results"
    out_dir.mkdir(exist_ok=True)
    path = out_dir / f"scored_{datetime.now():%Y%m%d_%H%M%S}.json"
    path.write_text(json.dumps({"meta": meta, "summaries": summaries, "rows": all_rows}, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"\nReport: {HERE / 'REPORT.md'}\nDetails: {path}")


if __name__ == "__main__":
    main()
