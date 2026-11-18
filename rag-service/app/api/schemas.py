from typing import Any, Literal

from pydantic import BaseModel, Field


class QueryRequest(BaseModel):
    project_id: str = Field(pattern=r"^[A-Za-z0-9_-]{1,48}$")
    question: str = Field(min_length=1, max_length=4000)
    search_type: Literal["mmr", "similarity"] | None = None
    k: int | None = Field(default=None, ge=1, le=20)
    document_ids: list[str] | None = None


class QueryResponse(BaseModel):
    status: str
    answer: str
    citations: list[dict[str, Any]]
    retrieved: list[dict[str, Any]]
    model: str
    error: str | None
    trace: dict[str, Any]


class JobResponse(BaseModel):
    job_id: str
    project_id: str
    document_id: str
    filename: str
    status: str
    created_at: str
    result: dict[str, Any] | None
    trace: dict[str, Any]
