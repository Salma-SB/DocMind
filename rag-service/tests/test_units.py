"""Unit tests for the pieces moved out of the notebook."""

import json

import pytest
from langchain_core.documents import Document
from unstructured.documents.elements import CompositeElement, ElementMetadata, Image, Table, Text

from app.chunking.chunker import chunk_metadata, separate_content_types
from app.generation.generator import build_citations, cited_indices
from app.generation.prompt import build_prompt
from app.llm.factory import clean_llm_text
from app.pipeline.tracker import PipelineTracker
from app.summarization.summarizer import SUMMARY_TASK_INSTRUCTIONS, build_summary_prompt


def _composite():
    t = Table("a b", metadata=ElementMetadata(text_as_html="<table><tr><td>a</td></tr></table>", page_number=2))
    i = Image("fig", metadata=ElementMetadata(image_base64="QUJD", page_number=3))
    x = Text("hello", metadata=ElementMetadata(page_number=2))
    return CompositeElement("hello a b", metadata=ElementMetadata(orig_elements=[x, t, i], page_number=2))


def test_separate_content_types_detects_tables_and_images():
    data = separate_content_types(_composite())
    assert data["types"] == ["image", "table", "text"]
    assert data["tables"] == ["<table><tr><td>a</td></tr></table>"]
    assert data["images"] == ["QUJD"]


def test_chunk_metadata_pages_and_types():
    meta = chunk_metadata(_composite())
    assert meta["pages"] == [2, 3]
    assert meta["element_types"] == {"UncategorizedText": 1, "Table": 1, "Image": 1}


@pytest.mark.parametrize("tables", [[], ["<t1/>"], ["<t1/>", "<t2/>"]])
def test_summary_prompt_contains_task_exactly_once(tables):
    # Regression for the notebook bug: instructions were inside the tables loop.
    prompt = build_summary_prompt("some text", tables)
    assert prompt.count("YOUR TASK:") == 1
    assert prompt.endswith(SUMMARY_TASK_INSTRUCTIONS)
    for t in tables:
        assert t in prompt


def test_clean_llm_text_strips_reasoning():
    assert clean_llm_text("<think>hmm</think>\nAnswer") == ("Answer", True)
    assert clean_llm_text("Answer") == ("Answer", False)


def test_build_prompt_keeps_original_template_and_sources():
    doc = Document(
        id="d1-0000",
        page_content="summary",
        metadata={
            "filename": "paper.pdf",
            "page_numbers": "3,4",
            "original_content": json.dumps({"raw_text": "RAW", "tables_html": ["<table/>"], "images_base64": ["IMG"]}),
        },
    )
    p = build_prompt("What?", [doc])
    assert p["prompt_text"].startswith("Based on the following documents, please answer this question: What?")
    assert "--- Document 1 (source: paper.pdf, pages 3,4) ---" in p["prompt_text"]
    assert "TEXT:\nRAW" in p["prompt_text"] and "Table 1:\n<table/>" in p["prompt_text"]
    assert "I don't have enough information to answer this question." in p["prompt_text"]
    assert p["images"] == ["IMG"]


def test_citations_flag_cited_documents():
    retrieved = [
        {"rank": 1, "chunk_id": "a", "document_id": "d", "filename": "f", "pages": [1], "similarity": 0.9, "raw_text": "x", "content": "x"},
        {"rank": 2, "chunk_id": "b", "document_id": "d", "filename": "f", "pages": [2], "similarity": 0.8, "raw_text": "y", "content": "y"},
    ]
    assert cited_indices("see [Document 2] and [document 2]") == {2}
    cites = build_citations("Per [Document 2].", retrieved)
    assert [c["cited_in_answer"] for c in cites] == [False, True]


def test_tracker_records_success_failure_and_skips():
    t = PipelineTracker("query")
    t.start()
    with t.stage("retrieval", query="q") as st:
        st.set_output(result_count=0)
        st.warn("empty")
    with pytest.raises(RuntimeError):
        with t.stage("augmentation"):
            raise RuntimeError("boom")
    t.finish(error="boom")
    stages = {s["name"]: s for s in t.trace["stages"]}
    assert stages["retrieval"]["status"] == "completed"
    assert stages["retrieval"]["input"] == {"query": "q"}
    assert stages["retrieval"]["warnings"] == ["empty"]
    assert stages["augmentation"]["status"] == "failed"
    assert "RuntimeError: boom" in stages["augmentation"]["errors"][0]
    assert stages["generation"]["status"] == "skipped"
    assert t.trace["status"] == "failed" and t.trace["duration_ms"] is not None
