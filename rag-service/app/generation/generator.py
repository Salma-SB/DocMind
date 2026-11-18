"""Step 8 – Generation.

The LLM-call half of the notebook's ``generate_final_answer``: text prompt plus
every retrieved image sent as a multimodal ``HumanMessage``. Errors are raised
to the pipeline (which records them in the trace) instead of being hidden
behind a generic string.
"""

from __future__ import annotations

import re
from typing import Any

from langchain_core.messages import HumanMessage

from app.llm.factory import clean_llm_text, get_chat_model, usage_of

ERROR_ANSWER = "Sorry, I encountered an error while generating the answer."
_CITATION_RE = re.compile(r"\[Document\s+(\d+)\]", re.IGNORECASE)


def generate_answer(prompt_text: str, images: list[str]) -> dict[str, Any]:
    llm = get_chat_model()
    message_content: list[dict[str, Any]] = [{"type": "text", "text": prompt_text}]
    for image_base64 in images:
        message_content.append(
            {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{image_base64}"}}
        )
    response = llm.invoke([HumanMessage(content=message_content)])
    answer, stripped = clean_llm_text(response.content)
    return {
        "answer": answer,
        "reasoning_stripped": stripped,
        "usage": usage_of(response),
        "response_metadata": {
            k: v
            for k, v in (getattr(response, "response_metadata", {}) or {}).items()
            if k in {"model_name", "finish_reason", "system_fingerprint"}
        },
    }


def cited_indices(answer: str) -> set[int]:
    return {int(m) for m in _CITATION_RE.findall(answer or "")}


def build_citations(answer: str, retrieved: list[dict[str, Any]]) -> list[dict[str, Any]]:
    cited = cited_indices(answer)
    return [
        {
            "label": f"Document {r['rank']}",
            "index": r["rank"],
            "chunk_id": r["chunk_id"],
            "document_id": r["document_id"],
            "filename": r["filename"],
            "pages": r["pages"],
            "similarity": r["similarity"],
            "cited_in_answer": r["rank"] in cited,
            "excerpt": (r["raw_text"] or r["content"])[:400],
        }
        for r in retrieved
    ]
