"""Step 6 – Retrieval.

The notebook queried ``db.as_retriever(search_type="mmr", k=3, fetch_k=10,
lambda_mult=0.5)`` (and a plain similarity variant with k=3). Both modes are
kept, through the same LangChain ``Chroma`` wrapper. MMR does not return
scores, so the cosine similarity between the query vector and each selected
chunk's *stored* vector is computed explicitly – a real score, not an estimate.
"""

from __future__ import annotations

import json
import math
from typing import Any, Literal

from app.core.config import get_settings
from app.embeddings.embedder import get_embedding_model
from app.vectorstore import store


def _cosine(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    return dot / (na * nb) if na and nb else 0.0


def retrieve(
    project_id: str,
    query: str,
    search_type: Literal["mmr", "similarity"] | None = None,
    k: int | None = None,
    fetch_k: int | None = None,
    lambda_mult: float | None = None,
    document_ids: list[str] | None = None,
) -> dict[str, Any]:
    settings = get_settings()
    search_type = search_type or settings.retrieval_search_type
    k = k or settings.retrieval_k
    fetch_k = fetch_k or settings.retrieval_fetch_k
    lambda_mult = settings.retrieval_lambda_mult if lambda_mult is None else lambda_mult

    params = {"search_type": search_type, "k": k, "fetch_k": fetch_k, "lambda_mult": lambda_mult}
    stats = store.project_stats(project_id)
    base = {"params": params, "collection": stats["collection"], "collection_count": stats["count"]}
    if stats["count"] == 0:
        return {**base, "results": [], "documents": []}

    # Defence in depth: collection is already per-project, filter on metadata too.
    where: dict[str, Any] = {"project_id": project_id}
    if document_ids:
        for d in document_ids:
            store.validate_id(d, "document_id")
        where = {"$and": [where, {"document_id": {"$in": document_ids}}]}

    vs = store.get_langchain_store(project_id)
    if search_type == "mmr":
        docs = vs.max_marginal_relevance_search(
            query, k=k, fetch_k=max(fetch_k, k), lambda_mult=lambda_mult, filter=where
        )
    else:
        docs = [d for d, _ in vs.similarity_search_with_score(query, k=k, filter=where)]

    query_vec = get_embedding_model().embed_query(query)
    stored = store.get_embeddings(project_id, [d.id for d in docs if d.id])

    results = []
    for rank, doc in enumerate(docs, start=1):
        meta = dict(doc.metadata)
        original = json.loads(meta.pop("original_content", "{}") or "{}")
        similarity = _cosine(query_vec, stored[doc.id]) if doc.id in stored else None
        pages = [int(p) for p in str(meta.get("page_numbers", "")).split(",") if p]
        results.append(
            {
                "rank": rank,
                "chunk_id": doc.id,
                "document_id": meta.get("document_id"),
                "filename": meta.get("filename"),
                "pages": pages,
                "similarity": round(similarity, 4) if similarity is not None else None,
                "distance": round(1 - similarity, 4) if similarity is not None else None,
                "content": doc.page_content,
                "raw_text": original.get("raw_text", ""),
                "tables_html": original.get("tables_html", []),
                "image_count": len(original.get("images_base64", [])),
                "summarized": bool(meta.get("summarized")),
                "content_types": [t for t in str(meta.get("content_types", "")).split(",") if t],
                "metadata": meta,
            }
        )
    return {**base, "results": results, "documents": docs}
