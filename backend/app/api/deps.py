"""Authentication and ownership checks shared by all routes.

Every resource lookup goes through the owning project and the current user:
a resource that exists but belongs to someone else is reported as 404, so ids
of other users' data are never confirmed.
"""

from typing import Annotated

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlmodel import Session, select

from app.core.db import get_session
from app.core.security import decode_token
from app.models import Conversation, Document, PipelineRun, Project, RevokedToken, User

bearer = HTTPBearer(auto_error=False)
SessionDep = Annotated[Session, Depends(get_session)]


def _unauthorized(detail: str = "Not authenticated") -> HTTPException:
    return HTTPException(status.HTTP_401_UNAUTHORIZED, detail, headers={"WWW-Authenticate": "Bearer"})


def get_token_payload(creds: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]) -> dict:
    if creds is None:
        raise _unauthorized()
    try:
        return decode_token(creds.credentials)
    except jwt.ExpiredSignatureError:
        raise _unauthorized("Token expired")
    except jwt.PyJWTError:
        raise _unauthorized("Invalid token")


def get_current_user(session: SessionDep, payload: Annotated[dict, Depends(get_token_payload)]) -> User:
    if session.get(RevokedToken, payload["jti"]):
        raise _unauthorized("Token revoked")
    user = session.get(User, int(payload["sub"]))
    if user is None:
        raise _unauthorized("User not found")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def _not_found(what: str) -> HTTPException:
    return HTTPException(status.HTTP_404_NOT_FOUND, f"{what} not found")


def owned_project(session: Session, user: User, project_id: int) -> Project:
    project = session.get(Project, project_id)
    if project is None or project.owner_id != user.id:
        raise _not_found("Project")
    return project


def owned_document(session: Session, user: User, document_id: int) -> Document:
    doc = session.exec(
        select(Document).join(Project).where(Document.id == document_id, Project.owner_id == user.id)
    ).first()
    if doc is None:
        raise _not_found("Document")
    return doc


def owned_conversation(session: Session, user: User, conversation_id: int) -> Conversation:
    conv = session.exec(
        select(Conversation)
        .join(Project)
        .where(Conversation.id == conversation_id, Project.owner_id == user.id)
    ).first()
    if conv is None:
        raise _not_found("Conversation")
    return conv


def owned_run(session: Session, user: User, run_id: int) -> PipelineRun:
    run = session.exec(
        select(PipelineRun)
        .join(Project, PipelineRun.project_id == Project.id)
        .where(PipelineRun.id == run_id, Project.owner_id == user.id)
    ).first()
    if run is None:
        raise _not_found("Pipeline run")
    return run
