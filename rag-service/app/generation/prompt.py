"""Step 7 – Context augmentation.

This is the prompt-building half of the notebook's ``generate_final_answer``,
split out so the exact prompt sent to the LLM can be shown in the trace.

Changes vs. the notebook, both required for citations:
* each ``--- Document i ---`` header now names its source file and pages;
* one sentence asks the model to cite ``[Document i]``.
The rest of the template (TEXT / TABLES sections, images attached, the
"I don't have enough information" instruction) is unchanged.
"""

from __future__ import annotations

import json
from typing import Any

from langchain_core.documents import Document

PROMPT_TEMPLATE = """Based on the following documents, please answer this question: {query}

CONTENT TO ANALYZE:
{context}
Please provide a clear, comprehensive answer using the text, tables, and images above.
When you use information from a document, cite it inline as [Document N].
If the documents don't contain enough information to answer, say "I don't have enough information to answer this question." Do not invent anything.

ANSWER:"""

NO_CONTEXT_ANSWER = "I don't have enough information to answer this question."


def _source_label(meta: dict[str, Any]) -> str:
    parts = []
    if meta.get("filename"):
        parts.append(f"source: {meta['filename']}")
    pages = meta.get("page_numbers")
    if pages:
        parts.append(f"page{'s' if ',' in str(pages) else ''} {pages}")
    return f" ({', '.join(parts)})" if parts else ""


def build_context(chunks: list[Document]) -> tuple[str, list[str], list[dict[str, Any]]]:
    """Return (context text, all images base64, per-document description)."""
    context = ""
    all_images: list[str] = []
    described: list[dict[str, Any]] = []
    for i, chunk in enumerate(chunks):
        context += f"--- Document {i+1}{_source_label(chunk.metadata)} ---\n"
        n_tables = n_images = 0
        if "original_content" in chunk.metadata:
            original_data = json.loads(chunk.metadata["original_content"])
            raw_text = original_data.get("raw_text", "")
            if raw_text:
                context += f"TEXT:\n{raw_text}\n\n"
            tables_html = original_data.get("tables_html", [])
            if tables_html:
                context += "TABLES:\n"
                for j, table in enumerate(tables_html):
                    context += f"Table {j+1}:\n{table}\n\n"
            images = original_data.get("images_base64", [])
            all_images.extend(images)
            n_tables, n_images = len(tables_html), len(images)
        else:
            context += f"TEXT:\n{chunk.page_content}\n\n"
        context += "\n"
        described.append(
            {
                "label": f"Document {i+1}",
                "chunk_id": chunk.id,
                "filename": chunk.metadata.get("filename"),
                "pages": chunk.metadata.get("page_numbers"),
                "tables": n_tables,
                "images": n_images,
            }
        )
    return context, all_images, described


def build_prompt(query: str, chunks: list[Document]) -> dict[str, Any]:
    context, images, described = build_context(chunks)
    prompt_text = PROMPT_TEMPLATE.format(query=query, context=context)
    return {
        "prompt_text": prompt_text,
        "context_text": context,
        "images": images,
        "documents": described,
        "template": PROMPT_TEMPLATE,
    }
