"""Background document processing.

Upload → backend stores the file → ``process_document`` sends it to the RAG
service (``POST /v1/ingest``) → polls ``GET /v1/jobs/{id}`` and mirrors the
live status / current stage on the ``Document`` row until the job ends.
The request that uploaded the file returns immediately.
"""

from __future__ import annotations

import asyncio
import logging
import time
from typing import Any

from sqlmodel import Session, select

from app.core.config import get_settings
from app.core.db import get_engine
from app.models import Document, utcnow
from app.services import pipeline_runs, rag_client, storage
from app.services.rag_client import RagServiceError

logger = logging.getLogger(__name__)

MAX_CONSECUTIVE_POLL_ERRORS = 20


def _update(document_id: int, **fields: Any) -> Document | None:
    with Session(get_engine()) as s:
        doc = s.get(Document, document_id)
        if doc is None:
            return None
        for k, v in fields.items():
            setattr(doc, k, v)
        doc.updated_at = utcnow()
        s.add(doc)
        s.commit()
        s.refresh(doc)
        return doc


def on_trace(document_id: int, project_id: int, trace: dict[str, Any]) -> None:
    """Persist the live trace so the UI can show stage-by-stage progress."""
    pipeline_runs.upsert_ingestion_run(document_id, project_id, trace)


async def process_document(document_id: int) -> None:
    with Session(get_engine()) as s:
        doc = s.get(Document, document_id)
        if doc is None:
            return
        path, project_id, filename = storage.path_of(doc.stored_name), doc.project_id, doc.filename

    _update(document_id, status="queued", error=None, current_stage=None, rag_job_id=None)
    if not path.exists():
        _update(document_id, status="failed", error="Stored file is missing; please upload it again.")
        return
    try:
        job = await rag_client.ingest(project_id, document_id, filename, path)
    except RagServiceError as e:
        _update(document_id, status="failed", error=str(e))
        return
    on_trace(document_id, project_id, job.get("trace") or {})
    _update(document_id, rag_job_id=job["job_id"], status="processing" if job["status"] == "running" else "queued")
    await poll_job(document_id, project_id, job["job_id"])


async def poll_job(document_id: int, project_id: int, job_id: str) -> None:
    settings = get_settings()
    errors = 0
    deadline = time.monotonic() + settings.ingest_max_seconds
    while True:
        if time.monotonic() > deadline:
            _update(document_id, status="failed", error=f"Processing exceeded {settings.ingest_max_seconds:.0f}s")
            return
        try:
            job = await rag_client.get_job(job_id)
            errors = 0
        except RagServiceError as e:
            if e.status_code == 404:
                _update(document_id, status="failed", error="Processing job was lost (RAG service restarted). Reprocess the document.")
                return
            errors += 1
            if errors >= MAX_CONSECUTIVE_POLL_ERRORS:
                _update(document_id, status="failed", error=str(e))
                return
            await asyncio.sleep(settings.rag_poll_interval_seconds * 2)
            continue

        trace = job.get("trace") or {}
        on_trace(document_id, project_id, trace)
        status = job["status"]
        if status in {"completed", "failed"}:
            result = job.get("result") or {}
            if status == "completed":
                _update(
                    document_id,
                    status="completed",
                    current_stage=None,
                    error=None,
                    chunk_count=result.get("chunk_count"),
                    page_count=result.get("page_count"),
                    summary=result.get("document_summary"),
                    processed_at=utcnow(),
                )
            else:
                _update(
                    document_id,
                    status="failed",
                    current_stage=trace.get("current_stage"),
                    error=trace.get("error") or result.get("error") or "Processing failed",
                    processed_at=utcnow(),
                )
            return

        if _update(
            document_id,
            status="processing" if status == "running" else "queued",
            current_stage=trace.get("current_stage"),
        ) is None:
            return  # document deleted meanwhile
        await asyncio.sleep(settings.rag_poll_interval_seconds)


async def resume_pending() -> None:
    """On startup, continue tracking documents that were mid-processing."""
    with Session(get_engine()) as s:
        pending = s.exec(select(Document).where(Document.status.in_(["queued", "processing"]))).all()
        items = [(d.id, d.project_id, d.rag_job_id) for d in pending]
    for doc_id, project_id, job_id in items:
        coro = poll_job(doc_id, project_id, job_id) if job_id else process_document(doc_id)
        task = asyncio.create_task(coro)
        _resumed.add(task)
        task.add_done_callback(_resumed.discard)


_resumed: set[asyncio.Task] = set()
