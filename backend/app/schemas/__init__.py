"""Request / response schemas (the public API contract)."""

from datetime import datetime
from typing import Any, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# --- Auth ---------------------------------------------------------------------
class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)
    full_name: str = Field(default="", max_length=120)


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=72)


class UserOut(ORM):
    id: int
    email: str
    full_name: str
    created_at: datetime


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_at: datetime
    user: UserOut


# --- Projects -----------------------------------------------------------------
class ProjectIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=2000)

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("name must not be blank")
        return v


class ProjectUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    description: Optional[str] = Field(default=None, max_length=2000)


class ProjectOut(ORM):
    id: int
    name: str
    description: str
    created_at: datetime
    updated_at: datetime
    document_count: int = 0
    conversation_count: int = 0


# --- Documents ----------------------------------------------------------------
class DocumentOut(ORM):
    id: int
    project_id: int
    filename: str
    content_type: str
    size_bytes: int
    status: str
    current_stage: Optional[str]
    error: Optional[str]
    page_count: Optional[int]
    chunk_count: Optional[int]
    summary: Optional[str]
    created_at: datetime
    updated_at: datetime
    processed_at: Optional[datetime]
    latest_run_id: Optional[int] = None
    progress: Optional[dict[str, Any]] = None


class UploadRejected(BaseModel):
    filename: str
    reason: str


class UploadResult(BaseModel):
    accepted: list[DocumentOut]
    rejected: list[UploadRejected]


# --- Conversations ------------------------------------------------------------
class ConversationIn(BaseModel):
    title: str = Field(default="New conversation", min_length=1, max_length=200)


class ConversationOut(ORM):
    id: int
    project_id: int
    title: str
    created_at: datetime
    updated_at: datetime
    message_count: int = 0


class MessageIn(BaseModel):
    content: str = Field(min_length=1, max_length=4000)
    document_ids: Optional[list[int]] = None

    @field_validator("content")
    @classmethod
    def strip_content(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("message must not be blank")
        return v


class MessageOut(ORM):
    id: int
    conversation_id: int
    role: str
    content: str
    status: str
    citations: list[dict[str, Any]]
    pipeline_run_id: Optional[int]
    created_at: datetime


class ExchangeOut(BaseModel):
    user_message: MessageOut
    assistant_message: MessageOut


# --- Pipeline runs ------------------------------------------------------------
class PipelineRunSummary(ORM):
    id: int
    project_id: int
    document_id: Optional[int]
    kind: str
    status: str
    duration_ms: Optional[float]
    error: Optional[str]
    created_at: datetime
    updated_at: datetime


class PipelineRunOut(PipelineRunSummary):
    trace: dict[str, Any]
