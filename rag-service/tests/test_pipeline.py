"""Pipeline tests on real components (unstructured, MiniLM, Chroma) with text documents.

Only the chat model is replaced by a test double, because these tests must
run offline; the real LLM path is covered by ``test_real_pdf.py`` (slow).
"""

import pytest

from app.generation.prompt import NO_CONTEXT_ANSWER
from app.pipeline.ingest import run_ingestion
from app.pipeline.query import run_query
from app.pipeline.tracker import INGESTION_STAGES, PipelineTracker
from app.vectorstore import store


@pytest.fixture
def ingested(text_doc, fake_llm):
    fake_llm("This document describes the Transformer.")
    t = PipelineTracker("ingestion")
    result = run_ingestion(t, str(text_doc), "projA", "doc1", "notes.txt")
    return result, t.trace


def test_ingestion_runs_every_stage_with_real_outputs(ingested):
    result, trace = ingested
    assert result["status"] == "completed", trace["error"]
    assert [s["name"] for s in trace["stages"]] == INGESTION_STAGES
    assert all(s["status"] == "completed" for s in trace["stages"])
    st = {s["name"]: s for s in trace["stages"]}

    assert "attention mechanisms" in st["ingestion"]["output"]["extracted_text"]
    chunks = st["chunking"]["output"]["chunks"]
    assert st["chunking"]["output"]["total_chunks"] == len(chunks) >= 1
    assert chunks[0]["chunk_id"] == "doc1-0000"
    summ = st["summarization"]["output"]
    assert summ["raw_text_chunks"] == len(chunks)  # text-only chunks are not sent to the LLM
    assert summ["document_summary"]["summary"] == "This document describes the Transformer."
    emb = st["embeddings"]["output"]
    assert emb["model"] == "sentence-transformers/all-MiniLM-L6-v2"
    assert emb["dimensions"] == 384 and len(emb["vectors"][0]["head"]) == 8
    vs = st["vector_storage"]["output"]
    assert vs["stored_ids"] == [c["chunk_id"] for c in chunks]
    assert all(s["duration_ms"] is not None for s in trace["stages"])


def test_query_retrieves_with_scores_and_cites(ingested, fake_llm):
    fake_llm("It was trained on 8 P100 GPUs [Document 1].")
    out = run_query("projA", "How many GPUs were used?")
    assert out["status"] == "completed", out["error"]
    assert out["answer"].startswith("It was trained")
    r = out["retrieved"][0]
    assert r["document_id"] == "doc1" and r["filename"] == "notes.txt"
    assert 0 < r["similarity"] <= 1
    assert out["citations"][0]["cited_in_answer"] is True
    names = {s["name"]: s for s in out["trace"]["stages"]}
    assert "How many GPUs were used?" in names["augmentation"]["output"]["prompt_text"]
    assert names["generation"]["input"]["model"]


def test_project_isolation(ingested, fake_llm):
    fake_llm("unused")
    out = run_query("projB", "How many GPUs were used?")
    assert out["retrieved"] == []
    assert out["answer"] == NO_CONTEXT_ANSWER
    stages = {s["name"]: s["status"] for s in out["trace"]["stages"]}
    assert stages == {"retrieval": "completed", "augmentation": "skipped", "generation": "skipped"}


def test_reingest_replaces_and_delete_removes_vectors(ingested, text_doc, fake_llm):
    fake_llm("again")
    t = PipelineTracker("ingestion")
    run_ingestion(t, str(text_doc), "projA", "doc1", "notes.txt")
    vs = t.trace["stages"][-1]
    assert any("Replaced" in w for w in vs["warnings"])
    n = len(store.list_document_chunks("projA", "doc1"))
    assert n >= 1
    assert store.delete_document("projA", "doc1") == n
    assert store.list_document_chunks("projA", "doc1") == []


def test_generation_failure_is_recorded(ingested, monkeypatch):
    class Broken:
        def invoke(self, *_):
            raise ConnectionError("LLM unreachable")

    monkeypatch.setattr("app.generation.generator.get_chat_model", lambda: Broken())
    out = run_query("projA", "How many GPUs?")
    assert out["status"] == "failed"
    gen = {s["name"]: s for s in out["trace"]["stages"]}["generation"]
    assert gen["status"] == "failed" and "LLM unreachable" in gen["errors"][0]
    assert out["answer"].startswith("Sorry")


def test_empty_document_fails_at_ingestion(tmp_path, fake_llm):
    fake_llm("x")
    p = tmp_path / "empty.txt"
    p.write_text("   \n", encoding="utf-8")
    t = PipelineTracker("ingestion")
    res = run_ingestion(t, str(p), "projC", "doc9", "empty.txt")
    assert res["status"] == "failed"
    st = {s["name"]: s["status"] for s in t.trace["stages"]}
    assert st["ingestion"] == "failed" and st["chunking"] == "skipped"


def test_unsupported_extension(tmp_path):
    p = tmp_path / "x.exe"
    p.write_bytes(b"MZ")
    t = PipelineTracker("ingestion")
    res = run_ingestion(t, str(p), "projC", "doc8", "x.exe")
    assert res["status"] == "failed" and "Unsupported file type" in res["error"]
