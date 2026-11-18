"""HTTP client for the RAG service (the only place that knows its API contract)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import httpx

from app.core.config import get_settings

_transport: httpx.AsyncBaseTransport | None = None  # overridable in tests


def set_transport(transport: httpx.AsyncBaseTransport | None) -> None:
    global _transport
    _transport = transport


class RagServiceError(RuntimeError):
    def __init__(self, message: str, status_code: int | None = None):
        super().__init__(message)
        self.status_code = status_code


def _client(timeout: float | None = None) -> httpx.AsyncClient:
    s = get_settings()
    headers = {"X-Service-Key": s.rag_service_key} if s.rag_service_key else {}
    return httpx.AsyncClient(
        base_url=s.rag_service_url,
        headers=headers,
        timeout=httpx.Timeout(timeout or s.rag_timeout_seconds, connect=10.0),
        transport=_transport,
    )


async def _request(method: str, url: str, timeout: float | None = None, **kwargs) -> Any:
    try:
        async with _client(timeout) as c:
            r = await c.request(method, url, **kwargs)
    except httpx.TimeoutException as e:
        raise RagServiceError(f"RAG service timed out ({type(e).__name__})") from e
    except httpx.HTTPError as e:
        raise RagServiceError(f"RAG service unreachable: {type(e).__name__}: {e}") from e
    if r.status_code >= 400:
        try:
            detail = r.json().get("detail", r.text)
        except ValueError:
            detail = r.text
        raise RagServiceError(f"RAG service error {r.status_code}: {detail}", r.status_code)
    return r.json()


async def health() -> dict:
    return await _request("GET", "/health", timeout=5)


async def config() -> dict:
    return await _request("GET", "/v1/config", timeout=10)


async def ingest(project_id: int, document_id: int, filename: str, path: Path) -> dict:
    with path.open("rb") as f:
        return await _request(
            "POST",
            "/v1/ingest",
            data={"project_id": str(project_id), "document_id": str(document_id), "filename": filename},
            files={"file": (filename, f, "application/octet-stream")},
        )


async def get_job(job_id: str) -> dict:
    return await _request("GET", f"/v1/jobs/{job_id}", timeout=30)


async def query(project_id: int, question: str, document_ids: list[int] | None = None) -> dict:
    body: dict[str, Any] = {"project_id": str(project_id), "question": question}
    if document_ids:
        body["document_ids"] = [str(d) for d in document_ids]
    return await _request("POST", "/v1/query", json=body)


async def document_chunks(project_id: int, document_id: int) -> dict:
    return await _request("GET", f"/v1/projects/{project_id}/documents/{document_id}/chunks", timeout=30)


async def chunk_embedding(project_id: int, chunk_id: str, full: bool = False) -> dict:
    return await _request(
        "GET", f"/v1/projects/{project_id}/chunks/{chunk_id}/embedding", params={"full": str(full).lower()}, timeout=30
    )


async def delete_document(project_id: int, document_id: int) -> dict:
    return await _request("DELETE", f"/v1/projects/{project_id}/documents/{document_id}", timeout=30)


async def delete_project(project_id: int) -> dict:
    return await _request("DELETE", f"/v1/projects/{project_id}", timeout=30)
