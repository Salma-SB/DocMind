"""Step 3 – Summarization.

``create_ai_enhanced_summary`` and ``summarise_chunks`` come from the notebook
(``summmarise_chunks``). Two defects were fixed:

1. The ``YOUR TASK … SEARCHABLE DESCRIPTION:`` instructions were indented
   inside the ``for table in tables`` loop, so they were repeated per table and
   missing for image-only chunks. They are now appended exactly once.
2. The exception branch computed a fallback but returned ``None``. Errors now
   propagate so the caller records them and falls back to raw text (the
   notebook's effective behaviour), instead of silently swallowing them.

``create_document_summary`` is an addition (the notebook had no document-level
summary); it reuses the same LLM and can be disabled with
``DOCUMENT_SUMMARY_ENABLED=false``.
"""

from __future__ import annotations

import json
import logging
import time
from typing import Any, Callable, List

from langchain_core.documents import Document
from langchain_core.messages import HumanMessage

from app.chunking.chunker import chunk_metadata, separate_content_types
from app.core.config import get_settings
from app.llm.factory import clean_llm_text, get_chat_model

logger = logging.getLogger(__name__)

SUMMARY_TASK_INSTRUCTIONS = """
YOUR TASK:
Generate a comprehensive,searchable description that covers:

1. Key facts, numbers, and data points from text and tables
2. Main topics and concepts discussed
3. Questions this content could answer
4. Visual content analysis (charts, diagrams, patterns in images)
5. Alternative search terms users might use

Make it detailed and searchable - prioritize findability over brevity.

SEARCHABLE DESCRIPTION:"""


def build_summary_prompt(text: str, tables: List[str]) -> str:
    prompt_text = f"""You are creating a searchable description for document content retrieval.

CONTENT TO ANALYSE:
TEXT CONTENT:
{text}

"""
    if tables:
        prompt_text += "TABLES:\n"
        for i, table in enumerate(tables):
            prompt_text += f"Table {i+1}:\n{table}\n\n"
    prompt_text += SUMMARY_TASK_INSTRUCTIONS
    return prompt_text


def create_ai_enhanced_summary(text: str, tables: List[str], images: List[str]) -> str:
    """Create AI-enhanced summary for mixed content (raises on failure)."""
    llm = get_chat_model()
    message_content: list[dict[str, Any]] = [{"type": "text", "text": build_summary_prompt(text, tables)}]
    for image_base64 in images:
        message_content.append(
            {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{image_base64}"}}
        )
    response = llm.invoke([HumanMessage(content=message_content)])
    content, _ = clean_llm_text(response.content)
    if not content:
        raise ValueError("create_ai_enhanced_summary returned nothing")
    return content


def summarise_chunks(
    chunks,
    chunk_ids: list[str],
    base_metadata: dict[str, Any],
    on_progress: Callable[[int, int], None] | None = None,
) -> tuple[list[Document], list[dict[str, Any]]]:
    """Process all chunks with AI summaries (notebook ``summmarise_chunks``).

    Returns the LangChain documents (same ``page_content`` / ``original_content``
    layout as the notebook, plus source metadata) and a per-chunk report of what
    was actually done.
    """
    settings = get_settings()
    langchain_documents: list[Document] = []
    report: list[dict[str, Any]] = []
    total = len(chunks)

    for i, chunk in enumerate(chunks):
        if on_progress:
            on_progress(i + 1, total)
        content_data = separate_content_types(chunk)
        meta = chunk_metadata(chunk)
        entry: dict[str, Any] = {
            "chunk_id": chunk_ids[i],
            "index": i,
            "content_types": content_data["types"],
            "method": "raw_text",
            "error": None,
            "duration_ms": None,
        }

        if (content_data["tables"] or content_data["images"]) and settings.summarization_enabled:
            t0 = time.perf_counter()
            try:
                enhanced_content = create_ai_enhanced_summary(
                    content_data["text"], content_data["tables"], content_data["images"]
                )
                entry["method"] = "ai_summary"
            except Exception as e:  # notebook behaviour: fall back to raw text
                logger.warning("AI summary failed for chunk %s: %s", chunk_ids[i], e)
                enhanced_content = content_data["text"]
                entry["method"] = "fallback_raw_text"
                entry["error"] = f"{type(e).__name__}: {e}"
            entry["duration_ms"] = round((time.perf_counter() - t0) * 1000, 1)
        else:
            enhanced_content = content_data["text"]

        entry["enhanced_content"] = enhanced_content
        report.append(entry)

        doc = Document(
            id=chunk_ids[i],
            page_content=enhanced_content,
            metadata={
                **base_metadata,
                "chunk_id": chunk_ids[i],
                "chunk_index": i,
                "page_numbers": ",".join(str(p) for p in meta["pages"]),
                "page_start": meta["pages"][0] if meta["pages"] else 0,
                "page_end": meta["pages"][-1] if meta["pages"] else 0,
                "content_types": ",".join(content_data["types"]),
                "char_count": len(content_data["text"]),
                "summarized": entry["method"] == "ai_summary",
                "original_content": json.dumps(
                    {
                        "raw_text": content_data["text"],
                        "tables_html": content_data["tables"],
                        "images_base64": content_data["images"],
                    }
                ),
            },
        )
        langchain_documents.append(doc)

    return langchain_documents, report


DOCUMENT_SUMMARY_PROMPT = """You are summarizing a document for a knowledge base.

DOCUMENT: {filename}

CONTENT:
{content}

Write a concise summary (5-10 sentences) of the document's purpose, main topics,
key findings and important numbers. Use only the content above. Do not invent anything.

SUMMARY:"""


def create_document_summary(filename: str, documents: list[Document]) -> dict[str, Any]:
    settings = get_settings()
    joined = "\n\n".join(d.page_content for d in documents)
    limit = settings.document_summary_max_input_chars
    prompt = DOCUMENT_SUMMARY_PROMPT.format(filename=filename, content=joined[:limit])
    response = get_chat_model().invoke([HumanMessage(content=prompt)])
    summary, _ = clean_llm_text(response.content)
    return {
        "summary": summary,
        "input_characters": min(len(joined), limit),
        "source_characters": len(joined),
        "input_truncated": len(joined) > limit,
    }
