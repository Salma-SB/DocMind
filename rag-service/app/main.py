"""DocMind RAG service – FastAPI entry point.

Run:  uvicorn app.main:app --port 8001
"""

import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import router
from app.core.config import get_settings

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

app = FastAPI(
    title="DocMind RAG Service",
    version="1.0.0",
    description="Multimodal RAG pipeline (unstructured → chunk_by_title → LLM summaries → "
    "MiniLM embeddings → ChromaDB → MMR retrieval → LLM generation) with per-stage traces.",
)
app.add_middleware(CORSMiddleware, allow_origins=[], allow_methods=["*"], allow_headers=["*"])
app.include_router(router)


@app.get("/health")
def health():
    s = get_settings()
    return {
        "status": "ok",
        "service": s.service_name,
        "llm_provider": s.llm_provider,
        "llm_model": s.active_llm_model,
        "llm_configured": s.llm_provider == "ollama" or bool(s.groq_api_key),
        "embedding_model": s.embedding_model,
        "vector_store": "ChromaDB",
    }
