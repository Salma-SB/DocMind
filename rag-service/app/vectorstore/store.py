"""Step 5 – Vector storage (ChromaDB, as in the notebook).

Changes vs. the notebook (``create_vector_store``):

* The notebook used one global collection; isolation now uses **one
  collection per project** (``project_<id>``). A query can only ever read the
  collection of the project it targets, so documents of different projects or
  users can never be mixed.
* Every vector carries ``document_id`` so a single document can be deleted.
* Collections use cosine distance. all-MiniLM-L6-v2 vectors are L2-normalised,
  so ranking is identical to the notebook's default L2 space, while
  ``similarity = 1 - distance`` becomes directly interpretable for the UI.
* Embeddings computed in the embeddings stage are stored as-is (no second
  embedding pass), and the notebook bugs (ignored ``documents`` /
  ``persist_directory`` arguments) are gone.
"""

from __future__ import annotations

import re
import threading
from functools import lru_cache
from typing import Any

from langchain_core.documents import Document

from app.core.config import get_settings

_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,48}$")
_lock = threading.Lock()


def validate_id(value: str, label: str) -> str:
    if not _ID_RE.match(value or ""):
        raise ValueError(f"Invalid {label}: must match [A-Za-z0-9_-]{{1,48}}")
    return value


def collection_name(project_id: str) -> str:
    return f"project_{validate_id(project_id, 'project_id')}"


@lru_cache
def get_client():
    import chromadb
    from chromadb.config import Settings as ChromaSettings

    return chromadb.PersistentClient(
        path=str(get_settings().chroma_dir),
        settings=ChromaSettings(anonymized_telemetry=False),
    )


def get_collection(project_id: str, create: bool = True):
    client = get_client()
    name = collection_name(project_id)
    if create:
        with _lock:
            return client.get_or_create_collection(name=name, metadata={"hnsw:space": "cosine"})
    try:
        return client.get_collection(name=name)
    except Exception:
        return None


def get_langchain_store(project_id: str):
    """LangChain ``Chroma`` wrapper over the project's collection (used for retrieval)."""
    from langchain_chroma import Chroma

    from app.embeddings.embedder import get_embedding_model

    return Chroma(
        client=get_client(),
        collection_name=collection_name(project_id),
        embedding_function=get_embedding_model(),
        collection_metadata={"hnsw:space": "cosine"},
    )


def add_documents(project_id: str, documents: list[Document], embeddings: list[list[float]]) -> dict[str, Any]:
    collection = get_collection(project_id)
    ids = [d.id for d in documents]
    collection.upsert(
        ids=ids,
        embeddings=embeddings,
        documents=[d.page_content for d in documents],
        metadatas=[d.metadata for d in documents],
    )
    return {
        "collection": collection.name,
        "stored_ids": ids,
        "collection_count": collection.count(),
        "distance_metric": "cosine",
    }


def delete_document(project_id: str, document_id: str) -> int:
    validate_id(document_id, "document_id")
    collection = get_collection(project_id, create=False)
    if collection is None:
        return 0
    existing = collection.get(where={"document_id": document_id}, include=[])
    if existing["ids"]:
        collection.delete(ids=existing["ids"])
    return len(existing["ids"])


def delete_project(project_id: str) -> bool:
    try:
        get_client().delete_collection(collection_name(project_id))
        return True
    except Exception:
        return False


def list_document_chunks(project_id: str, document_id: str) -> list[dict[str, Any]]:
    validate_id(document_id, "document_id")
    collection = get_collection(project_id, create=False)
    if collection is None:
        return []
    res = collection.get(where={"document_id": document_id}, include=["metadatas", "documents"])
    items = []
    for cid, meta, doc in zip(res["ids"], res["metadatas"], res["documents"]):
        meta = {k: v for k, v in (meta or {}).items() if k != "original_content"}
        items.append({"id": cid, "metadata": meta, "content": doc})
    return sorted(items, key=lambda x: x["metadata"].get("chunk_index", 0))


def get_embedding(project_id: str, chunk_id: str) -> list[float] | None:
    collection = get_collection(project_id, create=False)
    if collection is None:
        return None
    res = collection.get(ids=[chunk_id], include=["embeddings"])
    if not res["ids"]:
        return None
    return [float(v) for v in res["embeddings"][0]]


def get_embeddings(project_id: str, ids: list[str]) -> dict[str, list[float]]:
    collection = get_collection(project_id, create=False)
    if collection is None or not ids:
        return {}
    res = collection.get(ids=ids, include=["embeddings"])
    return {i: [float(v) for v in e] for i, e in zip(res["ids"], res["embeddings"])}


def project_stats(project_id: str) -> dict[str, Any]:
    collection = get_collection(project_id, create=False)
    if collection is None:
        return {"collection": collection_name(project_id), "exists": False, "count": 0}
    return {"collection": collection.name, "exists": True, "count": collection.count()}
