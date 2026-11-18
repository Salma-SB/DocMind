import os
import tempfile

_TMP = tempfile.mkdtemp(prefix="docmind-backend-tests-")
os.environ["DATA_DIR"] = _TMP
os.environ["JWT_SECRET"] = "test-secret-value-that-is-32-bytes-long"
os.environ["RAG_POLL_INTERVAL_SECONDS"] = "0.01"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlmodel import SQLModel  # noqa: E402

from app.core.db import get_engine, init_db  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(autouse=True)
def fresh_db():
    init_db()
    yield
    SQLModel.metadata.drop_all(get_engine())


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


def register(client, email="alice@example.com", password="password123"):
    r = client.post("/api/auth/register", json={"email": email, "password": password, "full_name": "Alice"})
    assert r.status_code == 201, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture
def auth(client):
    return register(client)


@pytest.fixture
def other_auth(client):
    return register(client, email="bob@example.com")


# --- RAG service stand-in -------------------------------------------------------
import json as _json  # noqa: E402
import re as _re  # noqa: E402
import uuid as _uuid  # noqa: E402

import httpx  # noqa: E402

from app.services import rag_client  # noqa: E402


class FakeRag:
    """Implements the RAG service HTTP contract in memory (backend tests only)."""

    def __init__(self):
        self.down = False
        self.jobs: dict[str, dict] = {}
        self.chunks: dict[str, dict[str, str]] = {}  # project_id -> {document_id: filename}
        self.queries: list[dict] = []
        self.deleted: list[str] = []

    def _stage_trace(self, status, error=None, current=None, run_id=None):
        names = ["ingestion", "chunking", "summarization", "embeddings", "vector_storage"]
        st = []
        for n in names:
            s = "completed" if status == "completed" else ("failed" if status == "failed" and n == "ingestion" else "pending")
            if status == "running":
                s = "running" if n == current else ("completed" if names.index(n) < names.index(current) else "pending")
            st.append({"name": n, "status": s, "input": {}, "output": {"stage": n}, "metadata": {}, "warnings": [],
                       "errors": [error] if (error and n == "ingestion") else [], "duration_ms": 1.0, "progress": None})
        return {"run_id": run_id or "r" + _uuid.uuid4().hex[:8], "kind": "ingestion", "status": status, "error": error,
                "current_stage": current, "duration_ms": 5.0, "stages": st}

    def handler(self, request: httpx.Request) -> httpx.Response:
        if self.down:
            raise httpx.ConnectError("connection refused", request=request)
        path, method = request.url.path, request.method
        if method == "POST" and path == "/v1/ingest":
            body = request.content.decode("latin-1")
            field = lambda n: _re.search(rf'name="{n}"\r\n\r\n([^\r]*)', body).group(1)  # noqa: E731
            pid, did, fname = field("project_id"), field("document_id"), field("filename")
            job_id = _uuid.uuid4().hex
            self.jobs[job_id] = {"pid": pid, "did": did, "fname": fname, "polls": 0, "run": _uuid.uuid4().hex}
            return httpx.Response(202, json={"job_id": job_id, "status": "queued", "trace": self._stage_trace("running", current="ingestion", run_id=self.jobs[job_id]["run"])})
        if method == "GET" and path.startswith("/v1/jobs/"):
            job = self.jobs.get(path.rsplit("/", 1)[1])
            if job is None:
                return httpx.Response(404, json={"detail": "Job not found"})
            job["polls"] += 1
            if job["polls"] < 3:
                return httpx.Response(200, json={"status": "running", "result": None, "trace": self._stage_trace("running", current="chunking", run_id=job["run"])})
            if "fail" in job["fname"]:
                err = "ValueError: No text could be extracted from the document."
                return httpx.Response(200, json={"status": "failed", "result": {"status": "failed", "error": err}, "trace": self._stage_trace("failed", error=err, run_id=job["run"])})
            self.chunks.setdefault(job["pid"], {})[job["did"]] = job["fname"]
            return httpx.Response(200, json={"status": "completed", "trace": self._stage_trace("completed", run_id=job["run"]),
                                             "result": {"status": "completed", "chunk_count": 2, "page_count": 1, "document_summary": f"Summary of {job['fname']}"}})
        if method == "POST" and path == "/v1/query":
            q = _json.loads(request.content)
            self.queries.append(q)
            docs = self.chunks.get(q["project_id"], {})
            if q.get("document_ids"):
                docs = {d: f for d, f in docs.items() if d in q["document_ids"]}
            cites = [{"label": f"Document {i+1}", "index": i + 1, "chunk_id": f"{d}-0000", "document_id": d, "filename": f,
                      "pages": [1], "similarity": 0.8, "cited_in_answer": True, "excerpt": "..."} for i, (d, f) in enumerate(docs.items())]
            answer = "I don't have enough information to answer this question." if not docs else "Answer [Document 1]."
            trace = {"run_id": "q" + _uuid.uuid4().hex[:8], "kind": "query", "status": "completed", "error": None, "duration_ms": 3.0,
                     "current_stage": None, "stages": [{"name": "retrieval", "status": "completed", "output": {"results": cites}}]}
            return httpx.Response(200, json={"status": "completed", "answer": answer, "citations": cites, "retrieved": cites,
                                             "model": "fake", "error": None, "trace": trace})
        if method == "DELETE":
            self.deleted.append(path)
            return httpx.Response(200, json={"deleted": True, "deleted_vectors": 2})
        if method == "GET" and path.endswith("/chunks"):
            return httpx.Response(200, json={"chunks": [{"id": "x-0000", "metadata": {}, "content": "c"}]})
        if method == "GET" and path.endswith("/embedding"):
            return httpx.Response(200, json={"chunk_id": "x-0000", "dimensions": 384, "head": [0.1]})
        if path in {"/health", "/v1/config"}:
            return httpx.Response(200, json={"status": "ok"})
        return httpx.Response(404, json={"detail": "not found"})


@pytest.fixture(autouse=True)
def fake_rag():
    fake = FakeRag()
    rag_client.set_transport(httpx.MockTransport(fake.handler))
    yield fake
    rag_client.set_transport(None)
