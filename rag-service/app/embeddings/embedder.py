"""Step 4 – Embeddings.

Same model as the notebook: ``HuggingFaceEmbeddings(
model_name="sentence-transformers/all-MiniLM-L6-v2")``, loaded once per process.
"""

from __future__ import annotations

import math
from functools import lru_cache

from app.core.config import get_settings


@lru_cache
def get_embedding_model():
    from langchain_huggingface import HuggingFaceEmbeddings

    settings = get_settings()
    return HuggingFaceEmbeddings(
        model_name=settings.embedding_model,
        model_kwargs={"device": settings.embedding_device},
    )


@lru_cache
def embedding_dimension() -> int:
    return len(get_embedding_model().embed_query("dimension probe"))


def vector_preview(vector: list[float], n: int = 8) -> dict:
    """Small, honest summary of a vector so huge arrays are not shown by default."""
    return {
        "dimensions": len(vector),
        "head": [round(float(v), 6) for v in vector[:n]],
        "l2_norm": round(math.sqrt(sum(float(v) * float(v) for v in vector)), 6),
        "min": round(float(min(vector)), 6) if vector else None,
        "max": round(float(max(vector)), 6) if vector else None,
    }
