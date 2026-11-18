from fastapi import APIRouter, BackgroundTasks, File, HTTPException, UploadFile, status
from sqlmodel import select

from app.api.deps import CurrentUser, SessionDep, owned_document, owned_project
from app.models import Document, PipelineRun, utcnow
from app.schemas import DocumentOut, UploadRejected, UploadResult
from app.services import project_cleanup, storage
from app.services.document_processing import process_document

router = APIRouter(tags=["documents"])

MAX_FILES_PER_UPLOAD = 20


def document_out(session, doc: Document) -> DocumentOut:
    run = session.exec(
        select(PipelineRun)
        .where(PipelineRun.document_id == doc.id, PipelineRun.kind == "ingestion")
        .order_by(PipelineRun.id.desc())
    ).first()
    progress = None
    if run and run.trace:
        stages = run.trace.get("stages", [])
        done = sum(1 for s in stages if s.get("status") in {"completed", "skipped", "failed"})
        current = next((s for s in stages if s.get("status") == "running"), None)
        progress = {
            "stages_done": done,
            "stages_total": len(stages),
            "stage_progress": current.get("progress") if current else None,
        }
    return DocumentOut.model_validate(doc).model_copy(
        update={"latest_run_id": run.id if run else None, "progress": progress}
    )


@router.get("/api/projects/{project_id}/documents", response_model=list[DocumentOut])
def list_documents(project_id: int, user: CurrentUser, session: SessionDep):
    owned_project(session, user, project_id)
    docs = session.exec(
        select(Document).where(Document.project_id == project_id).order_by(Document.created_at.desc())
    ).all()
    return [document_out(session, d) for d in docs]


@router.post(
    "/api/projects/{project_id}/documents", response_model=UploadResult, status_code=status.HTTP_201_CREATED
)
async def upload_documents(
    project_id: int,
    user: CurrentUser,
    session: SessionDep,
    background: BackgroundTasks,
    files: list[UploadFile] = File(...),
):
    project = owned_project(session, user, project_id)
    if len(files) > MAX_FILES_PER_UPLOAD:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"At most {MAX_FILES_PER_UPLOAD} files per upload")

    accepted, rejected = [], []
    for f in files:
        try:
            stored, size, display = await storage.save_upload(f)
        except storage.UploadError as e:
            rejected.append(UploadRejected(filename=storage.safe_display_name(f.filename), reason=str(e)))
            continue
        doc = Document(
            project_id=project.id,
            filename=display,
            stored_name=stored,
            content_type=f.content_type or "application/octet-stream",
            size_bytes=size,
            status="uploaded",
        )
        session.add(doc)
        accepted.append(doc)
    if accepted:
        project.updated_at = utcnow()
        session.add(project)
    session.commit()
    for d in accepted:
        session.refresh(d)
        background.add_task(process_document, d.id)
    return UploadResult(accepted=[document_out(session, d) for d in accepted], rejected=rejected)


@router.get("/api/documents/{document_id}", response_model=DocumentOut)
def get_document(document_id: int, user: CurrentUser, session: SessionDep):
    return document_out(session, owned_document(session, user, document_id))


@router.post("/api/documents/{document_id}/reprocess", response_model=DocumentOut, status_code=status.HTTP_202_ACCEPTED)
def reprocess_document(document_id: int, user: CurrentUser, session: SessionDep, background: BackgroundTasks):
    doc = owned_document(session, user, document_id)
    if doc.status in {"queued", "processing"}:
        raise HTTPException(status.HTTP_409_CONFLICT, "Document is already being processed")
    doc.status, doc.error, doc.current_stage = "queued", None, None
    doc.updated_at = utcnow()
    session.add(doc)
    session.commit()
    session.refresh(doc)
    background.add_task(process_document, doc.id)
    return document_out(session, doc)


@router.delete("/api/documents/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document(document_id: int, user: CurrentUser, session: SessionDep):
    doc = owned_document(session, user, document_id)
    project_id, stored = doc.project_id, doc.stored_name
    session.delete(doc)
    session.commit()
    await project_cleanup.after_document_deleted(project_id, document_id, stored)
