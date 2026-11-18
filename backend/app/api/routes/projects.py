from fastapi import APIRouter, status
from sqlalchemy import func
from sqlmodel import select

from app.api.deps import CurrentUser, SessionDep, owned_project
from app.models import Conversation, Document, Project, utcnow
from app.schemas import ProjectIn, ProjectOut, ProjectUpdate
from app.services import project_cleanup

router = APIRouter(prefix="/api/projects", tags=["projects"])


def _out(session, p: Project) -> ProjectOut:
    docs = session.exec(select(func.count()).select_from(Document).where(Document.project_id == p.id)).one()
    convs = session.exec(select(func.count()).select_from(Conversation).where(Conversation.project_id == p.id)).one()
    return ProjectOut.model_validate(p).model_copy(update={"document_count": docs, "conversation_count": convs})


@router.get("", response_model=list[ProjectOut])
def list_projects(user: CurrentUser, session: SessionDep):
    projects = session.exec(
        select(Project).where(Project.owner_id == user.id).order_by(Project.updated_at.desc())
    ).all()
    return [_out(session, p) for p in projects]


@router.post("", response_model=ProjectOut, status_code=status.HTTP_201_CREATED)
def create_project(body: ProjectIn, user: CurrentUser, session: SessionDep):
    p = Project(owner_id=user.id, name=body.name, description=body.description)
    session.add(p)
    session.commit()
    session.refresh(p)
    return _out(session, p)


@router.get("/{project_id}", response_model=ProjectOut)
def get_project(project_id: int, user: CurrentUser, session: SessionDep):
    return _out(session, owned_project(session, user, project_id))


@router.patch("/{project_id}", response_model=ProjectOut)
def update_project(project_id: int, body: ProjectUpdate, user: CurrentUser, session: SessionDep):
    p = owned_project(session, user, project_id)
    data = body.model_dump(exclude_unset=True)
    if "name" in data and data["name"] is not None:
        data["name"] = data["name"].strip() or p.name
    for k, v in data.items():
        if v is not None:
            setattr(p, k, v)
    p.updated_at = utcnow()
    session.add(p)
    session.commit()
    session.refresh(p)
    return _out(session, p)


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_project(project_id: int, user: CurrentUser, session: SessionDep):
    p = owned_project(session, user, project_id)
    stored = [d.stored_name for d in p.documents]
    session.delete(p)
    session.commit()
    await project_cleanup.after_project_deleted(project_id, stored)
