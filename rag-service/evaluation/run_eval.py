"""Run the hand-written evaluation questions (``queries.py``) through the pipeline.

    python -m evaluation.run_eval [--pdf PATH] [--project eval] [--skip-ingest]

Writes ``evaluation/results/eval_<timestamp>.json`` with, for each question,
the expected answer next to the real answer, retrieved chunks and scores, so
the results can be checked by hand (as the original queries.py intended).
"""

import argparse
import json
from datetime import datetime
from pathlib import Path

from app.pipeline.ingest import run_ingestion
from app.pipeline.query import run_query
from app.pipeline.tracker import PipelineTracker
from evaluation.queries import QUERIES

ROOT = Path(__file__).resolve().parents[2]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--pdf", default=str(ROOT / "docs" / "NIPS-2017-attention-is-all-you-need-Paper.pdf"))
    ap.add_argument("--project", default="eval")
    ap.add_argument("--skip-ingest", action="store_true")
    args = ap.parse_args()

    if not args.skip_ingest:
        t = PipelineTracker("ingestion")
        res = run_ingestion(t, args.pdf, args.project, "evaldoc", Path(args.pdf).name)
        print("Ingestion:", res["status"], res.get("chunk_count"), "chunks")
        if res["status"] != "completed":
            raise SystemExit(res["error"])

    rows = []
    for q in QUERIES:
        out = run_query(args.project, q["question"])
        rows.append(
            {
                "category": q["category"],
                "question": q["question"],
                "expected": q["expected"],
                "answer": out["answer"],
                "status": out["status"],
                "retrieved": [(r["chunk_id"], r["similarity"], r["pages"]) for r in out["retrieved"]],
            }
        )
        print(f"[{q['category']}] {q['question']}\n  -> {out['answer'][:160]!r}\n")

    out_dir = Path(__file__).parent / "results"
    out_dir.mkdir(exist_ok=True)
    path = out_dir / f"eval_{datetime.now():%Y%m%d_%H%M%S}.json"
    path.write_text(json.dumps(rows, indent=2, ensure_ascii=False), encoding="utf-8")
    print("Saved", path)


if __name__ == "__main__":
    main()
