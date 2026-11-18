"""Persistence of RAG execution traces (``PipelineRun``).

Traces are produced by the RAG service; the backend stores them verbatim so
users can inspect any previous ingestion or query run.
"""

from __future__ import annotations

from typing import Any

from sqlmodel import Session, select

from app.core.db import get_engine
from app.models import PipelineRun, utcnow


def _apply(run: PipelineRun, trace: dict[str, Any]) -> None:
    run.trace = trace
    run.status = trace.get("status") or run.status
    run.duration_ms = trace.get("duration_ms")
    run.error = trace.get("error")
    run.rag_run_id = trace.get("run_id") or run.rag_run_id
    run.updated_at = utcnow()


def upsert_ingestion_run(document_id: int, project_id: int, trace: dict[str, Any]) -> int | None:
    """Create or update the run matching ``trace.run_id`` (called on every poll)."""
    if not trace or not trace.get("run_id"):
        return None
    with Session(get_engine()) as s:
        run = s.exec(
            select(PipelineRun).where(PipelineRun.document_id == document_id, PipelineRun.rag_run_id == trace["run_id"])
        ).first()
        if run is None:
            run = PipelineRun(project_id=project_id, document_id=document_id, kind="ingestion")
        _apply(run, trace)
        s.add(run)
        s.commit()
        return run.id


def create_query_run(session: Session, project_id: int, trace: dict[str, Any]) -> int | None:
    if not trace:
        return None
    run = PipelineRun(project_id=project_id, kind="query")
    _apply(run, trace)
    session.add(run)
    session.commit()
    session.refresh(run)
    return run.id
