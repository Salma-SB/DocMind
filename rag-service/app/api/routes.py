from __future__ import annotations

import re
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, UploadFile, status
from fastapi.concurrency import run_in_threadpool

from app.api.schemas import JobResponse, QueryRequest, QueryResponse
from app.core.config import get_settings
from app.embeddings.embedder import vector_preview
from app.ingestion.partition import SUPPORTED_EXTENSIONS
from app.pipeline.jobs import get_job_manager
from app.pipeline.query import run_query
from app.vectorstore import store

ID_PATTERN = r"^[A-Za-z0-9_-]{1,48}$"


def require_service_key(x_service_key: str | None = Header(default=None)) -> None:
    expected = get_settings().service_api_key
    if expected and x_service_key != expected:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or missing X-Service-Key")


router = APIRouter(prefix="/v1", dependencies=[Depends(require_service_key)])


def _check_id(value: str, label: str) -> str:
    if not re.match(ID_PATTERN, value):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Invalid {label}")
    return value


@router.get("/config")
def pipeline_config():
    s = get_settings()
    return {
        "llm": {"provider": s.llm_provider, "model": s.active_llm_model, "max_tokens": s.llm_max_tokens},
        "ingestion": {
            "library": "unstructured",
            "pdf_strategy": s.pdf_strategy,
            "infer_table_structure": s.pdf_infer_table_structure,
            "extract_images": s.pdf_extract_images,
            "supported_extensions": sorted(SUPPORTED_EXTENSIONS),
        },
        "chunking": {
            "strategy": "chunk_by_title",
            "max_characters": s.chunk_max_characters,
            "new_after_n_chars": s.chunk_new_after_n_chars,
            "combine_text_under_n_chars": s.chunk_combine_text_under_n_chars,
        },
        "summarization": {"enabled": s.summarization_enabled, "document_summary": s.document_summary_enabled},
        "embeddings": {"model": s.embedding_model},
        "vector_store": {"database": "ChromaDB", "isolation": "one collection per project", "distance": "cosine"},
        "retrieval": {
            "search_type": s.retrieval_search_type,
            "k": s.retrieval_k,
            "fetch_k": s.retrieval_fetch_k,
            "lambda_mult": s.retrieval_lambda_mult,
        },
    }


@router.post("/ingest", status_code=status.HTTP_202_ACCEPTED, response_model=JobResponse)
async def ingest(
    file: UploadFile = File(...),
    project_id: str = Form(...),
    document_id: str = Form(...),
    filename: str | None = Form(default=None),
):
    _check_id(project_id, "project_id")
    _check_id(document_id, "document_id")
    settings = get_settings()
    display_name = Path(filename or file.filename or "document").name
    ext = Path(display_name).suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, f"Unsupported file type '{ext}'")

    # Stored under a random name: user-provided names never touch the filesystem.
    dest = settings.upload_dir / f"{uuid.uuid4().hex}{ext}"
    limit = settings.max_upload_mb * 1024 * 1024
    size = 0
    with dest.open("wb") as out:
        while chunk := await file.read(1024 * 1024):
            size += len(chunk)
            if size > limit:
                out.close()
                dest.unlink(missing_ok=True)
                raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "File too large")
            out.write(chunk)
    if size == 0:
        dest.unlink(missing_ok=True)
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Empty file")

    return get_job_manager().submit(dest, project_id, document_id, display_name)


@router.get("/jobs/{job_id}", response_model=JobResponse)
def get_job(job_id: str):
    job = get_job_manager().view(job_id)
    if job is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Job not found")
    return job


@router.post("/query", response_model=QueryResponse)
async def query(req: QueryRequest):
    for d in req.document_ids or []:
        _check_id(d, "document_id")
    return await run_in_threadpool(
        run_query, req.project_id, req.question, req.search_type, req.k, req.document_ids
    )


@router.get("/projects/{project_id}/stats")
def stats(project_id: str):
    return store.project_stats(_check_id(project_id, "project_id"))


@router.get("/projects/{project_id}/documents/{document_id}/chunks")
def document_chunks(project_id: str, document_id: str):
    _check_id(project_id, "project_id")
    _check_id(document_id, "document_id")
    return {"chunks": store.list_document_chunks(project_id, document_id)}


@router.get("/projects/{project_id}/chunks/{chunk_id}/embedding")
def chunk_embedding(project_id: str, chunk_id: str, full: bool = False):
    _check_id(project_id, "project_id")
    if not re.match(r"^[A-Za-z0-9_-]{1,64}$", chunk_id):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Invalid chunk_id")
    vec = store.get_embedding(project_id, chunk_id)
    if vec is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Chunk not found")
    body = {"chunk_id": chunk_id, "model": get_settings().embedding_model, **vector_preview(vec)}
    if full:
        body["vector"] = vec
    return body


@router.delete("/projects/{project_id}/documents/{document_id}")
def delete_document(project_id: str, document_id: str):
    _check_id(project_id, "project_id")
    _check_id(document_id, "document_id")
    return {"deleted_vectors": store.delete_document(project_id, document_id)}


@router.delete("/projects/{project_id}")
def delete_project(project_id: str):
    return {"deleted": store.delete_project(_check_id(project_id, "project_id"))}
