"""Inspection of RAG execution: stored traces, indexed chunks and embeddings."""

from typing import Literal

from fastapi import APIRouter, HTTPException, status
from sqlmodel import select

from app.api.deps import CurrentUser, SessionDep, owned_document, owned_project, owned_run
from app.models import PipelineRun
from app.schemas import PipelineRunOut, PipelineRunSummary
from app.services import rag_client
from app.services.rag_client import RagServiceError

router = APIRouter(tags=["pipeline"])


@router.get("/api/pipeline-runs/{run_id}", response_model=PipelineRunOut)
def get_run(run_id: int, user: CurrentUser, session: SessionDep):
    return owned_run(session, user, run_id)


@router.get("/api/projects/{project_id}/pipeline-runs", response_model=list[PipelineRunSummary])
def list_project_runs(
    project_id: int,
    user: CurrentUser,
    session: SessionDep,
    kind: Literal["ingestion", "query"] | None = None,
    limit: int = 50,
):
    owned_project(session, user, project_id)
    q = select(PipelineRun).where(PipelineRun.project_id == project_id)
    if kind:
        q = q.where(PipelineRun.kind == kind)
    return session.exec(q.order_by(PipelineRun.id.desc()).limit(max(1, min(limit, 200)))).all()


@router.get("/api/documents/{document_id}/runs", response_model=list[PipelineRunSummary])
def list_document_runs(document_id: int, user: CurrentUser, session: SessionDep):
    doc = owned_document(session, user, document_id)
    return session.exec(
        select(PipelineRun).where(PipelineRun.document_id == doc.id).order_by(PipelineRun.id.desc())
    ).all()


@router.get("/api/documents/{document_id}/chunks")
async def document_chunks(document_id: int, user: CurrentUser, session: SessionDep):
    """Chunks as currently stored in the vector database (not from the trace)."""
    doc = owned_document(session, user, document_id)
    try:
        return await rag_client.document_chunks(doc.project_id, doc.id)
    except RagServiceError as e:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(e))


@router.get("/api/documents/{document_id}/chunks/{chunk_id}/embedding")
async def chunk_embedding(document_id: int, chunk_id: str, user: CurrentUser, session: SessionDep, full: bool = False):
    doc = owned_document(session, user, document_id)
    if not chunk_id.startswith(f"{doc.id}-"):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Chunk not found")
    try:
        return await rag_client.chunk_embedding(doc.project_id, chunk_id, full=full)
    except RagServiceError as e:
        code = status.HTTP_404_NOT_FOUND if e.status_code == 404 else status.HTTP_502_BAD_GATEWAY
        raise HTTPException(code, str(e))
