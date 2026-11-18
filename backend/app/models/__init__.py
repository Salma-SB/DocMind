"""Database models.

User 1─* Project 1─* Document
                 1─* Conversation 1─* Message
                 1─* PipelineRun  (ingestion runs → Document, query runs → Message)
"""

from datetime import datetime, timezone
from typing import Any, Optional

from sqlalchemy import JSON, Column, ForeignKey, Integer
from sqlmodel import Field, Relationship, SQLModel


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _fk(target: str, nullable: bool = False, ondelete: str = "CASCADE"):
    return Field(
        default=None,
        sa_column=Column(Integer, ForeignKey(target, ondelete=ondelete), nullable=nullable, index=True),
    )


class User(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    email: str = Field(index=True, unique=True, max_length=255)
    full_name: str = Field(default="", max_length=120)
    hashed_password: str
    created_at: datetime = Field(default_factory=utcnow)

    projects: list["Project"] = Relationship(
        back_populates="owner", sa_relationship_kwargs={"cascade": "all, delete-orphan"}
    )


class RevokedToken(SQLModel, table=True):
    jti: str = Field(primary_key=True, max_length=64)
    expires_at: datetime


class Project(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    owner_id: int = _fk("user.id")
    name: str = Field(max_length=120)
    description: str = Field(default="", max_length=2000)
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)

    owner: Optional[User] = Relationship(back_populates="projects")
    documents: list["Document"] = Relationship(
        back_populates="project", sa_relationship_kwargs={"cascade": "all, delete-orphan"}
    )
    conversations: list["Conversation"] = Relationship(
        back_populates="project", sa_relationship_kwargs={"cascade": "all, delete-orphan"}
    )


class Document(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    project_id: int = _fk("project.id")
    filename: str = Field(max_length=255)
    stored_name: str = Field(max_length=64)
    content_type: str = Field(default="application/octet-stream", max_length=120)
    size_bytes: int = 0
    # uploaded → queued → processing → completed | failed
    status: str = Field(default="uploaded", max_length=20, index=True)
    current_stage: Optional[str] = Field(default=None, max_length=40)
    error: Optional[str] = None
    rag_job_id: Optional[str] = Field(default=None, max_length=64)
    page_count: Optional[int] = None
    chunk_count: Optional[int] = None
    summary: Optional[str] = None
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)
    processed_at: Optional[datetime] = None

    project: Optional[Project] = Relationship(back_populates="documents")


class Conversation(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    project_id: int = _fk("project.id")
    title: str = Field(default="New conversation", max_length=200)
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)

    project: Optional[Project] = Relationship(back_populates="conversations")
    messages: list["Message"] = Relationship(
        back_populates="conversation",
        sa_relationship_kwargs={"cascade": "all, delete-orphan", "order_by": "Message.id"},
    )


class PipelineRun(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    project_id: int = _fk("project.id")
    document_id: Optional[int] = _fk("document.id", nullable=True)
    kind: str = Field(max_length=20)  # ingestion | query
    status: str = Field(default="running", max_length=20)
    rag_run_id: Optional[str] = Field(default=None, max_length=64)
    duration_ms: Optional[float] = None
    error: Optional[str] = None
    trace: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON, nullable=False))
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)


class Message(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    conversation_id: int = _fk("conversation.id")
    role: str = Field(max_length=20)  # user | assistant
    content: str
    status: str = Field(default="completed", max_length=20)  # completed | failed
    citations: list[dict[str, Any]] = Field(default_factory=list, sa_column=Column(JSON, nullable=False))
    pipeline_run_id: Optional[int] = _fk("pipelinerun.id", nullable=True, ondelete="SET NULL")
    created_at: datetime = Field(default_factory=utcnow)

    conversation: Optional[Conversation] = Relationship(back_populates="messages")


__all__ = ["User", "RevokedToken", "Project", "Document", "Conversation", "Message", "PipelineRun", "utcnow"]
