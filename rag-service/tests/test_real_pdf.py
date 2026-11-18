"""Regression test against the notebook's own output (``evaluation/baseline_chunks_export.json``).

Runs the real hi_res parser on the sample paper and the real Groq LLM.
    pytest -m slow -s
"""

import json
from pathlib import Path

import pytest

from app.core.config import get_settings
from app.pipeline.ingest import run_ingestion
from app.pipeline.query import run_query
from app.pipeline.tracker import PipelineTracker
from tests.conftest import SAMPLE_PDF

BASELINE = json.loads(
    (Path(__file__).resolve().parents[1] / "evaluation" / "baseline_chunks_export.json").read_text(encoding="utf-8")
)

pytestmark = pytest.mark.slow


@pytest.fixture(scope="module")
def paper_trace():
    if not get_settings().groq_api_key:
        pytest.skip("GROQ_API_KEY not configured")
    t = PipelineTracker("ingestion")
    res = run_ingestion(t, str(SAMPLE_PDF), "slowP", "paper", SAMPLE_PDF.name)
    for s in t.trace["stages"]:
        print(f"{s['name']:15} {s['status']:10} {s['duration_ms']} ms  warnings={len(s['warnings'])}")
    assert res["status"] == "completed", t.trace["error"]
    return t.trace


def _stage(trace, name):
    return next(s for s in trace["stages"] if s["name"] == name)


def test_chunking_matches_notebook_baseline(paper_trace):
    chunks = _stage(paper_trace, "chunking")["output"]["chunks"]
    assert len(chunks) == len(BASELINE)
    for new, old in zip(chunks, BASELINE):
        oc = old["metadata"]["original_content"]
        assert new["text"] == oc["raw_text"]
        assert len(new["tables_html"]) == len(oc["tables_html"])
        assert len(new["images_base64"]) == len(oc["images_base64"])
        assert new["pages"], "every chunk should carry page numbers"


def test_summaries_only_for_mixed_chunks(paper_trace):
    out = _stage(paper_trace, "summarization")["output"]
    expected_ai = sum(
        1 for c in BASELINE if c["metadata"]["original_content"]["tables_html"] or c["metadata"]["original_content"]["images_base64"]
    )
    assert out["ai_summaries"] + out["fallbacks"] == expected_ai
    assert out["ai_summaries"] >= 1
    assert out["document_summary"] and out["document_summary"]["summary"]


@pytest.mark.parametrize(
    "question,needle",
    [
        ("How many layers do the encoder and the decoder have?", "6"),
        ("What BLEU scores does the big Transformer reach on English-German and English-French?", "28.4"),
    ],
)
def test_real_answers_are_grounded(paper_trace, question, needle):
    out = run_query("slowP", question)
    print("\nQ:", question, "\nA:", out["answer"][:500])
    assert out["status"] == "completed", out["error"]
    assert needle in out["answer"]
    assert out["citations"] and all(c["filename"] == SAMPLE_PDF.name for c in out["citations"])
